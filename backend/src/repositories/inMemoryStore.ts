import crypto from 'node:crypto';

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

export class InMemoryBackendStore implements BackendStore {
  private users = new Map<string, UserRecord>();
  private refreshTokens = new Map<string, string>();
  private shops = new Map<string, ShopRecord>();
  private memberships = new Set<string>(); // `${shopId}:${userId}`

  private products = new Map<string, ProductRecord>();
  private customers = new Map<string, PartyRecord>();
  private suppliers = new Map<string, PartyRecord>();
  private sales = new Map<string, SaleRecord>();
  private purchases = new Map<string, PurchaseRecord>();
  private payments = new Map<string, PaymentRecord>();
  private expenses = new Map<string, ExpenseRecord>();

  private idempotencyKeys = new Set<string>();
  private syncEvents: SyncEventRecord[] = [];
  private lastSyncByShop = new Map<string, string>();
  private licenses = new Map<string, LicenseRecord>(); // shopId -> LicenseRecord
  private activationCodes = new Map<string, ActivationCodeRecord>(); // codeHash -> record

  async createUser(
    input: Omit<UserRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<UserRecord> {
    const now = new Date().toISOString();
    const user: UserRecord = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(user.id, user);
    return user;
  }

  async findUserByIdentifier(identifier: {
    email?: string;
    phone?: string;
  }): Promise<UserRecord | null> {
    for (const u of this.users.values()) {
      if (identifier.email && u.email?.toLowerCase() === identifier.email.toLowerCase()) {
        return u;
      }
      if (identifier.phone && u.phone === identifier.phone) {
        return u;
      }
    }
    return null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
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
    const now = new Date().toISOString();
    const shop: ShopRecord = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.shops.set(shop.id, shop);
    this.memberships.add(`${shop.id}:${shop.ownerId}`);

    const trialEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    this.licenses.set(shop.id, {
      id: crypto.randomUUID(),
      shopId: shop.id,
      status: 'trial',
      trialEndsAt,
      feeAmount: backendConfig.defaultLicenseFee,
      currency: backendConfig.defaultCurrency,
      deviceId,
      createdAt: now,
    });
    return shop;
  }

  async listShopsForUser(userId: string): Promise<ShopRecord[]> {
    const out: ShopRecord[] = [];
    for (const shop of this.shops.values()) {
      if (this.memberships.has(`${shop.id}:${userId}`)) {
        out.push(shop);
      }
    }
    return out;
  }

  async getShopById(shopId: string): Promise<ShopRecord | null> {
    return this.shops.get(shopId) ?? null;
  }

  async updateShop(shopId: string, updates: Partial<ShopRecord>): Promise<ShopRecord | null> {
    const existing = this.shops.get(shopId);
    if (!existing) return null;
    const updated: ShopRecord = {
      ...existing,
      ...updates,
      id: existing.id,
      ownerId: existing.ownerId,
      updatedAt: new Date().toISOString(),
    };
    this.shops.set(shopId, updated);
    return updated;
  }

  async isShopMember(shopId: string, userId: string): Promise<boolean> {
    return this.memberships.has(`${shopId}:${userId}`);
  }

  async listProducts(shopId: string): Promise<ProductRecord[]> {
    return Array.from(this.products.values()).filter((p) => p.shopId === shopId);
  }

  async upsertProduct(product: ProductRecord): Promise<ProductRecord> {
    this.products.set(product.id, product);
    return product;
  }

  async archiveProduct(shopId: string, productId: string): Promise<ProductRecord | null> {
    const p = this.products.get(productId);
    if (!p || p.shopId !== shopId) return null;
    const updated = { ...p, isActive: false, updatedAt: new Date().toISOString() };
    this.products.set(productId, updated);
    return updated;
  }

  async listCustomers(shopId: string): Promise<PartyRecord[]> {
    return Array.from(this.customers.values()).filter((c) => c.shopId === shopId);
  }

  async upsertCustomer(customer: PartyRecord): Promise<PartyRecord> {
    this.customers.set(customer.id, customer);
    return customer;
  }

  async listSuppliers(shopId: string): Promise<PartyRecord[]> {
    return Array.from(this.suppliers.values()).filter((s) => s.shopId === shopId);
  }

  async upsertSupplier(supplier: PartyRecord): Promise<PartyRecord> {
    this.suppliers.set(supplier.id, supplier);
    return supplier;
  }

  async listSales(shopId: string): Promise<SaleRecord[]> {
    return Array.from(this.sales.values()).filter((s) => s.shopId === shopId);
  }

  async createSale(sale: SaleRecord): Promise<SaleRecord> {
    this.sales.set(sale.id, sale);
    return sale;
  }

  async listPurchases(shopId: string): Promise<PurchaseRecord[]> {
    return Array.from(this.purchases.values()).filter((p) => p.shopId === shopId);
  }

  async createPurchase(purchase: PurchaseRecord): Promise<PurchaseRecord> {
    this.purchases.set(purchase.id, purchase);
    return purchase;
  }

  async listPayments(shopId: string): Promise<PaymentRecord[]> {
    return Array.from(this.payments.values()).filter((p) => p.shopId === shopId);
  }

  async createPayment(payment: PaymentRecord): Promise<PaymentRecord> {
    this.payments.set(payment.id, payment);
    return payment;
  }

  async listExpenses(shopId: string): Promise<ExpenseRecord[]> {
    return Array.from(this.expenses.values()).filter((e) => e.shopId === shopId);
  }

  async createExpense(expense: ExpenseRecord): Promise<ExpenseRecord> {
    this.expenses.set(expense.id, expense);
    return expense;
  }

  async pushSyncBatch(
    shopId: string,
    _deviceId: string,
    mutations: SyncMutationInput[]
  ): Promise<{ accepted: number; duplicates: number; cursor: number }> {
    let accepted = 0;
    let duplicates = 0;

    for (const m of mutations) {
      const compositeKey = `${shopId}:${m.idempotencyKey}`;
      if (this.idempotencyKeys.has(compositeKey)) {
        duplicates += 1;
        continue;
      }
      this.idempotencyKeys.add(compositeKey);
      const cursor = this.syncEvents.length + 1;
      const event: SyncEventRecord = {
        cursor,
        shopId,
        entityType: m.entityType,
        entityId: m.entityId,
        operationType: m.operationType,
        payload: m.payload,
        idempotencyKey: m.idempotencyKey,
        createdAt: m.createdAt ?? new Date().toISOString(),
      };
      this.syncEvents.push(event);
      this.applySyncEventToMirror(shopId, event);
      accepted += 1;
    }

    this.lastSyncByShop.set(shopId, new Date().toISOString());
    return { accepted, duplicates, cursor: this.syncEvents.length };
  }

  private applySyncEventToMirror(shopId: string, event: SyncEventRecord): void {
    const p = event.payload;
    if (event.entityType === 'product' && typeof p.name === 'string') {
      const existing = this.products.get(event.entityId);
      this.products.set(event.entityId, {
        id: event.entityId,
        shopId,
        categoryId: String(p.categoryId ?? existing?.categoryId ?? 'cat-1'),
        name: p.name,
        description: typeof p.description === 'string' ? p.description : existing?.description,
        buyingPrice: Number(p.buyingPrice ?? existing?.buyingPrice ?? 0),
        sellingPrice: Number(p.sellingPrice ?? existing?.sellingPrice ?? 0),
        unit: String(p.unit ?? existing?.unit ?? 'pcs'),
        currentStock: Number(p.currentStock ?? existing?.currentStock ?? 0),
        minimumStock: Number(p.minimumStock ?? existing?.minimumStock ?? 0),
        barcode: typeof p.barcode === 'string' ? p.barcode : existing?.barcode,
        isActive: event.operationType === 'archive' ? false : Boolean(p.isActive ?? true),
        createdAt: String(p.createdAt ?? event.createdAt),
        updatedAt: String(p.updatedAt ?? event.createdAt),
      });
    } else if (event.entityType === 'customer' && typeof p.name === 'string') {
      this.customers.set(event.entityId, {
        id: event.entityId,
        shopId,
        name: p.name,
        phone: typeof p.phone === 'string' ? p.phone : undefined,
        address: typeof p.address === 'string' ? p.address : undefined,
        notes: typeof p.notes === 'string' ? p.notes : undefined,
        createdAt: String(p.createdAt ?? event.createdAt),
        updatedAt: event.createdAt,
      });
    } else if (event.entityType === 'sale') {
      this.sales.set(event.entityId, {
        id: event.entityId,
        shopId,
        customerId: typeof p.customerId === 'string' ? p.customerId : undefined,
        invoiceNumber: String(p.invoiceNumber ?? event.entityId),
        subtotal: Number(p.subtotal ?? 0),
        discount: Number(p.discount ?? 0),
        totalAmount: Number(p.totalAmount ?? 0),
        paidAmount: Number(p.paidAmount ?? 0),
        paymentMethod: String(p.paymentMethod ?? 'cash'),
        items: Array.isArray(p.items) ? (p.items as Array<Record<string, unknown>>) : [],
        createdAt: String(p.createdAt ?? event.createdAt),
      });
    }
  }

  async pullSyncEvents(
    shopId: string,
    sinceCursor: number
  ): Promise<{ events: SyncEventRecord[]; cursor: number }> {
    const events = this.syncEvents.filter((e) => e.shopId === shopId && e.cursor > sinceCursor);
    return { events, cursor: this.syncEvents.length };
  }

  async getSyncStatus(
    shopId: string
  ): Promise<{ lastSyncAt: string | null; cursor: number; eventCount: number }> {
    const count = this.syncEvents.filter((e) => e.shopId === shopId).length;
    return {
      lastSyncAt: this.lastSyncByShop.get(shopId) ?? null,
      cursor: this.syncEvents.length,
      eventCount: count,
    };
  }

  async getShopLicense(shopId: string): Promise<LicenseRecord | null> {
    return this.licenses.get(shopId) ?? null;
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
    if (!this.shops.has(input.shopId)) {
      return { ok: false, reason: 'SHOP_NOT_FOUND' };
    }
    const codeRec = this.activationCodes.get(input.codeHash);
    if (!codeRec) {
      return { ok: false, reason: 'INVALID_CODE' };
    }
    if (codeRec.status !== 'unused') {
      return { ok: false, reason: 'ALREADY_USED' };
    }

    const now = new Date().toISOString();
    codeRec.status = 'redeemed';
    codeRec.redeemedShopId = input.shopId;
    codeRec.redeemedAt = now;

    const existing = this.licenses.get(input.shopId);
    const updated: LicenseRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      shopId: input.shopId,
      status: 'active',
      activatedAt: now,
      trialEndsAt: existing?.trialEndsAt,
      linkedAccountPhone: input.linkedAccountPhone ?? existing?.linkedAccountPhone,
      feeAmount: codeRec.feeAmount,
      currency: codeRec.currency,
      deviceId: input.deviceId,
      createdAt: existing?.createdAt ?? now,
    };
    this.licenses.set(input.shopId, updated);
    return { ok: true, license: updated };
  }

