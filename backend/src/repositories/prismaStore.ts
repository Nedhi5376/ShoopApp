import { PrismaClient } from '@prisma/client';

import { backendConfig } from '../config';
import type {
  ActivationCodeRecord,
  AdminOverviewStats,
  BackendStore,
  ExpenseRecord,
  LicenseRecord,
  LicenseStatus,
  PartyRecord,
  PaymentRecord,
  ProductRecord,
  PurchaseRecord,
  SaleRecord,
  ShopRecord,
  SyncEventRecord,
  SyncMutationInput,
  UserRecord,
} from './types';

/**
 * PostgreSQL-backed Prisma implementation of BackendStore for production deployment.
 */
export class PrismaBackendStore implements BackendStore {
  private refreshTokens = new Map<string, string>();

  constructor(private readonly prisma: PrismaClient) {}

  async createUser(
    input: Omit<UserRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<UserRecord> {
    const row = await this.prisma.user.create({
      data: {
        email: input.email,
        phone: input.phone,
        passwordHash: input.passwordHash,
        role: input.role,
      },
    });
    return {
      id: row.id,
      email: row.email ?? undefined,
      phone: row.phone ?? undefined,
      passwordHash: row.passwordHash,
      role: row.role as UserRecord['role'],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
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
    if (!row) return null;
    return {
      id: row.id,
      email: row.email ?? undefined,
      phone: row.phone ?? undefined,
      passwordHash: row.passwordHash,
      role: row.role as UserRecord['role'],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    if (!row) return null;
    return {
      id: row.id,
      email: row.email ?? undefined,
      phone: row.phone ?? undefined,
      passwordHash: row.passwordHash,
      role: row.role as UserRecord['role'],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async storeRefreshToken(tokenHash: string, userId: string): Promise<void> {
    this.refreshTokens.set(tokenHash, userId);
  }

  async hasRefreshToken(tokenHash: string): Promise<boolean> {
    return this.refreshTokens.has(tokenHash);
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    this.refreshTokens.delete(tokenHash);
  }

  async createShop(
    input: Omit<ShopRecord, 'id' | 'createdAt' | 'updatedAt'>,
    deviceId = 'ANDROID-CLOUD'
  ): Promise<ShopRecord> {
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

    return {
      id: created.id,
      ownerId: created.ownerId,
      ownerName: created.ownerName,
      name: created.name,
      phone: created.phone ?? undefined,
      address: created.address ?? undefined,
      businessType: created.businessType,
      currency: created.currency,
      defaultLanguage: created.defaultLanguage as ShopRecord['defaultLanguage'],
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async listShopsForUser(userId: string): Promise<ShopRecord[]> {
    const rows = await this.prisma.shop.findMany({
      where: { members: { some: { userId } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((s) => ({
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
    }));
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
}
