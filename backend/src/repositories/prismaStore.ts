import { Prisma, PrismaClient, type Shop as PrismaShop, type User as PrismaUser } from '@prisma/client';

import { backendConfig } from '../config';
import {
  DEFAULT_BUSINESS_CATEGORIES,
  resolveFeatureConfig,
  resolveLegacyBusinessType,
  type BusinessFeatureConfig,
  type BusinessModel,
} from '../constants/businessCategories';
import { DEFAULT_APP_SETTINGS, DEFAULT_PAYMENT_ACCOUNTS } from '../constants/defaults';
import { resolvePremiumPricing } from '../services/pricingPolicy';
import type {
  AccountTrialRecord,
  ActivationCodeRecord,
  AdminBusinessSummary,
  AdminDashboardStats,
  AdminOverviewStats,
  AdminUserSummary,
  AppSettingsRecord,
  BackendStore,
  BusinessCategoryRecord,
  BusinessSubcategoryRecord,
  CategoryRegistrationStat,
  CustomerProductPriceRecord,
  DeviceRecord,
  ExpenseRecord,
  LicenseActivationRecord,
  LicenseAuditAction,
  LicenseAuditLogRecord,
  LicenseRecord,
  LicenseStatus,
  ManualPaymentMethod,
  PartyRecord,
  PaymentAccountRecord,
  PaymentRecord,
  PaymentSubmissionRecord,
  PaymentSubmissionStatus,
  ProductRecord,
  ProductSerialRecord,
  ProductUnitRecord,
  ProductVariantRecord,
  PurchaseRecord,
  SaleRecord,
  ShopRecord,
  SyncEventRecord,
  SyncMutationInput,
  UserRecord,
  VerificationMethod,
} from './types';