  async createActivationCodes(input: {
    codes: Array<{ codeHash: string; codeHint: string }>;
    feeAmount: number;
    currency: string;
    issuedByAdminId?: string;
    notes?: string;
  }): Promise<ActivationCodeRecord[]> {
    const now = new Date().toISOString();
    const created: ActivationCodeRecord[] = [];
    for (const c of input.codes) {
      const rec: ActivationCodeRecord = {
        id: crypto.randomUUID(),
        codeHash: c.codeHash,
        codeHint: c.codeHint,
        feeAmount: input.feeAmount,
        currency: input.currency,
        status: 'unused',
        issuedByAdminId: input.issuedByAdminId,
        notes: input.notes,
        createdAt: now,
      };
      this.activationCodes.set(rec.codeHash, rec);
      created.push(rec);
    }
    return created;
  }

  async listActivationCodes(
    status?: ActivationCodeRecord['status']
  ): Promise<ActivationCodeRecord[]> {
    const all = Array.from(this.activationCodes.values());
    return status ? all.filter((c) => c.status === status) : all;
  }

  async adminUpdateShopLicense(
    shopId: string,
    updates: { status: LicenseStatus; trialDays?: number }
  ): Promise<LicenseRecord | null> {
    if (!this.shops.has(shopId)) return null;
    const existing = this.licenses.get(shopId);
    const now = new Date().toISOString();
    const updated: LicenseRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      shopId,
      status: updates.status,
      activatedAt: updates.status === 'active' ? existing?.activatedAt ?? now : existing?.activatedAt,
      trialEndsAt:
        updates.trialDays !== undefined
          ? new Date(Date.now() + updates.trialDays * 86400000).toISOString()
          : existing?.trialEndsAt,
      linkedAccountPhone: existing?.linkedAccountPhone,
      feeAmount: existing?.feeAmount ?? backendConfig.defaultLicenseFee,
      currency: existing?.currency ?? backendConfig.defaultCurrency,
      deviceId: existing?.deviceId ?? 'ADMIN-MANAGED',
      createdAt: existing?.createdAt ?? now,
    };
    this.licenses.set(shopId, updated);
    return updated;
  }

  async getAdminOverview(): Promise<AdminOverviewStats> {
    const allLicenses = Array.from(this.licenses.values());
    const trialShops = allLicenses.filter((l) => l.status === 'trial').length;
    const freeBasicShops = allLicenses.filter((l) => l.status === 'free_basic').length;
    const activePremiumShops = allLicenses.filter((l) => l.status === 'active').length;
    const allCodes = Array.from(this.activationCodes.values());
    const unusedCodes = allCodes.filter((c) => c.status === 'unused').length;
    const redeemedCodes = allCodes.filter((c) => c.status === 'redeemed').length;
    const totalLicenseRevenue = allLicenses
      .filter((l) => l.status === 'active')
      .reduce((sum, l) => sum + l.feeAmount, 0);

    return {
      totalShops: this.shops.size,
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
