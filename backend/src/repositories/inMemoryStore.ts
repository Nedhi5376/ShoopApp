import crypto from 'node:crypto';

import { backendConfig } from '../config';
import { DEFAULT_APP_SETTINGS, DEFAULT_PAYMENT_ACCOUNTS } from '../constants/defaults';
import type {
  ActivationCodeRecord,
  AdminDashboardStats,
  AdminOverviewStats,
  AdminUserSummary,
  AppSettingsRecord,
  BackendStore,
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
  PurchaseRecord,
  SaleRecord,
  ShopRecord,
  SyncEventRecord,
  SyncMutationInput,
  UserRecord,
  VerificationMethod,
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
  private paymentAccounts = new Map<ManualPaymentMethod, PaymentAccountRecord>(
    DEFAULT_PAYMENT_ACCOUNTS.map((acct) => [acct.providerKey, { ...acct }])
  );
  private paymentSubmissions = new Map<string, PaymentSubmissionRecord>();
  private appSettings: AppSettingsRecord = { ...DEFAULT_APP_SETTINGS };

  async createUser(
    input: Omit<UserRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<UserRecord> {
    const now = new Date().toISOString();
    const user: UserRecord = {
      ...input,
      fullName: input.fullName ?? '',
      isActive: input.isActive ?? true,
      subscriptionStatus: input.subscriptionStatus ?? 'trial',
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

  private enrichSubmission(sub: PaymentSubmissionRecord): PaymentSubmissionRecord {
    const user = this.users.get(sub.userId);
    const shop = sub.shopId
      ? this.shops.get(sub.shopId)
      : Array.from(this.shops.values()).find((s) => s.ownerId === sub.userId);
    return {
      ...sub,
      userEmail: user?.email,
      userPhone: user?.phone,
      shopName: shop?.name,
    };
  }

  private async activateUserLicenses(userId: string, status: LicenseStatus, feeAmount?: number): Promise<LicenseRecord | null> {
    const now = new Date().toISOString();
    const user = this.users.get(userId);
    if (user) {
      this.users.set(userId, { ...user, subscriptionStatus: status, updatedAt: now });
    }
    let primaryLicense: LicenseRecord | null = null;
    for (const shop of this.shops.values()) {
      if (shop.ownerId === userId || this.memberships.has(`${shop.id}:${userId}`)) {
        const existing = this.licenses.get(shop.id);
        const updated: LicenseRecord = {
          id: existing?.id ?? crypto.randomUUID(),
          shopId: shop.id,
          status,
          activatedAt: status === 'active' ? now : existing?.activatedAt,
          trialEndsAt: existing?.trialEndsAt,
          linkedAccountPhone: existing?.linkedAccountPhone ?? user?.phone,
          feeAmount: feeAmount ?? existing?.feeAmount ?? this.appSettings.subscriptionFee,
          currency: existing?.currency ?? this.appSettings.currency,
          deviceId: existing?.deviceId ?? 'MANUAL-PAYMENT',
          createdAt: existing?.createdAt ?? now,
        };
        this.licenses.set(shop.id, updated);
        if (!primaryLicense) primaryLicense = updated;
      }
    }
    return primaryLicense;
  }

  async listPaymentAccounts(): Promise<PaymentAccountRecord[]> {
    return Array.from(this.paymentAccounts.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async updatePaymentAccount(
    providerKey: ManualPaymentMethod,
    updates: Partial<Pick<PaymentAccountRecord, 'displayName' | 'accountType' | 'accountNumber' | 'accountName' | 'isActive'>>
  ): Promise<PaymentAccountRecord | null> {
    const existing = this.paymentAccounts.get(providerKey);
    if (!existing) return null;
    const updated: PaymentAccountRecord = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.paymentAccounts.set(providerKey, updated);
    return updated;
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
    const existingPending = Array.from(this.paymentSubmissions.values()).find(
      (s) => s.userId === input.userId && s.status === 'pending'
    );
    if (existingPending) {
      return { ok: false, reason: 'PENDING_EXISTS', existing: this.enrichSubmission(existingPending) };
    }

    const now = new Date().toISOString();
    const submission: PaymentSubmissionRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      shopId: input.shopId,
      fullName: input.fullName,
      paymentMethod: input.paymentMethod,
      verificationMethod: input.verificationMethod,
      transactionNumber: input.transactionNumber,
      amountPaid: input.amountPaid,
      receiptImageUrl: input.receiptImageUrl,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    this.paymentSubmissions.set(submission.id, submission);
    return { ok: true, submission: this.enrichSubmission(submission) };
  }

  async listPaymentSubmissionsForUser(userId: string): Promise<PaymentSubmissionRecord[]> {
    return Array.from(this.paymentSubmissions.values())
      .filter((s) => s.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => this.enrichSubmission(s));
  }

  async getUserPaymentStatus(userId: string): Promise<{
    user: UserRecord;
    subscriptionStatus: LicenseStatus;
    isActive: boolean;
    license: LicenseRecord | null;
    latestSubmission: PaymentSubmissionRecord | null;
    submissions: PaymentSubmissionRecord[];
  } | null> {
    const user = this.users.get(userId);
    if (!user) return null;
    const shops = await this.listShopsForUser(userId);
    const license = shops[0] ? (this.licenses.get(shops[0].id) ?? null) : null;
    const submissions = await this.listPaymentSubmissionsForUser(userId);
    const subscriptionStatus: LicenseStatus =
      user.subscriptionStatus === 'active' || license?.status === 'active'
        ? 'active'
        : license?.status ?? user.subscriptionStatus ?? 'trial';

    return {
      user,
      subscriptionStatus,
      isActive: user.isActive ?? true,
      license,
      latestSubmission: submissions[0] ?? null,
      submissions,
    };
  }

  async listAdminPayments(filter?: {
    status?: PaymentSubmissionStatus;
    paymentMethod?: ManualPaymentMethod;
    search?: string;
  }): Promise<PaymentSubmissionRecord[]> {
    const query = filter?.search?.trim().toLowerCase();
    return Array.from(this.paymentSubmissions.values())
      .map((s) => this.enrichSubmission(s))
      .filter((s) => {
        if (filter?.status && s.status !== filter.status) return false;
        if (filter?.paymentMethod && s.paymentMethod !== filter.paymentMethod) return false;
        if (query) {
          const hay = [s.fullName, s.transactionNumber, s.userPhone, s.userEmail, s.shopName]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
    const existing = this.paymentSubmissions.get(paymentId);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated: PaymentSubmissionRecord = {
      ...existing,
      status: 'approved',
      adminNote: adminNote?.trim() || existing.adminNote,
      reviewedByAdminId: adminId,
      reviewedAt: now,
      updatedAt: now,
    };
    this.paymentSubmissions.set(paymentId, updated);
    const license = await this.activateUserLicenses(existing.userId, 'active', existing.amountPaid);
    const user = this.users.get(existing.userId)!;
    return { payment: this.enrichSubmission(updated), user, license };
  }

  async rejectPaymentSubmission(
    paymentId: string,
    adminId: string,
    adminNote?: string
  ): Promise<PaymentSubmissionRecord | null> {
    const existing = this.paymentSubmissions.get(paymentId);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated: PaymentSubmissionRecord = {
      ...existing,
      status: 'rejected',
      adminNote: adminNote?.trim() || existing.adminNote,
      reviewedByAdminId: adminId,
      reviewedAt: now,
      updatedAt: now,
    };
    this.paymentSubmissions.set(paymentId, updated);
    return this.enrichSubmission(updated);
  }

  async getAdminDashboardStats(): Promise<AdminDashboardStats> {
    const allUsers = Array.from(this.users.values()).filter((u) => u.role !== 'platform_admin');
    const allSubmissions = Array.from(this.paymentSubmissions.values())
      .map((s) => this.enrichSubmission(s))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const approved = allSubmissions.filter((s) => s.status === 'approved');
    const pending = allSubmissions.filter((s) => s.status === 'pending');
    const rejected = allSubmissions.filter((s) => s.status === 'rejected');
    const activePaidUsers = allUsers.filter((u) => u.subscriptionStatus === 'active').length;

    return {
      totalUsers: allUsers.length,
      activeUsers: allUsers.filter((u) => u.isActive ?? true).length,
      activeSubscriptions: activePaidUsers,
      activePaidUsers,
      pendingVerifications: pending.length,
      approvedPaymentsCount: approved.length,
      rejectedPaymentsCount: rejected.length,
      totalRevenue: approved.reduce((sum, s) => sum + s.amountPaid, 0),
      currency: this.appSettings.currency,
      totalShops: this.shops.size,
      recentPayments: allSubmissions.slice(0, 8),
    };
  }

  private buildUserSummary(user: UserRecord): AdminUserSummary {
    const userShops = Array.from(this.shops.values())
      .filter((s) => s.ownerId === user.id || this.memberships.has(`${s.id}:${user.id}`))
      .map((s) => ({
        id: s.id,
        name: s.name,
        licenseStatus: this.licenses.get(s.id)?.status ?? 'trial',
      }));
    const payments = Array.from(this.paymentSubmissions.values())
      .filter((p) => p.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => this.enrichSubmission(p));
    const totalPaid = payments
      .filter((p) => p.status === 'approved')
      .reduce((sum, p) => sum + p.amountPaid, 0);

    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName ?? '',
      role: user.role,
      isActive: user.isActive ?? true,
      subscriptionStatus: user.subscriptionStatus ?? userShops[0]?.licenseStatus ?? 'trial',
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      shops: userShops,
      totalPaid,
      paymentCount: payments.length,
      lastPaymentStatus: payments[0]?.status,
      payments,
    };
  }

  async listAdminUsers(filter?: {
    search?: string;
    status?: 'all' | 'active' | 'inactive' | 'paid' | 'trial' | 'free_basic';
  }): Promise<AdminUserSummary[]> {
    const q = filter?.search?.trim().toLowerCase();
    return Array.from(this.users.values())
      .filter((u) => u.role !== 'platform_admin')
      .map((u) => this.buildUserSummary(u))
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
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async adminUpdateUser(
    userId: string,
    updates: { isActive?: boolean; subscriptionStatus?: LicenseStatus }
  ): Promise<AdminUserSummary | null> {
    const existing = this.users.get(userId);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated: UserRecord = {
      ...existing,
      isActive: updates.isActive ?? existing.isActive ?? true,
      subscriptionStatus: updates.subscriptionStatus ?? existing.subscriptionStatus ?? 'trial',
      updatedAt: now,
    };
    this.users.set(userId, updated);
    if (updates.subscriptionStatus) {
      await this.activateUserLicenses(userId, updates.subscriptionStatus);
    }
    return this.buildUserSummary(updated);
  }

  async getAppSettings(): Promise<AppSettingsRecord> {
    return { ...this.appSettings };
  }

  async updateAppSettings(updates: Partial<AppSettingsRecord>): Promise<AppSettingsRecord> {
    this.appSettings = {
      ...this.appSettings,
      ...updates,
    };
    return { ...this.appSettings };
  }
}
