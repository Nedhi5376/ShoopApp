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
import type {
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
  ExpenseRecord,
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

    const trialEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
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
      await tx.license.create({
        data: {
          shopId: shop.id,
          status: 'trial',
          trialEndsAt,
          feeAmount: backendConfig.defaultLicenseFee,
          currency: backendConfig.defaultCurrency,
          deviceId,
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
      return tx.license.upsert({
        where: { shopId: input.shopId },
        create: {
          shopId: input.shopId,
          activationCodeHash: input.codeHash,
          status: 'active',
          activatedAt: now,
          linkedAccountPhone: input.linkedAccountPhone,
          feeAmount: code.feeAmount,
          currency: code.currency,
          deviceId: input.deviceId,
        },
        update: {
          activationCodeHash: input.codeHash,
          status: 'active',
          activatedAt: now,
          linkedAccountPhone: input.linkedAccountPhone,
          feeAmount: code.feeAmount,
          currency: code.currency,
          deviceId: input.deviceId,
        },
      });
    });

    return {
      ok: true,
      license: {
        id: updated.id,
        shopId: updated.shopId,
        status: updated.status as LicenseStatus,
        activatedAt: updated.activatedAt?.toISOString(),
        trialEndsAt: updated.trialEndsAt?.toISOString(),
        linkedAccountPhone: updated.linkedAccountPhone ?? undefined,
        feeAmount: Number(updated.feeAmount),
        currency: updated.currency,
        deviceId: updated.deviceId,
        createdAt: updated.createdAt.toISOString(),
      },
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
    const l = await this.prisma.license.upsert({
      where: { shopId },
      create: {
        shopId,
        status: updates.status,
        activatedAt: updates.status === 'active' ? now : undefined,
        trialEndsAt:
          updates.trialDays !== undefined
            ? new Date(Date.now() + updates.trialDays * 86400000)
            : undefined,
        deviceId: 'ADMIN-MANAGED',
      },
      update: {
        status: updates.status,
        activatedAt: updates.status === 'active' ? now : undefined,
        trialEndsAt:
          updates.trialDays !== undefined
            ? new Date(Date.now() + updates.trialDays * 86400000)
            : undefined,
      },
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
    receiptImageUrl?: string;
  }): Promise<
    | { ok: true; submission: PaymentSubmissionRecord }
    | { ok: false; reason: 'PENDING_EXISTS'; existing: PaymentSubmissionRecord }
  > {
    const existingPending = await this.prisma.paymentSubmission.findFirst({
      where: { userId: input.userId, status: 'pending' },
      include: { user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } } },
    });
    if (existingPending) {
      return {
        ok: false,
        reason: 'PENDING_EXISTS',
        existing: this.mapPaymentSubmission(existingPending),
      };
    }

    const created = await this.prisma.paymentSubmission.create({
      data: {
        userId: input.userId,
        shopId: input.shopId,
        fullName: input.fullName,
        paymentMethod: input.paymentMethod,
        verificationMethod: input.verificationMethod,
        transactionNumber: input.transactionNumber,
        amountPaid: input.amountPaid,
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
    latestSubmission: PaymentSubmissionRecord | null;
    submissions: PaymentSubmissionRecord[];
  } | null> {
    const userRow = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!userRow) return null;
    const user = mapUser(userRow);
    const shops = await this.listShopsForUser(userId);
    const targetShop = shopId ? shops.find((s) => s.id === shopId) : shops[0];
    const license = targetShop ? await this.getShopLicense(targetShop.id) : null;
    const submissions = await this.listPaymentSubmissionsForUser(userId);
    const subscriptionStatus: LicenseStatus = shopId
      ? (license?.status ?? 'trial')
      : (license?.status ?? user.subscriptionStatus ?? 'trial');

    return {
      user,
      subscriptionStatus,
      isActive: user.isActive ?? true,
      license,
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
      if (shopLicense?.status === 'active') {
        await tx.user.update({
          where: { id: targetUser.id },
          data: { subscriptionStatus: 'active' },
        });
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
  ): Promise<{
    payment: PaymentSubmissionRecord;
    user: UserRecord;
    license: LicenseRecord | null;
  } | null> {
    const existing = await this.prisma.paymentSubmission.findUnique({ where: { id: paymentId } });
    if (!existing) return null;

    const updated = await this.prisma.paymentSubmission.update({
      where: { id: paymentId },
      data: {
        status: 'approved',
        adminNote: adminNote?.trim() || existing.adminNote,
        reviewedByAdminId: adminId,
        reviewedAt: new Date(),
      },
      include: { user: { select: { email: true, phone: true, ownedShops: { select: { name: true }, take: 1 } } } },
    });
    const license = await this.updateUserAndShopLicenses(
      existing.userId,
      'active',
      Number(existing.amountPaid),
      existing.shopId ?? undefined
    );
    const userRow = await this.prisma.user.findUnique({ where: { id: existing.userId } });
    if (!userRow) return null;

    return {
      payment: this.mapPaymentSubmission(updated),
      user: mapUser(userRow),
      license,
    };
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

  async updateAppSettings(updates: Partial<AppSettingsRecord>): Promise<AppSettingsRecord> {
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