function mapShop(s: PrismaShop): ShopRecord {
  return {
    id: s.id,
    ownerId: s.ownerId,
    ownerName: s.ownerName,
    name: s.name,
    phone: s.phone ?? undefined,
    address: s.address ?? undefined,
    businessType: s.businessType,
    businessCategoryId: s.businessCategoryId ?? undefined,
    businessSubcategoryId: s.businessSubcategoryId ?? undefined,
    businessModel: (s.businessModel as BusinessModel) ?? 'product',
    featureConfig: resolveFeatureConfig(
      s.businessType,
      (s.featureConfig as Partial<BusinessFeatureConfig> | null) ?? undefined
    ),
    status: (s.status as 'active' | 'suspended') ?? 'active',
    currency: s.currency,
    defaultLanguage: s.defaultLanguage as ShopRecord['defaultLanguage'],
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

function mapUser(row: PrismaUser): UserRecord {
  return {
    id: row.id,
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
    fullName: row.fullName,
    passwordHash: row.passwordHash,
    role: row.role as UserRecord['role'],
    isActive: row.isActive,
    subscriptionStatus: row.subscriptionStatus as LicenseStatus,
    twoFactorEnabled: row.twoFactorEnabled,
    twoFactorSecret: row.twoFactorSecret,
    twoFactorRecoveryCodes: Array.isArray(row.twoFactorRecoveryCodes)
      ? (row.twoFactorRecoveryCodes as string[])
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * PostgreSQL-backed Prisma implementation of BackendStore for production deployment.
 */
export class PrismaBackendStore implements BackendStore {
  constructor(private readonly prisma: PrismaClient) {}

  async createUser(
    input: Omit<UserRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<UserRecord> {
    const row = await this.prisma.user.create({
      data: {
        email: input.email,
        phone: input.phone,
        fullName: input.fullName ?? '',
        passwordHash: input.passwordHash,
        role: input.role,
        isActive: input.isActive ?? true,
        subscriptionStatus: input.subscriptionStatus ?? 'trial',
      },
    });
    return mapUser(row);
  }

  async findUserByIdentifier(identifier: {
    email?: string;
    phone?: string;
  }): Promise<UserRecord | null> {
    const row = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(identifier.email ? [{ email: identifier.email }] : []),
          ...(identifier.phone ? [{ phone: identifier.phone }] : []),
        ],
      },
    });
    return row ? mapUser(row) : null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    return row ? mapUser(row) : null;
  }

  async storeRefreshToken(tokenHash: string, userId: string): Promise<void> {
    await this.prisma.refreshToken.upsert({
      where: { tokenHash },
      create: { tokenHash, userId },
      update: { userId },
    });
  }

  async hasRefreshToken(tokenHash: string): Promise<boolean> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { tokenHash: true },
    });
    return Boolean(row);
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    await this.prisma.refreshToken.deleteMany({
      where: { tokenHash },
    });
  }

  private mapLicense(l: {
    id: string;
    shopId: string;
    ownerId?: string | null;
    licenseType?: string | null;
    status: string;
    purchasedAt?: Date | null;
    activatedAt?: Date | null;
    trialEndsAt?: Date | null;
    linkedAccountPhone?: string | null;
    paymentId?: string | null;
    feeAmount: Prisma.Decimal | number;
    currency: string;
    deviceId: string;
    expiresAt?: Date | null;
    createdAt: Date;
    updatedAt?: Date | null;
  }): LicenseRecord {
    return {
      id: l.id,
      shopId: l.shopId,
      ownerId: l.ownerId ?? undefined,
      licenseType: 'LIFETIME',
      status: l.status as LicenseStatus,
      purchasedAt: l.purchasedAt?.toISOString(),
      activatedAt: l.activatedAt?.toISOString(),
      trialEndsAt: l.trialEndsAt?.toISOString(),
      linkedAccountPhone: l.linkedAccountPhone ?? undefined,
      paymentId: l.paymentId ?? undefined,
      feeAmount: Number(l.feeAmount),
      currency: l.currency,
      deviceId: l.deviceId,
      expiresAt: l.expiresAt ? l.expiresAt.toISOString() : null,
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt?.toISOString(),
    };
  }

  private async upsertDeviceTx(
    tx: Prisma.TransactionClient,
    userId: string,
    deviceFingerprint: string
  ): Promise<DeviceRecord> {
    const fp = deviceFingerprint.trim() || 'UNKNOWN-DEVICE';
    const now = new Date();
    const row = await tx.device.upsert({
      where: { userId_deviceFingerprint: { userId, deviceFingerprint: fp } },
      create: { userId, deviceFingerprint: fp, lastSeenAt: now, status: 'ACTIVE', registeredAt: now },
      update: { lastSeenAt: now },
    });
    return {
      id: row.id,
      userId: row.userId,
      deviceFingerprint: row.deviceFingerprint,
      lastSeenAt: row.lastSeenAt.toISOString(),
      status: row.status as DeviceRecord['status'],
      registeredAt: row.registeredAt.toISOString(),
    };
  }

  async ensureAccountTrial(userId: string, deviceFingerprint?: string): Promise<AccountTrialRecord> {
    const settings = await this.getAppSettings();
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      if (deviceFingerprint) {
        await this.upsertDeviceTx(tx, userId, deviceFingerprint);
      }

      const existing = await tx.accountTrial.findUnique({ where: { userId } });
      if (existing) {
        const nextStatus = existing.trialEndsAt.getTime() <= now.getTime() ? 'EXPIRED' : 'ACTIVE';
        if (nextStatus !== existing.status) {
          const updated = await tx.accountTrial.update({
            where: { userId },
            data: { status: nextStatus },
          });
          return {
            id: updated.id,
            userId: updated.userId,
            startedAt: updated.startedAt.toISOString(),
            trialEndsAt: updated.trialEndsAt.toISOString(),
            status: updated.status as AccountTrialRecord['status'],
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
          };
        }
        return {
          id: existing.id,
          userId: existing.userId,
          startedAt: existing.startedAt.toISOString(),
          trialEndsAt: existing.trialEndsAt.toISOString(),
          status: existing.status as AccountTrialRecord['status'],
          createdAt: existing.createdAt.toISOString(),
          updatedAt: existing.updatedAt.toISOString(),
        };
      }

      // Preserve legacy shop trialEndsAt if present
      const legacy = await tx.license.findFirst({
        where: { shop: { ownerId: userId }, trialEndsAt: { not: null } },
        orderBy: { trialEndsAt: 'asc' },
        select: { trialEndsAt: true },
      });

      // Device-level abuse guard
      let deviceTrialEnds: Date | undefined;
      if (deviceFingerprint && deviceFingerprint !== 'ANDROID-DEVICE' && deviceFingerprint !== 'UNKNOWN-DEVICE') {
        const sharedDevices = await tx.device.findMany({
          where: { deviceFingerprint, userId: { not: userId } },
          select: { userId: true },
        });
        if (sharedDevices.length > 0) {
          const otherTrial = await tx.accountTrial.findFirst({
            where: { userId: { in: sharedDevices.map((d) => d.userId) } },
            orderBy: { trialEndsAt: 'asc' },
          });
          if (otherTrial) {
            deviceTrialEnds = otherTrial.trialEndsAt;
            await tx.licenseAuditLog.create({
              data: {
                targetUserId: userId,
                deviceId: deviceFingerprint,
                action: 'TRIAL_ABUSE_FLAGGED',
                metadata: {
                  reason: 'device_already_used_trial',
                  inheritedTrialEndsAt: otherTrial.trialEndsAt.toISOString(),
                },
              },
            });
          }
        }
      }

      const trialEndsAt =
        legacy?.trialEndsAt ??
        deviceTrialEnds ??
        new Date(now.getTime() + settings.trialDays * 24 * 60 * 60 * 1000);
      const created = await tx.accountTrial.create({
        data: {
          userId,
          startedAt: now,
          trialEndsAt,
          status: trialEndsAt.getTime() <= now.getTime() ? 'EXPIRED' : 'ACTIVE',
        },
      });
      await tx.licenseAuditLog.create({
        data: {
          targetUserId: userId,
          deviceId: deviceFingerprint,
          action: 'TRIAL_STARTED',
          metadata: {
            trialEndsAt: trialEndsAt.toISOString(),
            source: legacy?.trialEndsAt ? 'legacy' : deviceTrialEnds ? 'device_shared' : 'new',
          },
        },
      });
      return {
        id: created.id,
        userId: created.userId,
        startedAt: created.startedAt.toISOString(),
        trialEndsAt: created.trialEndsAt.toISOString(),
        status: created.status as AccountTrialRecord['status'],
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      };
    });
  }

  async getAccountTrial(userId: string): Promise<AccountTrialRecord | null> {
    const existing = await this.prisma.accountTrial.findUnique({ where: { userId } });
    if (!existing) return null;
    const nextStatus = existing.trialEndsAt.getTime() <= Date.now() ? 'EXPIRED' : 'ACTIVE';
    const row =
      nextStatus !== existing.status
        ? await this.prisma.accountTrial.update({ where: { userId }, data: { status: nextStatus } })
        : existing;
    return {
      id: row.id,
      userId: row.userId,
      startedAt: row.startedAt.toISOString(),
      trialEndsAt: row.trialEndsAt.toISOString(),
      status: row.status as AccountTrialRecord['status'],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listDevicesForUser(userId: string): Promise<DeviceRecord[]> {
    const rows = await this.prisma.device.findMany({
      where: { userId },
      orderBy: { lastSeenAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      deviceFingerprint: r.deviceFingerprint,
      lastSeenAt: r.lastSeenAt.toISOString(),
      status: r.status as DeviceRecord['status'],
      registeredAt: r.registeredAt.toISOString(),
    }));
  }

  async revokeShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<LicenseRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.license.findUnique({ where: { shopId } });
      if (!existing) return null;
      const now = new Date();
      const updated = await tx.license.update({
        where: { shopId },
        data: { status: 'revoked' },
      });
      await tx.licenseActivation.updateMany({
        where: { shopLicenseId: existing.id, status: 'ACTIVE' },
        data: { status: 'REVOKED', deactivatedAt: now },
      });
      await tx.licenseAuditLog.create({
        data: {
          actorUserId: adminId,
          targetUserId: existing.ownerId,
          shopId,
          shopLicenseId: existing.id,
          action: 'LICENSE_REVOKED',
          metadata: { notes },
        },
      });
      return this.mapLicense(updated);
    });
  }

  async refundShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<{ license: LicenseRecord; payment?: PaymentSubmissionRecord | null } | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.license.findUnique({ where: { shopId } });
      if (!existing) return null;
      const now = new Date();
      const updated = await tx.license.update({
        where: { shopId },
        data: { status: 'refunded' },
      });
      await tx.licenseActivation.updateMany({
        where: { shopLicenseId: existing.id, status: 'ACTIVE' },
        data: { status: 'DEACTIVATED', deactivatedAt: now },
      });
      let refundedPayment: PaymentSubmissionRecord | null = null;
      if (existing.paymentId) {
        const p = await tx.paymentSubmission.update({
          where: { id: existing.paymentId },
          data: { status: 'refunded', adminNote: notes ?? undefined },
          include: {
            user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } },
          },
        });
        refundedPayment = this.mapPaymentSubmission(p);
        await tx.licenseAuditLog.create({
          data: {
            actorUserId: adminId,
            targetUserId: p.userId,
            shopId,
            shopLicenseId: existing.id,
            paymentId: p.id,
            action: 'PAYMENT_REFUNDED',
            metadata: { notes },
          },
        });
      }
      await tx.licenseAuditLog.create({
        data: {
          actorUserId: adminId,
          targetUserId: existing.ownerId,
          shopId,
          shopLicenseId: existing.id,
          paymentId: existing.paymentId,
          action: 'LICENSE_REFUNDED',
          metadata: { notes },
        },
      });
      return { license: this.mapLicense(updated), payment: refundedPayment };
    });
  }

  async restoreShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<LicenseRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.license.findUnique({ where: { shopId } });
      if (!existing) return null;
      const now = new Date();
      const updated = await tx.license.update({
        where: { shopId },
        data: {
          status: 'active',
          licenseType: 'LIFETIME',
          expiresAt: null,
          activatedAt: existing.activatedAt ?? now,
        },
      });
      await tx.licenseAuditLog.create({
        data: {
          actorUserId: adminId,
          targetUserId: existing.ownerId,
          shopId,
          shopLicenseId: existing.id,
          paymentId: existing.paymentId,
          action: 'LICENSE_RESTORED',
          metadata: { notes },
        },
      });
      return this.mapLicense(updated);
    });
  }

  async transferLicenseDevice(input: {
    shopId: string;
    newDeviceFingerprint: string;
    adminId: string;
    notes?: string;
  }): Promise<{ license: LicenseRecord; activation: LicenseActivationRecord } | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.license.findUnique({ where: { shopId: input.shopId } });
      if (!existing) return null;
      const shop = await tx.shop.findUnique({ where: { id: input.shopId } });
      const ownerId = existing.ownerId ?? shop?.ownerId;
      if (!ownerId) return null;
      const now = new Date();
      const device = await this.upsertDeviceTx(tx, ownerId, input.newDeviceFingerprint);
      await tx.licenseActivation.updateMany({
        where: { shopLicenseId: existing.id, status: 'ACTIVE' },
        data: { status: 'DEACTIVATED', deactivatedAt: now },
      });
      const act = await tx.licenseActivation.create({
        data: {
          shopLicenseId: existing.id,
          deviceId: device.id,
          activatedAt: now,
          status: 'ACTIVE',
        },
      });
      const updated = await tx.license.update({
        where: { shopId: input.shopId },
        data: { deviceId: input.newDeviceFingerprint },
      });
      await tx.licenseAuditLog.create({
        data: {
          actorUserId: input.adminId,
          targetUserId: ownerId,
          shopId: input.shopId,
          shopLicenseId: existing.id,
          deviceId: device.id,
          action: 'DEVICE_TRANSFERRED',
          metadata: {
            previousDeviceId: existing.deviceId,
            newDeviceFingerprint: input.newDeviceFingerprint,
            notes: input.notes,
          },
        },
      });
      return {
        license: this.mapLicense(updated),
        activation: {
          id: act.id,
          shopLicenseId: act.shopLicenseId,
          deviceId: act.deviceId,
          activatedAt: act.activatedAt.toISOString(),
          deactivatedAt: act.deactivatedAt?.toISOString(),
          status: act.status as LicenseActivationRecord['status'],
        },
      };
    });
  }

  async listLicenseAuditLogs(filter?: {
    shopId?: string;
    userId?: string;
    action?: LicenseAuditAction;
    limit?: number;
  }): Promise<LicenseAuditLogRecord[]> {
    const limit = Math.min(200, Math.max(1, filter?.limit ?? 100));
    const rows = await this.prisma.licenseAuditLog.findMany({
      where: {
        ...(filter?.shopId ? { shopId: filter.shopId } : {}),
        ...(filter?.action ? { action: filter.action } : {}),
        ...(filter?.userId
          ? { OR: [{ targetUserId: filter.userId }, { actorUserId: filter.userId }] }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((r) => ({
      id: r.id,
      actorUserId: r.actorUserId ?? undefined,
      targetUserId: r.targetUserId ?? undefined,
      shopId: r.shopId ?? undefined,
      shopLicenseId: r.shopLicenseId ?? undefined,
      paymentId: r.paymentId ?? undefined,
      deviceId: r.deviceId ?? undefined,
      action: r.action as LicenseAuditAction,
      metadata: (r.metadata as Record<string, unknown> | null) ?? undefined,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async createShop(
    input: Omit<ShopRecord, 'id' | 'createdAt' | 'updatedAt'>,
    deviceId = 'ANDROID-CLOUD'
  ): Promise<ShopRecord> {
    await this.ensureSeededBusinessCategories();
    const resolved = resolveLegacyBusinessType(input.businessType);
    const matchedCat = await this.prisma.businessCategory.findFirst({
      where: input.businessCategoryId ? { id: input.businessCategoryId } : { key: resolved.categoryKey },
      include: { subcategories: true },
    });
    const matchedSub =
      (input.businessSubcategoryId
        ? matchedCat?.subcategories.find((s) => s.id === input.businessSubcategoryId)
        : undefined) ??
      matchedCat?.subcategories.find((s) => s.key === resolved.subcategoryKey);

    const featureConfig = resolveFeatureConfig(
      matchedCat?.key ?? input.businessType,
      input.featureConfig
    );

    const accountTrial = await this.ensureAccountTrial(input.ownerId, deviceId);
    const trialEndsAt = new Date(accountTrial.trialEndsAt);
    const initialStatus: LicenseStatus = accountTrial.status === 'EXPIRED' ? 'free_basic' : 'trial';
    const created = await this.prisma.$transaction(async (tx) => {
      const shop = await tx.shop.create({
        data: {
          ownerId: input.ownerId,
          ownerName: input.ownerName,
          name: input.name,
          phone: input.phone,
          address: input.address,
          businessType: input.businessType,
          businessCategoryId: matchedCat?.id ?? input.businessCategoryId,
          businessSubcategoryId: matchedSub?.id ?? input.businessSubcategoryId,
          businessModel: input.businessModel ?? matchedCat?.businessModel ?? 'product',
          featureConfig: featureConfig as unknown as Prisma.InputJsonValue,
          status: input.status ?? 'active',
          currency: input.currency,
          defaultLanguage: input.defaultLanguage,
        },
      });
      await tx.shopUser.create({
        data: { shopId: shop.id, userId: input.ownerId, role: 'owner' },
      });
      const lic = await tx.license.create({
        data: {
          shopId: shop.id,
          ownerId: input.ownerId,
          licenseType: 'LIFETIME',
          status: initialStatus,
          trialEndsAt,
          expiresAt: null,
          feeAmount: backendConfig.defaultLicenseFee,
          currency: backendConfig.defaultCurrency,
          deviceId,
        },
      });
      await tx.licenseAuditLog.create({
        data: {
          actorUserId: input.ownerId,
          targetUserId: input.ownerId,
          shopId: shop.id,
          shopLicenseId: lic.id,
          action: 'LICENSE_CREATED',
          metadata: { initialStatus, trialEndsAt: trialEndsAt.toISOString() },
        },
      });
      return shop;
    });

    return mapShop(created);
  }

  async listShopsForUser(userId: string): Promise<ShopRecord[]> {
    const rows = await this.prisma.shop.findMany({
      where: { members: { some: { userId } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapShop);
  }

  async getShopById(shopId: string): Promise<ShopRecord | null> {
    const s = await this.prisma.shop.findUnique({ where: { id: shopId } });
    if (!s) return null;
    return {
      id: s.id,
      ownerId: s.ownerId,
      ownerName: s.ownerName,
      name: s.name,
      phone: s.phone ?? undefined,
      address: s.address ?? undefined,
      businessType: s.businessType,
      currency: s.currency,
      defaultLanguage: s.defaultLanguage as ShopRecord['defaultLanguage'],
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    };
  }

  async updateShop(shopId: string, updates: Partial<ShopRecord>): Promise<ShopRecord | null> {
    const existing = await this.prisma.shop.findUnique({ where: { id: shopId } });
    if (!existing) return null;
    const s = await this.prisma.shop.update({
      where: { id: shopId },
      data: {
        name: updates.name,
        ownerName: updates.ownerName,
        phone: updates.phone,
        address: updates.address,
        businessType: updates.businessType,
        currency: updates.currency,
        defaultLanguage: updates.defaultLanguage,
      },
    });
    return {
      id: s.id,
      ownerId: s.ownerId,
      ownerName: s.ownerName,
      name: s.name,
      phone: s.phone ?? undefined,
      address: s.address ?? undefined,
      businessType: s.businessType,
      currency: s.currency,
      defaultLanguage: s.defaultLanguage as ShopRecord['defaultLanguage'],
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    };
  }

  async isShopMember(shopId: string, userId: string): Promise<boolean> {
    const row = await this.prisma.shopUser.findUnique({
      where: { shopId_userId: { shopId, userId } },
    });
    return Boolean(row);
  }

  async listProducts(shopId: string): Promise<ProductRecord[]> {
    const rows = await this.prisma.product.findMany({ where: { shopId } });
    return rows.map((p) => ({
      id: p.id,
      shopId: p.shopId,
      categoryId: p.categoryId,
      name: p.name,
      description: p.description ?? undefined,
      buyingPrice: Number(p.buyingPrice),
      sellingPrice: Number(p.sellingPrice),
      unit: p.unit,
      currentStock: Number(p.currentStock),
      minimumStock: Number(p.minimumStock),
      barcode: p.barcode ?? undefined,
      isActive: p.isActive,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));
  }

  async upsertProduct(product: ProductRecord): Promise<ProductRecord> {
    await this.prisma.product.upsert({
      where: { id: product.id },
      create: {
        id: product.id,
        shopId: product.shopId,
        categoryId: product.categoryId,
        name: product.name,
        description: product.description,
        buyingPrice: product.buyingPrice,
        sellingPrice: product.sellingPrice,
        unit: product.unit,
        currentStock: product.currentStock,
        minimumStock: product.minimumStock,
        barcode: product.barcode,
        isActive: product.isActive,
      },
      update: {
        categoryId: product.categoryId,
        name: product.name,
        description: product.description,
        buyingPrice: product.buyingPrice,
        sellingPrice: product.sellingPrice,
        unit: product.unit,
        currentStock: product.currentStock,
        minimumStock: product.minimumStock,
        barcode: product.barcode,
        isActive: product.isActive,
      },
    });
    return product;
  }

  async archiveProduct(shopId: string, productId: string): Promise<ProductRecord | null> {
    const existing = await this.prisma.product.findFirst({ where: { id: productId, shopId } });
    if (!existing) return null;
    const p = await this.prisma.product.update({
      where: { id: productId },
      data: { isActive: false },
    });
    return {
      id: p.id,
      shopId: p.shopId,
      categoryId: p.categoryId,
      name: p.name,
      description: p.description ?? undefined,
      buyingPrice: Number(p.buyingPrice),
      sellingPrice: Number(p.sellingPrice),
      unit: p.unit,
      currentStock: Number(p.currentStock),
      minimumStock: Number(p.minimumStock),
      barcode: p.barcode ?? undefined,
      isActive: p.isActive,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  async listCustomers(shopId: string): Promise<PartyRecord[]> {
    const rows = await this.prisma.customer.findMany({ where: { shopId } });
    return rows.map((c) => ({
      id: c.id,
      shopId: c.shopId,
      name: c.name,
      phone: c.phone ?? undefined,
      address: c.address ?? undefined,
      notes: c.notes ?? undefined,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  async upsertCustomer(customer: PartyRecord): Promise<PartyRecord> {
    await this.prisma.customer.upsert({
      where: { id: customer.id },
      create: {
        id: customer.id,
        shopId: customer.shopId,
        name: customer.name,
        phone: customer.phone,
        address: customer.address,
        notes: customer.notes,
      },
      update: {
        name: customer.name,
        phone: customer.phone,
        address: customer.address,
        notes: customer.notes,
      },
    });
    return customer;
  }

  async listSuppliers(shopId: string): Promise<PartyRecord[]> {
    const rows = await this.prisma.supplier.findMany({ where: { shopId } });
    return rows.map((s) => ({
      id: s.id,
      shopId: s.shopId,
      name: s.name,
      phone: s.phone ?? undefined,
      address: s.address ?? undefined,
      notes: s.notes ?? undefined,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    }));
  }

  async upsertSupplier(supplier: PartyRecord): Promise<PartyRecord> {
    await this.prisma.supplier.upsert({
      where: { id: supplier.id },
      create: {
        id: supplier.id,
        shopId: supplier.shopId,
        name: supplier.name,
        phone: supplier.phone,
        address: supplier.address,
        notes: supplier.notes,
      },
      update: {
        name: supplier.name,
        phone: supplier.phone,
        address: supplier.address,
        notes: supplier.notes,
      },
    });
    return supplier;
  }

  async listSales(shopId: string): Promise<SaleRecord[]> {
    const rows = await this.prisma.sale.findMany({
      where: { shopId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((s) => ({
      id: s.id,
      shopId: s.shopId,
      customerId: s.customerId ?? undefined,
      invoiceNumber: s.invoiceNumber,
      subtotal: Number(s.subtotal),
      discount: Number(s.discount),
      totalAmount: Number(s.totalAmount),
      paidAmount: Number(s.paidAmount),
      paymentMethod: s.paymentMethod,
      items: s.items as unknown as Array<Record<string, unknown>>,
      createdAt: s.createdAt.toISOString(),
    }));
  }

  async createSale(sale: SaleRecord): Promise<SaleRecord> {
    await this.prisma.sale.create({
      data: {
        id: sale.id,
        shopId: sale.shopId,
        customerId: sale.customerId,
        invoiceNumber: sale.invoiceNumber,
        subtotal: sale.subtotal,
        discount: sale.discount,
        totalAmount: sale.totalAmount,
        paidAmount: sale.paidAmount,
        paymentMethod: sale.paymentMethod,
      },
    });
    return sale;
  }

  async listPurchases(shopId: string): Promise<PurchaseRecord[]> {
    const rows = await this.prisma.purchase.findMany({
      where: { shopId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((p) => ({
      id: p.id,
      shopId: p.shopId,
      supplierId: p.supplierId,
      purchaseNumber: p.purchaseNumber,
      subtotal: Number(p.subtotal),
      discount: Number(p.discount),
      totalAmount: Number(p.totalAmount),
      paidAmount: Number(p.paidAmount),
      items: p.items as unknown as Array<Record<string, unknown>>,
      createdAt: p.createdAt.toISOString(),
    }));
  }

  async createPurchase(purchase: PurchaseRecord): Promise<PurchaseRecord> {
    await this.prisma.purchase.create({
      data: {
        id: purchase.id,
        shopId: purchase.shopId,
        supplierId: purchase.supplierId,
        purchaseNumber: purchase.purchaseNumber,
        subtotal: purchase.subtotal,
        discount: purchase.discount,
        totalAmount: purchase.totalAmount,
        paidAmount: purchase.paidAmount,
      },
    });
    return purchase;
  }

  async listPayments(shopId: string): Promise<PaymentRecord[]> {
    const rows = await this.prisma.payment.findMany({ where: { shopId } });
    return rows.map((p) => ({
      id: p.id,
      shopId: p.shopId,
      direction: p.direction as 'inbound' | 'outbound',
      counterpartyType: p.counterpartyType as 'customer' | 'supplier',
      counterpartyId: p.counterpartyId,
      saleId: p.saleId ?? undefined,
      purchaseId: p.purchaseId ?? undefined,
      amount: Number(p.amount),
      paymentMethod: p.paymentMethod,
      paymentDate: p.paymentDate.toISOString(),
      notes: p.notes ?? undefined,
    }));
  }

  async createPayment(payment: PaymentRecord): Promise<PaymentRecord> {
    await this.prisma.payment.create({
      data: {
        id: payment.id,
        shopId: payment.shopId,
        direction: payment.direction,
        counterpartyType: payment.counterpartyType,
        counterpartyId: payment.counterpartyId,
        saleId: payment.saleId,
        purchaseId: payment.purchaseId,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        paymentDate: new Date(payment.paymentDate),
        notes: payment.notes,
      },
    });
    return payment;
  }

  async listExpenses(shopId: string): Promise<ExpenseRecord[]> {
    const rows = await this.prisma.expense.findMany({ where: { shopId } });
    return rows.map((e) => ({
      id: e.id,
      shopId: e.shopId,
      category: e.category,
      title: e.title,
      amount: Number(e.amount),
      expenseDate: e.expenseDate.toISOString(),
      description: e.description ?? undefined,
    }));
  }

  async createExpense(expense: ExpenseRecord): Promise<ExpenseRecord> {
    await this.prisma.expense.create({
      data: {
        id: expense.id,
        shopId: expense.shopId,
        category: expense.category,
        title: expense.title,
        amount: expense.amount,
        expenseDate: new Date(expense.expenseDate),
        description: expense.description,
      },
    });
    return expense;
  }

  async pushSyncBatch(
    shopId: string,
    deviceId: string,
    mutations: SyncMutationInput[]
  ): Promise<{ accepted: number; duplicates: number; cursor: number }> {
    let accepted = 0;
    let duplicates = 0;

    for (const m of mutations) {
      const existing = await this.prisma.syncOutbox.findUnique({
        where: { idempotencyKey: m.idempotencyKey },
      });
      if (existing) {
        duplicates += 1;
        continue;
      }
      await this.prisma.syncOutbox.create({
        data: {
          shopId,
          entityType: m.entityType,
          entityId: m.entityId,
          operationType: m.operationType,
          payload: m.payload as never,
          idempotencyKey: m.idempotencyKey,
          syncStatus: 'synced',
        },
      });
      accepted += 1;
    }

    const count = await this.prisma.syncOutbox.count({ where: { shopId } });
    await this.prisma.syncMetadata.upsert({
      where: { shopId },
      create: { shopId, deviceId, lastSyncAt: new Date(), lastServerCursor: String(count) },
      update: { deviceId, lastSyncAt: new Date(), lastServerCursor: String(count) },
    });
    return { accepted, duplicates, cursor: count };
  }

  async pullSyncEvents(
    shopId: string,
    sinceCursor: number
  ): Promise<{ events: SyncEventRecord[]; cursor: number }> {
    const rows = await this.prisma.syncOutbox.findMany({
      where: { shopId },
      orderBy: { createdAt: 'asc' },
      skip: sinceCursor,
    });
    return {
      events: rows.map((r, idx) => ({
        cursor: sinceCursor + idx + 1,
        shopId: r.shopId,
        entityType: r.entityType,
        entityId: r.entityId,
        operationType: r.operationType as SyncEventRecord['operationType'],
        payload: r.payload as Record<string, unknown>,
        idempotencyKey: r.idempotencyKey,
        createdAt: r.createdAt.toISOString(),
      })),
      cursor: sinceCursor + rows.length,
    };
  }

  async getSyncStatus(
    shopId: string
  ): Promise<{ lastSyncAt: string | null; cursor: number; eventCount: number }> {
    const [meta, count] = await Promise.all([
      this.prisma.syncMetadata.findUnique({ where: { shopId } }),
      this.prisma.syncOutbox.count({ where: { shopId } }),
    ]);
    return {
      lastSyncAt: meta?.lastSyncAt?.toISOString() ?? null,
      cursor: count,
      eventCount: count,
    };
  }

  async getShopLicense(shopId: string): Promise<LicenseRecord | null> {
    const l = await this.prisma.license.findUnique({ where: { shopId } });
    if (!l) return null;
    return this.mapLicense(l);
  }

  async redeemActivationCode(input: {
    shopId: string;
    codeHash: string;
    deviceId: string;
    linkedAccountPhone?: string;
  }): Promise<
    | { ok: true; license: LicenseRecord }
    | { ok: false; reason: 'INVALID_CODE' | 'ALREADY_USED' | 'SHOP_NOT_FOUND' }
  > {
    const shop = await this.prisma.shop.findUnique({ where: { id: input.shopId } });
    if (!shop) return { ok: false, reason: 'SHOP_NOT_FOUND' };

    const code = await this.prisma.activationCode.findUnique({
      where: { codeHash: input.codeHash },
    });
    if (!code) return { ok: false, reason: 'INVALID_CODE' };
    if (code.status !== 'unused') return { ok: false, reason: 'ALREADY_USED' };

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.activationCode.update({
        where: { id: code.id },
        data: { status: 'redeemed', redeemedShopId: input.shopId, redeemedAt: now },
      });
      const device = await this.upsertDeviceTx(tx, shop.ownerId, input.deviceId);
      const lic = await tx.license.upsert({
        where: { shopId: input.shopId },
        create: {
          shopId: input.shopId,
          ownerId: shop.ownerId,
          licenseType: 'LIFETIME',
          activationCodeHash: input.codeHash,
          status: 'active',
          purchasedAt: now,
          activatedAt: now,
          expiresAt: null,
          linkedAccountPhone: input.linkedAccountPhone,
          feeAmount: code.feeAmount,
          currency: code.currency,
          deviceId: input.deviceId,
        },
        update: {
          ownerId: shop.ownerId,
          licenseType: 'LIFETIME',
          activationCodeHash: input.codeHash,
          status: 'active',
          purchasedAt: now,
          activatedAt: now,
          expiresAt: null,
          linkedAccountPhone: input.linkedAccountPhone,
          feeAmount: code.feeAmount,
          currency: code.currency,
          deviceId: input.deviceId,
        },
      });
      await tx.licenseActivation.updateMany({
        where: { shopLicenseId: lic.id, status: 'ACTIVE' },
        data: { status: 'DEACTIVATED', deactivatedAt: now },
      });
      await tx.licenseActivation.create({
        data: {
          shopLicenseId: lic.id,
          deviceId: device.id,
          activatedAt: now,
          status: 'ACTIVE',
        },
      });
      await tx.licenseAuditLog.create({
        data: {
          actorUserId: shop.ownerId,
          targetUserId: shop.ownerId,
          shopId: input.shopId,
          shopLicenseId: lic.id,
          deviceId: device.id,
          action: 'LICENSE_ACTIVATED',
          metadata: { via: 'activation_code', codeHint: code.codeHint, licenseType: 'LIFETIME' },
        },
      });
      return lic;
    });

    return {
      ok: true,
      license: this.mapLicense(updated),
    };
  }

  async createActivationCodes(input: {
    codes: Array<{ codeHash: string; codeHint: string }>;
    feeAmount: number;
    currency: string;
    issuedByAdminId?: string;
    notes?: string;
  }): Promise<ActivationCodeRecord[]> {
    const created = await Promise.all(
      input.codes.map((c) =>
        this.prisma.activationCode.create({
          data: {
            codeHash: c.codeHash,
            codeHint: c.codeHint,
            feeAmount: input.feeAmount,
            currency: input.currency,
            issuedByAdminId: input.issuedByAdminId,
            notes: input.notes,
          },
        })
      )
    );
    return created.map((r) => ({
      id: r.id,
      codeHash: r.codeHash,
      codeHint: r.codeHint,
      feeAmount: Number(r.feeAmount),
      currency: r.currency,
      status: r.status as ActivationCodeRecord['status'],
      redeemedShopId: r.redeemedShopId ?? undefined,
      redeemedAt: r.redeemedAt?.toISOString(),
      issuedByAdminId: r.issuedByAdminId ?? undefined,
      notes: r.notes ?? undefined,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async listActivationCodes(
    status?: ActivationCodeRecord['status']
  ): Promise<ActivationCodeRecord[]> {
    const rows = await this.prisma.activationCode.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      codeHash: r.codeHash,
      codeHint: r.codeHint,
      feeAmount: Number(r.feeAmount),
      currency: r.currency,
      status: r.status as ActivationCodeRecord['status'],
      redeemedShopId: r.redeemedShopId ?? undefined,
      redeemedAt: r.redeemedAt?.toISOString(),
      issuedByAdminId: r.issuedByAdminId ?? undefined,
      notes: r.notes ?? undefined,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async adminUpdateShopLicense(
    shopId: string,
    updates: { status: LicenseStatus; trialDays?: number }
  ): Promise<LicenseRecord | null> {
    const shop = await this.prisma.shop.findUnique({ where: { id: shopId } });
    if (!shop) return null;
    const now = new Date();
    const nextTrialEndsAt =
      updates.trialDays !== undefined
        ? new Date(now.getTime() + updates.trialDays * 86400000)
        : undefined;
    const l = await this.prisma.$transaction(async (tx) => {
      const lic = await tx.license.upsert({
        where: { shopId },
        create: {
          shopId,
          ownerId: shop.ownerId,
          status: updates.status,
          activatedAt: updates.status === 'active' ? now : undefined,
          trialEndsAt: nextTrialEndsAt,
          deviceId: 'ADMIN-MANAGED',
        },
        update: {
          status: updates.status,
          activatedAt: updates.status === 'active' ? now : undefined,
          trialEndsAt: nextTrialEndsAt,
        },
      });
      if (nextTrialEndsAt) {
        const nextTrialStatus = nextTrialEndsAt.getTime() <= now.getTime() ? 'EXPIRED' : 'ACTIVE';
        await tx.accountTrial.upsert({
          where: { userId: shop.ownerId },
          create: {
            userId: shop.ownerId,
            startedAt: now,
            trialEndsAt: nextTrialEndsAt,
            status: nextTrialStatus,
          },
          update: {
            trialEndsAt: nextTrialEndsAt,
            status: nextTrialStatus,
          },
        });
      }
      return lic;
    });
    return {
      id: l.id,
      shopId: l.shopId,
      status: l.status as LicenseStatus,
      activatedAt: l.activatedAt?.toISOString(),
      trialEndsAt: l.trialEndsAt?.toISOString(),
      linkedAccountPhone: l.linkedAccountPhone ?? undefined,
      feeAmount: Number(l.feeAmount),
      currency: l.currency,
      deviceId: l.deviceId,
      createdAt: l.createdAt.toISOString(),
    };
  }

  async getAdminOverview(): Promise<AdminOverviewStats> {
    const [totalShops, trialShops, freeBasicShops, activePremiumShops, allCodes, activeLicenses] =
      await Promise.all([
        this.prisma.shop.count(),
        this.prisma.license.count({ where: { status: 'trial' } }),
        this.prisma.license.count({ where: { status: 'free_basic' } }),
        this.prisma.license.count({ where: { status: 'active' } }),
        this.prisma.activationCode.findMany(),
        this.prisma.license.findMany({ where: { status: 'active' }, select: { feeAmount: true } }),
      ]);
    const unusedCodes = allCodes.filter((c) => c.status === 'unused').length;
    const redeemedCodes = allCodes.filter((c) => c.status === 'redeemed').length;
    const totalLicenseRevenue = activeLicenses.reduce((sum, l) => sum + Number(l.feeAmount), 0);

    return {
      totalShops,
      trialShops,
      freeBasicShops,
      activePremiumShops,
      totalCodesIssued: allCodes.length,
      unusedCodes,
      redeemedCodes,
      totalLicenseRevenue,
      currency: backendConfig.defaultCurrency,
    };
  }

  private async ensureDefaultPaymentAccounts(): Promise<void> {
    const count = await this.prisma.paymentAccount.count();
    if (count > 0) return;
    await this.prisma.paymentAccount.createMany({
      data: DEFAULT_PAYMENT_ACCOUNTS.map((a) => ({
        providerKey: a.providerKey,
        displayName: a.displayName,
        accountType: a.accountType,
        accountNumber: a.accountNumber,
        accountName: a.accountName,
        isActive: a.isActive,
        sortOrder: a.sortOrder,
      })),
      skipDuplicates: true,
    });
  }

  private mapPaymentSubmission(
    row: {
      id: string;
      userId: string;
      shopId: string | null;
      fullName: string;
      paymentMethod: string;
      verificationMethod: string;
      transactionNumber: string | null;
      amountPaid: unknown;
      receiptImageUrl: string | null;
      status: string;
      adminNote: string | null;
      reviewedByAdminId: string | null;
      reviewedAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
      user?: {
        email: string | null;
        phone: string | null;
        ownedShops?: Array<{ name: string }>;
      };
    }
  ): PaymentSubmissionRecord {
    return {
      id: row.id,
      userId: row.userId,
      shopId: row.shopId ?? undefined,
      fullName: row.fullName,
      paymentMethod: row.paymentMethod as ManualPaymentMethod,
      verificationMethod: row.verificationMethod as VerificationMethod,
      transactionNumber: row.transactionNumber ?? undefined,
      amountPaid: Number(row.amountPaid),
      receiptImageUrl: row.receiptImageUrl ?? undefined,
      status: row.status as PaymentSubmissionStatus,
      adminNote: row.adminNote ?? undefined,
      reviewedByAdminId: row.reviewedByAdminId ?? undefined,
      reviewedAt: row.reviewedAt?.toISOString(),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      userEmail: row.user?.email ?? undefined,
      userPhone: row.user?.phone ?? undefined,
      shopName: row.user?.ownedShops?.[0]?.name,
    };
  }

  async listPaymentAccounts(): Promise<PaymentAccountRecord[]> {
    await this.ensureDefaultPaymentAccounts();
    const rows = await this.prisma.paymentAccount.findMany({ orderBy: { sortOrder: 'asc' } });
    return rows.map((r) => ({
      id: r.id,
      providerKey: r.providerKey as ManualPaymentMethod,
      displayName: r.displayName,
      accountType: r.accountType as PaymentAccountRecord['accountType'],
      accountNumber: r.accountNumber,
      accountName: r.accountName,
      isActive: r.isActive,
      sortOrder: r.sortOrder,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async updatePaymentAccount(
    providerKey: ManualPaymentMethod,
    updates: Partial<Pick<PaymentAccountRecord, 'displayName' | 'accountType' | 'accountNumber' | 'accountName' | 'isActive'>>
  ): Promise<PaymentAccountRecord | null> {
    await this.ensureDefaultPaymentAccounts();
    const existing = await this.prisma.paymentAccount.findUnique({ where: { providerKey } });
    if (!existing) return null;
    const r = await this.prisma.paymentAccount.update({
      where: { providerKey },
      data: {
        displayName: updates.displayName,
        accountType: updates.accountType,
        accountNumber: updates.accountNumber,
        accountName: updates.accountName,
        isActive: updates.isActive,
      },
    });
    return {
      id: r.id,
      providerKey: r.providerKey as ManualPaymentMethod,
      displayName: r.displayName,
      accountType: r.accountType as PaymentAccountRecord['accountType'],
      accountNumber: r.accountNumber,
      accountName: r.accountName,
      isActive: r.isActive,
      sortOrder: r.sortOrder,
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async createPaymentSubmission(input: {
    userId: string;
    shopId?: string;
    fullName: string;
    paymentMethod: ManualPaymentMethod;
    verificationMethod: VerificationMethod;
    transactionNumber?: string;
    amountPaid: number;
    currency?: string;
    receiptImageUrl?: string;
  }): Promise<
    | { ok: true; submission: PaymentSubmissionRecord }
    | { ok: false; reason: 'PENDING_EXISTS'; existing: PaymentSubmissionRecord }
    | { ok: false; reason: 'DUPLICATE_TRANSACTION' | 'INVALID_SHOP'; message: string }
  > {
    if (input.shopId) {
      const membership = await this.prisma.shopUser.findUnique({
        where: { shopId_userId: { shopId: input.shopId, userId: input.userId } },
      });
      const owned = membership
        ? true
        : Boolean(
            await this.prisma.shop.findFirst({
              where: { id: input.shopId, ownerId: input.userId },
              select: { id: true },
            })
          );
      if (!owned) {
        return {
          ok: false,
          reason: 'INVALID_SHOP',
          message: 'Selected shop does not belong to this account.',
        };
      }
    }

    const txRef = input.transactionNumber?.trim();
    if (txRef) {
      const dupTx = await this.prisma.paymentSubmission.findFirst({
        where: {
          paymentMethod: input.paymentMethod,
          transactionNumber: txRef,
          status: { not: 'rejected' },
        },
      });
      if (dupTx) {
        return {
          ok: false,
          reason: 'DUPLICATE_TRANSACTION',
          message: 'This transaction reference has already been submitted.',
        };
      }
    }

    const existingPending = await this.prisma.paymentSubmission.findFirst({
      where: {
        userId: input.userId,
        status: 'pending',
        ...(input.shopId ? { shopId: input.shopId } : {}),
      },
      include: { user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } } },
    });
    if (existingPending) {
      return {
        ok: false,
        reason: 'PENDING_EXISTS',
        existing: this.mapPaymentSubmission(existingPending),
      };
    }

    const settings = await this.getAppSettings();
    const created = await this.prisma.paymentSubmission.create({
      data: {
        userId: input.userId,
        shopId: input.shopId,
        fullName: input.fullName,
        paymentMethod: input.paymentMethod,
        verificationMethod: input.verificationMethod,
        transactionNumber: txRef || undefined,
        amountPaid: input.amountPaid,
        currency: input.currency ?? settings.currency,
        receiptImageUrl: input.receiptImageUrl,
        status: 'pending',
      },
      include: { user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } } },
    });

    return { ok: true, submission: this.mapPaymentSubmission(created) };
  }

  async listPaymentSubmissionsForUser(userId: string): Promise<PaymentSubmissionRecord[]> {
    const rows = await this.prisma.paymentSubmission.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } } },
    });
    return rows.map((r) => this.mapPaymentSubmission(r));
  }

  async getUserPaymentStatus(
    userId: string,
    shopId?: string
  ): Promise<{
    user: UserRecord;
    subscriptionStatus: LicenseStatus;
    isActive: boolean;
    license: LicenseRecord | null;
    accountTrial?: AccountTrialRecord | null;
    latestSubmission: PaymentSubmissionRecord | null;
    submissions: PaymentSubmissionRecord[];
  } | null> {
    const userRow = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!userRow) return null;
    const user = mapUser(userRow);
    const shops = await this.listShopsForUser(userId);
    const targetShop = shopId ? shops.find((s) => s.id === shopId) : shops[0];
    const [accountTrial, rawLicense, submissions] = await Promise.all([
      this.getAccountTrial(userId),
      targetShop ? this.getShopLicense(targetShop.id) : Promise.resolve(null),
      this.listPaymentSubmissionsForUser(userId),
    ]);
    const effectiveTrialEnds = accountTrial?.trialEndsAt ?? rawLicense?.trialEndsAt;
    const isExpiredTrial =
      rawLicense !== null &&
      rawLicense.status === 'trial' &&
      effectiveTrialEnds !== undefined &&
      Date.parse(effectiveTrialEnds) <= Date.now();
    const license = rawLicense
      ? {
          ...rawLicense,
          trialEndsAt: effectiveTrialEnds,
          status: isExpiredTrial ? ('free_basic' as LicenseStatus) : rawLicense.status,
        }
      : null;
    const subscriptionStatus: LicenseStatus = license
      ? license.status
      : accountTrial
        ? accountTrial.status === 'EXPIRED'
          ? 'free_basic'
          : 'trial'
        : 'trial';

    return {
      user,
      subscriptionStatus,
      isActive: user.isActive ?? true,
      license,
      accountTrial,
      latestSubmission: submissions[0] ?? null,
      submissions,
    };
  }

  async transferShopOwnership(input: {
    shopId: string;
    fromUserId: string;
    targetPhone?: string;
    targetEmail?: string;
  }): Promise<
    | { ok: true; shop: ShopRecord }
    | { ok: false; reason: 'SHOP_NOT_FOUND' | 'FORBIDDEN' | 'TARGET_USER_NOT_FOUND' | 'SAME_OWNER' }
  > {
    const shop = await this.prisma.shop.findUnique({ where: { id: input.shopId } });
    if (!shop) return { ok: false, reason: 'SHOP_NOT_FOUND' };
    if (shop.ownerId !== input.fromUserId) return { ok: false, reason: 'FORBIDDEN' };

    const normalizedPhone = input.targetPhone?.trim();
    const normalizedEmail = input.targetEmail?.trim().toLowerCase();
    const targetUser = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
          ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
        ],
      },
    });
    if (!targetUser) return { ok: false, reason: 'TARGET_USER_NOT_FOUND' };
    if (targetUser.id === input.fromUserId) return { ok: false, reason: 'SAME_OWNER' };

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextShop = await tx.shop.update({
        where: { id: shop.id },
        data: {
          ownerId: targetUser.id,
          ownerName: targetUser.fullName || targetUser.phone || targetUser.email || shop.ownerName,
        },
      });
      await tx.shopUser.deleteMany({
        where: { shopId: shop.id, userId: input.fromUserId },
      });
      await tx.shopUser.upsert({
        where: { shopId_userId: { shopId: shop.id, userId: targetUser.id } },
        create: { shopId: shop.id, userId: targetUser.id, role: 'owner' },
        update: { role: 'owner' },
      });

      const remainingActive = await tx.license.findFirst({
        where: {
          status: 'active',
          shop: { members: { some: { userId: input.fromUserId } } },
        },
      });
      await tx.user.update({
        where: { id: input.fromUserId },
        data: { subscriptionStatus: remainingActive ? 'active' : 'trial' },
      });

      const shopLicense = await tx.license.findUnique({ where: { shopId: shop.id } });
      if (shopLicense) {
        await tx.license.update({
          where: { shopId: shop.id },
          data: { ownerId: targetUser.id },
        });
        if (shopLicense.status === 'active') {
          await tx.user.update({
            where: { id: targetUser.id },
            data: { subscriptionStatus: 'active' },
          });
        }
      }

      return nextShop;
    });

    return { ok: true, shop: mapShop(updated) };
  }

  async listAdminPayments(filter?: {
    status?: PaymentSubmissionStatus;
    paymentMethod?: ManualPaymentMethod;
    search?: string;
  }): Promise<PaymentSubmissionRecord[]> {
    const rows = await this.prisma.paymentSubmission.findMany({
      where: {
        ...(filter?.status ? { status: filter.status } : {}),
        ...(filter?.paymentMethod ? { paymentMethod: filter.paymentMethod } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            email: true,
            phone: true,
            ownedShops: { select: { name: true }, take: 1 },
          },
        },
      },
    });
    const mapped = rows.map((r) => this.mapPaymentSubmission(r));
    const q = filter?.search?.trim().toLowerCase();
    if (!q) return mapped;
    return mapped.filter((s) =>
      [s.fullName, s.transactionNumber, s.userPhone, s.userEmail, s.shopName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  private async updateUserAndShopLicenses(
    userId: string,
    status: LicenseStatus,
    feeAmount?: number,
    targetShopId?: string
  ): Promise<LicenseRecord | null> {
    const now = new Date();
    await this.prisma.user.update({
      where: { id: userId },
      data: { subscriptionStatus: status },
    });
    const memberships = await this.prisma.shopUser.findMany({
      where: { userId },
      select: { shopId: true },
      orderBy: { createdAt: 'desc' },
    });
    const shopsToUpdate = targetShopId
      ? memberships.filter((m) => m.shopId === targetShopId)
      : memberships.slice(0, 1);

    let primary: LicenseRecord | null = null;
    for (const m of shopsToUpdate) {
      const l = await this.prisma.license.upsert({
        where: { shopId: m.shopId },
        create: {
          shopId: m.shopId,
          status,
          activatedAt: status === 'active' ? now : undefined,
          feeAmount: feeAmount ?? backendConfig.defaultLicenseFee,
          currency: backendConfig.defaultCurrency,
          deviceId: 'MANUAL-PAYMENT',
        },
        update: {
          status,
          ...(status === 'active' ? { activatedAt: now } : {}),
          ...(feeAmount !== undefined ? { feeAmount } : {}),
        },
      });
      if (!primary) {
        primary = {
          id: l.id,
          shopId: l.shopId,
          status: l.status as LicenseStatus,
          activatedAt: l.activatedAt?.toISOString(),
          trialEndsAt: l.trialEndsAt?.toISOString(),
          linkedAccountPhone: l.linkedAccountPhone ?? undefined,
          feeAmount: Number(l.feeAmount),
          currency: l.currency,
          deviceId: l.deviceId,
          createdAt: l.createdAt.toISOString(),
        };
      }
    }
    return primary;
  }

  async approvePaymentSubmission(
    paymentId: string,
    adminId: string,
    adminNote?: string
  ): Promise<
    | {
        payment: PaymentSubmissionRecord;
        user: UserRecord;
        license: LicenseRecord | null;
      }
    | { error: 'ALREADY_PROCESSED' | 'PAYMENT_ALREADY_USED' | 'SHOP_REQUIRED'; message: string }
    | null
  > {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.paymentSubmission.findUnique({ where: { id: paymentId } });
      if (!existing) return null;
      if (existing.status === 'approved' || existing.status === 'refunded') {
        return { error: 'ALREADY_PROCESSED' as const, message: 'Payment has already been processed.' };
      }
      const alreadyBound = await tx.license.findUnique({ where: { paymentId } });
      if (alreadyBound) {
        return {
          error: 'PAYMENT_ALREADY_USED' as const,
          message: 'This payment has already activated another shop.',
        };
      }

      const memberships = await tx.shopUser.findMany({
        where: { userId: existing.userId },
        select: { shopId: true },
        orderBy: { createdAt: 'asc' },
      });
      const targetShopId = existing.shopId
        ? memberships.find((m) => m.shopId === existing.shopId)?.shopId
        : memberships.length === 1
          ? memberships[0].shopId
          : undefined;
      if (!targetShopId && memberships.length > 1) {
        return {
          error: 'SHOP_REQUIRED' as const,
          message: 'Payment must specify which shop to activate because this account owns multiple shops.',
        };
      }

      const now = new Date();
      const updated = await tx.paymentSubmission.update({
        where: { id: paymentId },
        data: {
          shopId: targetShopId ?? existing.shopId,
          status: 'approved',
          adminNote: adminNote?.trim() || existing.adminNote,
          reviewedByAdminId: adminId,
          reviewedAt: now,
        },
        include: {
          user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } },
        },
      });

      let license: LicenseRecord | null = null;
      if (targetShopId) {
        const l = await tx.license.upsert({
          where: { shopId: targetShopId },
          create: {
            shopId: targetShopId,
            ownerId: existing.userId,
            licenseType: 'LIFETIME',
            status: 'active',
            purchasedAt: now,
            activatedAt: now,
            expiresAt: null,
            paymentId,
            feeAmount: existing.amountPaid,
            currency: existing.currency,
            deviceId: 'MANUAL-PAYMENT',
          },
          update: {
            ownerId: existing.userId,
            licenseType: 'LIFETIME',
            status: 'active',
            purchasedAt: now,
            activatedAt: now,
            expiresAt: null,
            paymentId,
            feeAmount: existing.amountPaid,
          },
        });
        license = this.mapLicense(l);
      }

      const userRow = await tx.user.update({
        where: { id: existing.userId },
        data: { subscriptionStatus: 'active' },
      });

      const activeLicenses = await tx.license.findMany({
        where: {
          status: 'active',
          licenseType: 'LIFETIME',
          expiresAt: null,
          paymentId: { not: null },
        },
        select: { paymentId: true },
      });
      const paymentIds = activeLicenses
        .map((l) => l.paymentId)
        .filter((id): id is string => Boolean(id));
      const qualifyingCountBefore =
        paymentIds.length > 0
          ? await tx.paymentSubmission.count({
              where: { id: { in: paymentIds }, status: 'approved' },
            })
          : 0;
      const settingsRows = await tx.appSetting.findMany();
      const settingsMap = new Map(settingsRows.map((r) => [r.key, r.value]));
      const pricingAtApproval = resolvePremiumPricing(
        {
          earlyAdopterPrice: Number(
            settingsMap.get('earlyAdopterPrice') ?? DEFAULT_APP_SETTINGS.earlyAdopterPrice
          ),
          earlyAdopterLimit: Number(
            settingsMap.get('earlyAdopterLimit') ?? DEFAULT_APP_SETTINGS.earlyAdopterLimit
          ),
          earlyAdopterEnabled:
            (settingsMap.get('earlyAdopterEnabled') ??
              String(DEFAULT_APP_SETTINGS.earlyAdopterEnabled)) !== 'false',
          standardPrice: Number(
            settingsMap.get('standardPrice') ?? DEFAULT_APP_SETTINGS.standardPrice
          ),
          currency: settingsMap.get('currency') ?? DEFAULT_APP_SETTINGS.currency,
        },
        qualifyingCountBefore
      );

      await tx.licenseAuditLog.create({
        data: {
          actorUserId: adminId,
          targetUserId: existing.userId,
          shopId: targetShopId,
          shopLicenseId: license?.id,
          paymentId,
          action: 'PAYMENT_VERIFIED',
          metadata: {
            amountPaid: Number(existing.amountPaid),
            paymentMethod: existing.paymentMethod,
            pricingTier: pricingAtApproval.currentTier,
            qualifyingCountAtApproval: qualifyingCountBefore + (license ? 1 : 0),
          },
        },
      });
      if (license) {
        await tx.licenseAuditLog.create({
          data: {
            actorUserId: adminId,
            targetUserId: existing.userId,
            shopId: targetShopId,
            shopLicenseId: license.id,
            paymentId,
            action: 'LICENSE_ACTIVATED',
            metadata: { via: 'manual_payment', licenseType: 'LIFETIME' },
          },
        });
      }

      return {
        payment: this.mapPaymentSubmission(updated),
        user: mapUser(userRow),
        license,
      };
    });
  }

  async rejectPaymentSubmission(
    paymentId: string,
    adminId: string,
    adminNote?: string
  ): Promise<PaymentSubmissionRecord | null> {
    const existing = await this.prisma.paymentSubmission.findUnique({ where: { id: paymentId } });
    if (!existing) return null;

    const updated = await this.prisma.paymentSubmission.update({
      where: { id: paymentId },
      data: {
        status: 'rejected',
        adminNote: adminNote?.trim() || existing.adminNote,
        reviewedByAdminId: adminId,
        reviewedAt: new Date(),
      },
      include: { user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } } },
    });
    await this.prisma.licenseAuditLog.create({
      data: {
        actorUserId: adminId,
        targetUserId: existing.userId,
        shopId: existing.shopId,
        paymentId,
        action: 'PAYMENT_REJECTED',
        metadata: { adminNote: adminNote ?? null },
      },
    });
    return this.mapPaymentSubmission(updated);
  }

  async getAdminDashboardStats(): Promise<AdminDashboardStats> {
    const [
      totalUsers,
      activeUsers,
      activePaidUsers,
      pendingVerifications,
      approvedPayments,
      rejectedPaymentsCount,
      totalShops,
      totalInstalls,
      recentRows,
      settings,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: { not: 'platform_admin' } } }),
      this.prisma.user.count({ where: { role: { not: 'platform_admin' }, isActive: true } }),
      this.prisma.user.count({
        where: { role: { not: 'platform_admin' }, subscriptionStatus: 'active' },
      }),
      this.prisma.paymentSubmission.count({ where: { status: 'pending' } }),
      this.prisma.paymentSubmission.findMany({
        where: { status: 'approved' },
        select: { amountPaid: true },
      }),
      this.prisma.paymentSubmission.count({ where: { status: 'rejected' } }),
      this.prisma.shop.count(),
      this.prisma.appInstall.count(),
      this.prisma.paymentSubmission.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } } },
      }),
      this.getAppSettings(),
    ]);

    return {
      totalUsers,
      activeUsers,
      activeSubscriptions: activePaidUsers,
      activePaidUsers,
      pendingVerifications,
      approvedPaymentsCount: approvedPayments.length,
      rejectedPaymentsCount,
      totalRevenue: approvedPayments.reduce((sum, p) => sum + Number(p.amountPaid), 0),
      currency: settings.currency,
      totalShops,
      totalInstalls,
      recentPayments: recentRows.map((r) => this.mapPaymentSubmission(r)),
    };
  }

  async recordAppInstall(input: {
    deviceId: string;
    platform?: string;
    appVersion?: string;
  }): Promise<void> {
    const deviceId = input.deviceId.trim();
    if (!deviceId) return;
    await this.prisma.appInstall.upsert({
      where: { deviceId },
      create: {
        deviceId,
        platform: input.platform ?? 'android',
        appVersion: input.appVersion ?? '1.0.0',
      },
      update: {},
    });
  }

  async listAdminUsers(filter?: {
    search?: string;
    status?: 'all' | 'active' | 'inactive' | 'paid' | 'trial' | 'free_basic';
  }): Promise<AdminUserSummary[]> {
    const rows = await this.prisma.user.findMany({
      where: { role: { not: 'platform_admin' } },
      orderBy: { createdAt: 'desc' },
      include: {
        ownedShops: {
          include: { license: true },
        },
        paymentSubmissions: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    const q = filter?.search?.trim().toLowerCase();
    return rows
      .map((u): AdminUserSummary => {
        const payments = u.paymentSubmissions.map((p) =>
          this.mapPaymentSubmission({
            ...p,
            user: {
              email: u.email,
              phone: u.phone,
              ownedShops: u.ownedShops.map((s) => ({ name: s.name })),
            },
          })
        );
        const totalPaid = payments
          .filter((p) => p.status === 'approved')
          .reduce((sum, p) => sum + p.amountPaid, 0);
        return {
          id: u.id,
          email: u.email ?? undefined,
          phone: u.phone ?? undefined,
          fullName: u.fullName,
          role: u.role as UserRecord['role'],
          isActive: u.isActive,
          subscriptionStatus: (u.subscriptionStatus ||
            u.ownedShops[0]?.license?.status ||
            'trial') as LicenseStatus,
          createdAt: u.createdAt.toISOString(),
          updatedAt: u.updatedAt.toISOString(),
          shops: u.ownedShops.map((s) => ({
            id: s.id,
            name: s.name,
            licenseStatus: (s.license?.status ?? 'trial') as LicenseStatus,
          })),
          totalPaid,
          paymentCount: payments.length,
          lastPaymentStatus: payments[0]?.status,
          payments,
        };
      })
      .filter((u) => {
        if (filter?.status === 'active' && !u.isActive) return false;
        if (filter?.status === 'inactive' && u.isActive) return false;
        if (filter?.status === 'paid' && u.subscriptionStatus !== 'active') return false;
        if (filter?.status === 'trial' && u.subscriptionStatus !== 'trial') return false;
        if (filter?.status === 'free_basic' && u.subscriptionStatus !== 'free_basic') return false;
        if (q) {
          const hay = [u.fullName, u.phone, u.email, ...u.shops.map((s) => s.name)]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }

  async adminUpdateUser(
    userId: string,
    updates: { isActive?: boolean; subscriptionStatus?: LicenseStatus }
  ): Promise<AdminUserSummary | null> {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) return null;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(updates.isActive !== undefined ? { isActive: updates.isActive } : {}),
        ...(updates.subscriptionStatus !== undefined
          ? { subscriptionStatus: updates.subscriptionStatus }
          : {}),
      },
    });
    if (updates.subscriptionStatus) {
      await this.updateUserAndShopLicenses(userId, updates.subscriptionStatus);
    }

    const list = await this.listAdminUsers();
    return list.find((u) => u.id === userId) ?? null;
  }

  async updateUserTwoFactor(
    userId: string,
    updates: {
      twoFactorEnabled: boolean;
      twoFactorSecret?: string | null;
      twoFactorRecoveryCodes?: string[] | null;
    }
  ): Promise<UserRecord | null> {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) return null;

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: updates.twoFactorEnabled,
        ...(updates.twoFactorSecret !== undefined
          ? { twoFactorSecret: updates.twoFactorSecret }
          : {}),
        ...(updates.twoFactorRecoveryCodes !== undefined
          ? {
              twoFactorRecoveryCodes:
                updates.twoFactorRecoveryCodes === null
                  ? Prisma.DbNull
                  : updates.twoFactorRecoveryCodes,
            }
          : {}),
      },
    });
    return mapUser(updated);
  }

  async getAppSettings(): Promise<AppSettingsRecord> {
    const rows = await this.prisma.appSetting.findMany();
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      subscriptionFee: Number(map.get('subscriptionFee') ?? DEFAULT_APP_SETTINGS.subscriptionFee),
      earlyAdopterPrice: Number(
        map.get('earlyAdopterPrice') ?? DEFAULT_APP_SETTINGS.earlyAdopterPrice
      ),
      earlyAdopterLimit: Number(
        map.get('earlyAdopterLimit') ?? DEFAULT_APP_SETTINGS.earlyAdopterLimit
      ),
      earlyAdopterEnabled:
        (map.get('earlyAdopterEnabled') ?? String(DEFAULT_APP_SETTINGS.earlyAdopterEnabled)) !==
        'false',
      standardPrice: Number(map.get('standardPrice') ?? DEFAULT_APP_SETTINGS.standardPrice),
      currency: map.get('currency') ?? DEFAULT_APP_SETTINGS.currency,
      trialDays: Number(map.get('trialDays') ?? DEFAULT_APP_SETTINGS.trialDays),
      freeUseLimit: Number(map.get('freeUseLimit') ?? DEFAULT_APP_SETTINGS.freeUseLimit),
      maxFreeProducts: Number(map.get('maxFreeProducts') ?? DEFAULT_APP_SETTINGS.maxFreeProducts),
      maxFreeCustomers: Number(map.get('maxFreeCustomers') ?? DEFAULT_APP_SETTINGS.maxFreeCustomers),
      supportPhone: map.get('supportPhone') ?? DEFAULT_APP_SETTINGS.supportPhone,
      supportEmail: map.get('supportEmail') ?? DEFAULT_APP_SETTINGS.supportEmail,
      announcementText: map.get('announcementText') ?? DEFAULT_APP_SETTINGS.announcementText,
    };
  }

  async getQualifyingPaidLicenseCount(): Promise<number> {
    const activeLicenses = await this.prisma.license.findMany({
      where: {
        status: 'active',
        licenseType: 'LIFETIME',
        expiresAt: null,
        paymentId: { not: null },
      },
      select: { paymentId: true },
    });
    const paymentIds = activeLicenses
      .map((l) => l.paymentId)
      .filter((id): id is string => Boolean(id));
    if (paymentIds.length === 0) return 0;
    return this.prisma.paymentSubmission.count({
      where: { id: { in: paymentIds }, status: 'approved' },
    });
  }

  async updateAppSettings(updates: Partial<AppSettingsRecord>): Promise<AppSettingsRecord> {
    const current = await this.getAppSettings();
    const entries = Object.entries(updates).filter(([, v]) => v !== undefined);
    await Promise.all(
      entries.map(([key, value]) =>
        this.prisma.appSetting.upsert({
          where: { key },
          create: { key, value: String(value) },
          update: { value: String(value) },
        })
      )
    );
    if (
      updates.trialDays !== undefined &&
      Number.isFinite(updates.trialDays) &&
      updates.trialDays !== current.trialDays
    ) {
      const safeDays = Math.max(0, updates.trialDays);
      const now = new Date();
      const activeTrials = await this.prisma.accountTrial.findMany({
        where: { status: 'ACTIVE' },
        select: { userId: true, startedAt: true },
      });
      await Promise.all(
        activeTrials.map(async (trial) => {
          const nextTrialEndsAt = new Date(trial.startedAt.getTime() + safeDays * 86400000);
          const nextTrialStatus = nextTrialEndsAt.getTime() <= now.getTime() ? 'EXPIRED' : 'ACTIVE';
          await this.prisma.$transaction([
            this.prisma.accountTrial.update({
              where: { userId: trial.userId },
              data: {
                trialEndsAt: nextTrialEndsAt,
                status: nextTrialStatus,
              },
            }),
            this.prisma.license.updateMany({
              where: { shop: { ownerId: trial.userId }, status: 'trial' },
              data: {
                trialEndsAt: nextTrialEndsAt,
                status: nextTrialStatus === 'EXPIRED' ? 'free_basic' : 'trial',
              },
            }),
          ]);
        })
      );
    }
    return this.getAppSettings();
  }

  private async ensureSeededBusinessCategories(): Promise<void> {
    const count = await this.prisma.businessCategory.count();
    if (count > 0) return;

    for (const cat of DEFAULT_BUSINESS_CATEGORIES) {
      await this.prisma.businessCategory.upsert({
        where: { key: cat.key },
        create: {
          id: cat.id,
          key: cat.key,
          name: cat.name,
          description: cat.description,
          businessModel: cat.businessModel,
          defaultConfig: cat.defaultConfig as unknown as Prisma.InputJsonValue,
          isActive: cat.isActive,
          sortOrder: cat.sortOrder,
          subcategories: {
            create: cat.subcategories.map((sub) => ({
              id: sub.id,
              key: sub.key,
              name: sub.name,
              defaultConfig: sub.defaultConfig
                ? (sub.defaultConfig as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              isActive: true,
              sortOrder: sub.sortOrder,
            })),
          },
        },
        update: {},
      });
    }
  }

  async listBusinessCategories(includeInactive = false): Promise<BusinessCategoryRecord[]> {
    await this.ensureSeededBusinessCategories();
    const rows = await this.prisma.businessCategory.findMany({
      where: includeInactive ? undefined : { isActive: true },
      include: {
        subcategories: {
          where: includeInactive ? undefined : { isActive: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((c) => ({
      id: c.id,
      key: c.key,
      name: c.name,
      description: c.description ?? undefined,
      businessModel: c.businessModel as BusinessModel,
      defaultConfig: resolveFeatureConfig(
        c.key,
        (c.defaultConfig as Partial<BusinessFeatureConfig> | null) ?? undefined
      ),
      isActive: c.isActive,
      sortOrder: c.sortOrder,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      subcategories: c.subcategories.map((s) => ({
        id: s.id,
        businessCategoryId: s.businessCategoryId,
        key: s.key,
        name: s.name,
        defaultConfig: (s.defaultConfig as Partial<BusinessFeatureConfig> | null) ?? undefined,
        isActive: s.isActive,
        sortOrder: s.sortOrder,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
    }));
  }

  async upsertBusinessCategory(input: {
    id?: string;
    key: string;
    name: string;
    description?: string;
    businessModel?: BusinessModel;
    defaultConfig?: Partial<BusinessFeatureConfig>;
    isActive?: boolean;
    sortOrder?: number;
  }): Promise<BusinessCategoryRecord> {
    await this.ensureSeededBusinessCategories();
    const config = resolveFeatureConfig(input.key, input.defaultConfig);
    const saved = await this.prisma.businessCategory.upsert({
      where: input.id ? { id: input.id } : { key: input.key },
      create: {
        ...(input.id ? { id: input.id } : {}),
        key: input.key,
        name: input.name,
        description: input.description,
        businessModel: input.businessModel ?? 'product',
        defaultConfig: config as unknown as Prisma.InputJsonValue,
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 99,
      },
      update: {
        key: input.key,
        name: input.name,
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.businessModel !== undefined ? { businessModel: input.businessModel } : {}),
        ...(input.defaultConfig !== undefined
          ? { defaultConfig: config as unknown as Prisma.InputJsonValue }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
      include: { subcategories: { orderBy: { sortOrder: 'asc' } } },
    });
    return {
      id: saved.id,
      key: saved.key,
      name: saved.name,
      description: saved.description ?? undefined,
      businessModel: saved.businessModel as BusinessModel,
      defaultConfig: resolveFeatureConfig(
        saved.key,
        (saved.defaultConfig as Partial<BusinessFeatureConfig> | null) ?? undefined
      ),
      isActive: saved.isActive,
      sortOrder: saved.sortOrder,
      createdAt: saved.createdAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
      subcategories: saved.subcategories.map((s) => ({
        id: s.id,
        businessCategoryId: s.businessCategoryId,
        key: s.key,
        name: s.name,
        defaultConfig: (s.defaultConfig as Partial<BusinessFeatureConfig> | null) ?? undefined,
        isActive: s.isActive,
        sortOrder: s.sortOrder,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
    };
  }

  async upsertBusinessSubcategory(input: {
    id?: string;
    businessCategoryId: string;
    key: string;
    name: string;
    defaultConfig?: Partial<BusinessFeatureConfig>;
    isActive?: boolean;
    sortOrder?: number;
  }): Promise<BusinessSubcategoryRecord | null> {
    const parent = await this.prisma.businessCategory.findUnique({
      where: { id: input.businessCategoryId },
    });
    if (!parent) return null;
    const saved = await this.prisma.businessSubcategory.upsert({
      where: input.id
        ? { id: input.id }
        : { businessCategoryId_key: { businessCategoryId: input.businessCategoryId, key: input.key } },
      create: {
        ...(input.id ? { id: input.id } : {}),
        businessCategoryId: input.businessCategoryId,
        key: input.key,
        name: input.name,
        defaultConfig: input.defaultConfig
          ? (input.defaultConfig as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 99,
      },
      update: {
        key: input.key,
        name: input.name,
        ...(input.defaultConfig !== undefined
          ? { defaultConfig: input.defaultConfig as unknown as Prisma.InputJsonValue }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    });
    return {
      id: saved.id,
      businessCategoryId: saved.businessCategoryId,
      key: saved.key,
      name: saved.name,
      defaultConfig: (saved.defaultConfig as Partial<BusinessFeatureConfig> | null) ?? undefined,
      isActive: saved.isActive,
      sortOrder: saved.sortOrder,
      createdAt: saved.createdAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  async listAdminBusinesses(filter?: {
    categoryKey?: string;
    status?: 'active' | 'suspended';
    search?: string;
  }): Promise<{ businesses: AdminBusinessSummary[]; statsByCategory: CategoryRegistrationStat[] }> {
    const categories = await this.listBusinessCategories(true);
    const shops = await this.prisma.shop.findMany({
      include: { license: true, businessCategory: true, businessSubcategory: true },
      orderBy: { createdAt: 'desc' },
    });

    const statsByCategory: CategoryRegistrationStat[] = categories.map((cat) => {
      const matching = shops.filter((s) => {
        const key = s.businessCategory?.key ?? resolveLegacyBusinessType(s.businessType).categoryKey;
        return key === cat.key;
      });
      return {
        categoryId: cat.id,
        categoryKey: cat.key,
        categoryName: cat.name,
        totalBusinesses: matching.length,
        activeBusinesses: matching.filter((s) => s.status === 'active').length,
        suspendedBusinesses: matching.filter((s) => s.status === 'suspended').length,
      };
    });

    const businesses: AdminBusinessSummary[] = shops
      .map((s) => {
        const resolvedKey =
          s.businessCategory?.key ?? resolveLegacyBusinessType(s.businessType).categoryKey;
        const cat = categories.find((c) => c.key === resolvedKey);
        return {
          id: s.id,
          name: s.name,
          ownerId: s.ownerId,
          ownerName: s.ownerName,
          phone: s.phone ?? undefined,
          address: s.address ?? undefined,
          businessType: s.businessType,
          businessCategoryId: cat?.id ?? s.businessCategoryId ?? undefined,
          businessCategoryName: cat?.name ?? s.businessCategory?.name,
          businessSubcategoryId: s.businessSubcategoryId ?? undefined,
          businessSubcategoryName: s.businessSubcategory?.name,
          businessModel: (s.businessModel as BusinessModel) ?? cat?.businessModel ?? 'product',
          status: (s.status as 'active' | 'suspended') ?? 'active',
          licenseStatus: (s.license?.status as LicenseStatus) ?? 'trial',
          createdAt: s.createdAt.toISOString(),
        };
      })
      .filter((b) => {
        if (filter?.categoryKey && filter.categoryKey !== 'all') {
          const cat = categories.find((c) => c.id === b.businessCategoryId);
          if (cat?.key !== filter.categoryKey && b.businessType !== filter.categoryKey) return false;
        }
        if (filter?.status && b.status !== filter.status) return false;
        if (filter?.search?.trim()) {
          const q = filter.search.trim().toLowerCase();
          const hay = `${b.name} ${b.ownerName} ${b.phone ?? ''} ${b.businessCategoryName ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    return { businesses, statsByCategory };
  }

  async updateBusinessStatus(shopId: string, status: 'active' | 'suspended'): Promise<ShopRecord | null> {
    const existing = await this.prisma.shop.findUnique({ where: { id: shopId } });
    if (!existing) return null;
    const updated = await this.prisma.shop.update({
      where: { id: shopId },
      data: { status },
    });
    return mapShop(updated);
  }

  async listProductVariants(shopId: string, productId?: string): Promise<ProductVariantRecord[]> {
    const rows = await this.prisma.productVariant.findMany({
      where: { shopId, ...(productId ? { productId } : {}) },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shopId,
      productId: r.productId,
      sku: r.sku ?? undefined,
      size: r.size ?? undefined,
      color: r.color ?? undefined,
      variantName: r.variantName,
      buyingPrice: Number(r.buyingPrice),
      sellingPrice: Number(r.sellingPrice),
      wholesalePrice: r.wholesalePrice ? Number(r.wholesalePrice) : undefined,
      currentStock: Number(r.currentStock),
      minimumStock: Number(r.minimumStock),
      barcode: r.barcode ?? undefined,
      imageUri: r.imageUri ?? undefined,
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async upsertProductVariant(variant: ProductVariantRecord): Promise<ProductVariantRecord> {
    const row = await this.prisma.productVariant.upsert({
      where: { id: variant.id },
      create: {
        id: variant.id,
        shopId: variant.shopId,
        productId: variant.productId,
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        variantName: variant.variantName,
        buyingPrice: variant.buyingPrice,
        sellingPrice: variant.sellingPrice,
        wholesalePrice: variant.wholesalePrice,
        currentStock: variant.currentStock,
        minimumStock: variant.minimumStock,
        barcode: variant.barcode,
        imageUri: variant.imageUri,
        isActive: variant.isActive,
      },
      update: {
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        variantName: variant.variantName,
        buyingPrice: variant.buyingPrice,
        sellingPrice: variant.sellingPrice,
        wholesalePrice: variant.wholesalePrice,
        currentStock: variant.currentStock,
        minimumStock: variant.minimumStock,
        barcode: variant.barcode,
        imageUri: variant.imageUri,
        isActive: variant.isActive,
      },
    });
    return {
      ...variant,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listProductUnits(shopId: string, productId?: string): Promise<ProductUnitRecord[]> {
    const rows = await this.prisma.productUnit.findMany({
      where: { shopId, ...(productId ? { productId } : {}) },
      orderBy: { conversionFactor: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shopId,
      productId: r.productId,
      unitName: r.unitName,
      conversionFactor: Number(r.conversionFactor),
      isBaseUnit: r.isBaseUnit,
      retailPrice: Number(r.retailPrice),
      wholesalePrice: r.wholesalePrice ? Number(r.wholesalePrice) : undefined,
      barcode: r.barcode ?? undefined,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async upsertProductUnit(unit: ProductUnitRecord): Promise<ProductUnitRecord> {
    const row = await this.prisma.productUnit.upsert({
      where: { id: unit.id },
      create: {
        id: unit.id,
        shopId: unit.shopId,
        productId: unit.productId,
        unitName: unit.unitName,
        conversionFactor: unit.conversionFactor,
        isBaseUnit: unit.isBaseUnit,
        retailPrice: unit.retailPrice,
        wholesalePrice: unit.wholesalePrice,
        barcode: unit.barcode,
      },
      update: {
        unitName: unit.unitName,
        conversionFactor: unit.conversionFactor,
        isBaseUnit: unit.isBaseUnit,
        retailPrice: unit.retailPrice,
        wholesalePrice: unit.wholesalePrice,
        barcode: unit.barcode,
      },
    });
    return {
      ...unit,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listProductSerials(
    shopId: string,
    productId?: string,
    status?: string
  ): Promise<ProductSerialRecord[]> {
    const rows = await this.prisma.productSerial.findMany({
      where: { shopId, ...(productId ? { productId } : {}), ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shopId,
      productId: r.productId,
      variantId: r.variantId ?? undefined,
      serialNumber: r.serialNumber,
      imei: r.imei ?? undefined,
      status: r.status as ProductSerialRecord['status'],
      purchaseId: r.purchaseId ?? undefined,
      saleId: r.saleId ?? undefined,
      warrantyEndsAt: r.warrantyEndsAt ?? undefined,
      notes: r.notes ?? undefined,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async upsertProductSerial(serial: ProductSerialRecord): Promise<ProductSerialRecord> {
    const row = await this.prisma.productSerial.upsert({
      where: { id: serial.id },
      create: {
        id: serial.id,
        shopId: serial.shopId,
        productId: serial.productId,
        variantId: serial.variantId,
        serialNumber: serial.serialNumber,
        imei: serial.imei,
        status: serial.status,
        purchaseId: serial.purchaseId,
        saleId: serial.saleId,
        warrantyEndsAt: serial.warrantyEndsAt,
        notes: serial.notes,
      },
      update: {
        variantId: serial.variantId,
        serialNumber: serial.serialNumber,
        imei: serial.imei,
        status: serial.status,
        purchaseId: serial.purchaseId,
        saleId: serial.saleId,
        warrantyEndsAt: serial.warrantyEndsAt,
        notes: serial.notes,
      },
    });
    return {
      ...serial,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listCustomerProductPrices(
    shopId: string,
    customerId?: string
  ): Promise<CustomerProductPriceRecord[]> {
    const rows = await this.prisma.customerProductPrice.findMany({
      where: { shopId, ...(customerId ? { customerId } : {}) },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shopId,
      customerId: r.customerId,
      productId: r.productId,
      unitName: r.unitName,
      customPrice: Number(r.customPrice),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async upsertCustomerProductPrice(
    price: CustomerProductPriceRecord
  ): Promise<CustomerProductPriceRecord> {
    const row = await this.prisma.customerProductPrice.upsert({
      where: { id: price.id },
      create: {
        id: price.id,
        shopId: price.shopId,
        customerId: price.customerId,
        productId: price.productId,
        unitName: price.unitName,
        customPrice: price.customPrice,
      },
      update: {
        unitName: price.unitName,
        customPrice: price.customPrice,
      },
    });
    return {
      ...price,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
