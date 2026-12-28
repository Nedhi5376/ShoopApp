import crypto from 'node:crypto';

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

export class InMemoryBackendStore implements BackendStore {
  private users = new Map<string, UserRecord>();
  private refreshTokens = new Map<string, string>();
  private shops = new Map<string, ShopRecord>();
  private memberships = new Set<string>(); // `${shopId}:${userId}`

  private products = new Map<string, ProductRecord>();
  private productVariants = new Map<string, ProductVariantRecord>();
  private productUnits = new Map<string, ProductUnitRecord>();
  private productSerials = new Map<string, ProductSerialRecord>();
  private customerPrices = new Map<string, CustomerProductPriceRecord>();
  private customers = new Map<string, PartyRecord>();
  private suppliers = new Map<string, PartyRecord>();
  private sales = new Map<string, SaleRecord>();
  private purchases = new Map<string, PurchaseRecord>();
  private payments = new Map<string, PaymentRecord>();
  private expenses = new Map<string, ExpenseRecord>();
  private businessCategories = new Map<string, BusinessCategoryRecord>(
    DEFAULT_BUSINESS_CATEGORIES.map((cat) => {
      const now = new Date(0).toISOString();
      return [
        cat.id,
        {
          id: cat.id,
          key: cat.key,
          name: cat.name,
          description: cat.description,
          businessModel: cat.businessModel,
          defaultConfig: { ...cat.defaultConfig },
          isActive: cat.isActive,
          sortOrder: cat.sortOrder,
          createdAt: now,
          updatedAt: now,
          subcategories: cat.subcategories.map((sub) => ({
            id: sub.id,
            businessCategoryId: cat.id,
            key: sub.key,
            name: sub.name,
            defaultConfig: sub.defaultConfig,
            isActive: true,
            sortOrder: sub.sortOrder,
            createdAt: now,
            updatedAt: now,
          })),
        },
      ];
    })
  );

  private idempotencyKeys = new Set<string>();
  private syncEvents: SyncEventRecord[] = [];
  private lastSyncByShop = new Map<string, string>();
  private licenses = new Map<string, LicenseRecord>(); // shopId -> LicenseRecord
  private accountTrials = new Map<string, AccountTrialRecord>(); // userId -> AccountTrialRecord
  private devices = new Map<string, DeviceRecord>(); // id -> DeviceRecord
  private licenseActivations = new Map<string, LicenseActivationRecord>(); // id -> record
  private licenseAuditLogs: LicenseAuditLogRecord[] = [];
  private activationCodes = new Map<string, ActivationCodeRecord>(); // codeHash -> record
  private paymentAccounts = new Map<ManualPaymentMethod, PaymentAccountRecord>(
    DEFAULT_PAYMENT_ACCOUNTS.map((acct) => [acct.providerKey, { ...acct }])
  );
  private paymentSubmissions = new Map<string, PaymentSubmissionRecord>();
  private appInstalls = new Set<string>();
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

  private appendAuditLog(entry: Omit<LicenseAuditLogRecord, 'id' | 'createdAt'>): LicenseAuditLogRecord {
    const rec: LicenseAuditLogRecord = {
      id: crypto.randomUUID(),
      ...entry,
      createdAt: new Date().toISOString(),
    };
    this.licenseAuditLogs.unshift(rec);
    return rec;
  }

  private upsertDevice(userId: string, deviceFingerprint: string): DeviceRecord {
    const now = new Date().toISOString();
    const fp = deviceFingerprint.trim() || 'UNKNOWN-DEVICE';
    const existing = Array.from(this.devices.values()).find(
      (d) => d.userId === userId && d.deviceFingerprint === fp
    );
    if (existing) {
      const updated: DeviceRecord = { ...existing, lastSeenAt: now };
      this.devices.set(existing.id, updated);
      return updated;
    }
    const created: DeviceRecord = {
      id: crypto.randomUUID(),
      userId,
      deviceFingerprint: fp,
      lastSeenAt: now,
      status: 'ACTIVE',
      registeredAt: now,
    };
    this.devices.set(created.id, created);
    return created;
  }

  async ensureAccountTrial(userId: string, deviceFingerprint?: string): Promise<AccountTrialRecord> {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (deviceFingerprint) {
      this.upsertDevice(userId, deviceFingerprint);
    }

    const existing = this.accountTrials.get(userId);
    if (existing) {
      const nextStatus = Date.parse(existing.trialEndsAt) <= nowMs ? 'EXPIRED' : 'ACTIVE';
      if (nextStatus !== existing.status) {
        const updated: AccountTrialRecord = { ...existing, status: nextStatus, updatedAt: nowIso };
        this.accountTrials.set(userId, updated);
        return updated;
      }
      return existing;
    }

    // Preserve any existing legacy shop trialEndsAt for this user
    const legacyTrialEnds = Array.from(this.shops.values())
      .filter((s) => s.ownerId === userId)
      .map((s) => this.licenses.get(s.id)?.trialEndsAt)
      .filter((d): d is string => Boolean(d) && Number.isFinite(Date.parse(d!)))
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0];

    // Device-level abuse protection: if another account already started a trial on this device,
    // inherit its earliest trialEndsAt and record an audit flag.
    let deviceTrialEnds: string | undefined;
    if (deviceFingerprint && deviceFingerprint !== 'ANDROID-DEVICE' && deviceFingerprint !== 'UNKNOWN-DEVICE') {
      const otherUsersOnDevice = Array.from(this.devices.values())
        .filter((d) => d.deviceFingerprint === deviceFingerprint && d.userId !== userId)
        .map((d) => this.accountTrials.get(d.userId)?.trialEndsAt)
        .filter((d): d is string => Boolean(d) && Number.isFinite(Date.parse(d!)))
        .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
      if (otherUsersOnDevice) {
        deviceTrialEnds = otherUsersOnDevice;
        this.appendAuditLog({
          targetUserId: userId,
          deviceId: deviceFingerprint,
          action: 'TRIAL_ABUSE_FLAGGED',
          metadata: { reason: 'device_already_used_trial', inheritedTrialEndsAt: otherUsersOnDevice },
        });
      }
    }

    const trialEndsAt =
      legacyTrialEnds ??
      deviceTrialEnds ??
      new Date(nowMs + this.appSettings.trialDays * 24 * 60 * 60 * 1000).toISOString();

    const record: AccountTrialRecord = {
      id: crypto.randomUUID(),
      userId,
      startedAt: nowIso,
      trialEndsAt,
      status: Date.parse(trialEndsAt) <= nowMs ? 'EXPIRED' : 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.accountTrials.set(userId, record);
    this.appendAuditLog({
      targetUserId: userId,
      deviceId: deviceFingerprint,
      action: 'TRIAL_STARTED',
      metadata: { trialEndsAt, source: legacyTrialEnds ? 'legacy' : deviceTrialEnds ? 'device_shared' : 'new' },
    });
    return record;
  }

  async getAccountTrial(userId: string): Promise<AccountTrialRecord | null> {
    const existing = this.accountTrials.get(userId);
    if (!existing) return null;
    const nextStatus = Date.parse(existing.trialEndsAt) <= Date.now() ? 'EXPIRED' : 'ACTIVE';
    if (nextStatus !== existing.status) {
      const updated: AccountTrialRecord = { ...existing, status: nextStatus, updatedAt: new Date().toISOString() };
      this.accountTrials.set(userId, updated);
      return updated;
    }
    return existing;
  }

  async listDevicesForUser(userId: string): Promise<DeviceRecord[]> {
    return Array.from(this.devices.values())
      .filter((d) => d.userId === userId)
      .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  }

  async revokeShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<LicenseRecord | null> {
    const existing = this.licenses.get(shopId);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated: LicenseRecord = { ...existing, status: 'revoked', updatedAt: now };
    this.licenses.set(shopId, updated);
    for (const [id, act] of this.licenseActivations.entries()) {
      if (act.shopLicenseId === existing.id && act.status === 'ACTIVE') {
        this.licenseActivations.set(id, { ...act, status: 'REVOKED', deactivatedAt: now });
      }
    }
    this.appendAuditLog({
      actorUserId: adminId,
      targetUserId: existing.ownerId,
      shopId,
      shopLicenseId: existing.id,
      action: 'LICENSE_REVOKED',
      metadata: { notes },
    });
    return updated;
  }

  async refundShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<{ license: LicenseRecord; payment?: PaymentSubmissionRecord | null } | null> {
    const existing = this.licenses.get(shopId);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated: LicenseRecord = { ...existing, status: 'refunded', updatedAt: now };
    this.licenses.set(shopId, updated);
    for (const [id, act] of this.licenseActivations.entries()) {
      if (act.shopLicenseId === existing.id && act.status === 'ACTIVE') {
        this.licenseActivations.set(id, { ...act, status: 'DEACTIVATED', deactivatedAt: now });
      }
    }
    let refundedPayment: PaymentSubmissionRecord | null = null;
    if (existing.paymentId) {
      const p = this.paymentSubmissions.get(existing.paymentId);
      if (p) {
        refundedPayment = { ...p, status: 'refunded', adminNote: notes ?? p.adminNote, updatedAt: now };
        this.paymentSubmissions.set(p.id, refundedPayment);
        this.appendAuditLog({
          actorUserId: adminId,
          targetUserId: p.userId,
          shopId,
          shopLicenseId: existing.id,
          paymentId: p.id,
          action: 'PAYMENT_REFUNDED',
          metadata: { notes },
        });
      }
    }
    this.appendAuditLog({
      actorUserId: adminId,
      targetUserId: existing.ownerId,
      shopId,
      shopLicenseId: existing.id,
      paymentId: existing.paymentId,
      action: 'LICENSE_REFUNDED',
      metadata: { notes },
    });
    return { license: updated, payment: refundedPayment ? this.enrichSubmission(refundedPayment) : null };
  }

  async restoreShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<LicenseRecord | null> {
    const existing = this.licenses.get(shopId);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated: LicenseRecord = {
      ...existing,
      status: 'active',
      licenseType: 'LIFETIME',
      expiresAt: null,
      activatedAt: existing.activatedAt ?? now,
      updatedAt: now,
    };
    this.licenses.set(shopId, updated);
    this.appendAuditLog({
      actorUserId: adminId,
      targetUserId: existing.ownerId,
      shopId,
      shopLicenseId: existing.id,
      paymentId: existing.paymentId,
      action: 'LICENSE_RESTORED',
      metadata: { notes },
    });
    return updated;
  }

  async transferLicenseDevice(input: {
    shopId: string;
    newDeviceFingerprint: string;
    adminId: string;
    notes?: string;
  }): Promise<{ license: LicenseRecord; activation: LicenseActivationRecord } | null> {
    const existing = this.licenses.get(input.shopId);
    if (!existing) return null;
    const shop = this.shops.get(input.shopId);
    const ownerId = existing.ownerId ?? shop?.ownerId;
    if (!ownerId) return null;
    const now = new Date().toISOString();
    const device = this.upsertDevice(ownerId, input.newDeviceFingerprint);
    for (const [id, act] of this.licenseActivations.entries()) {
      if (act.shopLicenseId === existing.id && act.status === 'ACTIVE') {
        this.licenseActivations.set(id, { ...act, status: 'DEACTIVATED', deactivatedAt: now });
      }
    }
    const activation: LicenseActivationRecord = {
      id: crypto.randomUUID(),
      shopLicenseId: existing.id,
      deviceId: device.id,
      activatedAt: now,
      status: 'ACTIVE',
    };
    this.licenseActivations.set(activation.id, activation);
    const updated: LicenseRecord = {
      ...existing,
      deviceId: input.newDeviceFingerprint,
      updatedAt: now,
    };
    this.licenses.set(input.shopId, updated);
    this.appendAuditLog({
      actorUserId: input.adminId,
      targetUserId: ownerId,
      shopId: input.shopId,
      shopLicenseId: existing.id,
      deviceId: device.id,
      action: 'DEVICE_TRANSFERRED',
      metadata: { previousDeviceId: existing.deviceId, newDeviceFingerprint: input.newDeviceFingerprint, notes: input.notes },
    });
    return { license: updated, activation };
  }

  async listLicenseAuditLogs(filter?: {
    shopId?: string;
    userId?: string;
    action?: LicenseAuditAction;
    limit?: number;
  }): Promise<LicenseAuditLogRecord[]> {
    const limit = Math.min(200, Math.max(1, filter?.limit ?? 100));
    return this.licenseAuditLogs
      .filter((log) => {
        if (filter?.shopId && log.shopId !== filter.shopId) return false;
        if (filter?.userId && log.targetUserId !== filter.userId && log.actorUserId !== filter.userId) {
          return false;
        }
        if (filter?.action && log.action !== filter.action) return false;
        return true;
      })
      .slice(0, limit);
  }

  async createShop(
    input: Omit<ShopRecord, 'id' | 'createdAt' | 'updatedAt'>,
    deviceId = 'ANDROID-CLOUD'
  ): Promise<ShopRecord> {
    const now = new Date().toISOString();
    const resolved = resolveLegacyBusinessType(input.businessType);
    const matchedCat =
      (input.businessCategoryId ? this.businessCategories.get(input.businessCategoryId) : undefined) ??
      Array.from(this.businessCategories.values()).find((c) => c.key === resolved.categoryKey);
    const matchedSub =
      (input.businessSubcategoryId
        ? matchedCat?.subcategories.find((s) => s.id === input.businessSubcategoryId)
        : undefined) ??
      matchedCat?.subcategories.find((s) => s.key === resolved.subcategoryKey);

    const shop: ShopRecord = {
      ...input,
      businessCategoryId: matchedCat?.id ?? input.businessCategoryId,
      businessSubcategoryId: matchedSub?.id ?? input.businessSubcategoryId,
      businessModel: input.businessModel ?? matchedCat?.businessModel ?? 'product',
      featureConfig: resolveFeatureConfig(matchedCat?.key ?? input.businessType, input.featureConfig),
      status: input.status ?? 'active',
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.shops.set(shop.id, shop);
    this.memberships.add(`${shop.id}:${shop.ownerId}`);

    const accountTrial = await this.ensureAccountTrial(input.ownerId, deviceId);
    const trialEndsAt = accountTrial.trialEndsAt;
    const isExpired = accountTrial.status === 'EXPIRED';
    const shopLicense: LicenseRecord = {
      id: crypto.randomUUID(),
      shopId: shop.id,
      ownerId: input.ownerId,
      licenseType: 'LIFETIME',
      status: isExpired ? 'free_basic' : 'trial',
      trialEndsAt,
      expiresAt: null,
      feeAmount: backendConfig.defaultLicenseFee,
      currency: backendConfig.defaultCurrency,
      deviceId,
      createdAt: now,
      updatedAt: now,
    };
    this.licenses.set(shop.id, shopLicense);
    this.appendAuditLog({
      actorUserId: input.ownerId,
      targetUserId: input.ownerId,
      shopId: shop.id,
      shopLicenseId: shopLicense.id,
      action: 'LICENSE_CREATED',
      metadata: { initialStatus: shopLicense.status, trialEndsAt },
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
    const shop = this.shops.get(input.shopId);
    const ownerId = existing?.ownerId ?? shop?.ownerId;
    const device = ownerId ? this.upsertDevice(ownerId, input.deviceId) : undefined;
    const updated: LicenseRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      shopId: input.shopId,
      ownerId,
      licenseType: 'LIFETIME',
      status: 'active',
      purchasedAt: now,
      activatedAt: now,
      expiresAt: null,
      trialEndsAt: existing?.trialEndsAt,
      linkedAccountPhone: input.linkedAccountPhone ?? existing?.linkedAccountPhone,
      feeAmount: codeRec.feeAmount,
      currency: codeRec.currency,
      deviceId: input.deviceId,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.licenses.set(input.shopId, updated);
    if (device) {
      for (const [id, act] of this.licenseActivations.entries()) {
        if (act.shopLicenseId === updated.id && act.status === 'ACTIVE') {
          this.licenseActivations.set(id, { ...act, status: 'DEACTIVATED', deactivatedAt: now });
        }
      }
      this.licenseActivations.set(crypto.randomUUID(), {
        id: crypto.randomUUID(),
        shopLicenseId: updated.id,
        deviceId: device.id,
        activatedAt: now,
        status: 'ACTIVE',
      });
    }
    this.appendAuditLog({
      actorUserId: ownerId,
      targetUserId: ownerId,
      shopId: input.shopId,
      shopLicenseId: updated.id,
      deviceId: device?.id ?? input.deviceId,
      action: 'LICENSE_ACTIVATED',
      metadata: { via: 'activation_code', codeHint: codeRec.codeHint },
    });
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
    const shop = this.shops.get(shopId);
    if (!shop) return null;
    const existing = this.licenses.get(shopId);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const nextTrialEndsAt =
      updates.trialDays !== undefined
        ? new Date(nowMs + updates.trialDays * 86400000).toISOString()
        : existing?.trialEndsAt;
    const updated: LicenseRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      shopId,
      status: updates.status,
      activatedAt: updates.status === 'active' ? existing?.activatedAt ?? now : existing?.activatedAt,
      trialEndsAt: nextTrialEndsAt,
      linkedAccountPhone: existing?.linkedAccountPhone,
      feeAmount: existing?.feeAmount ?? backendConfig.defaultLicenseFee,
      currency: existing?.currency ?? backendConfig.defaultCurrency,
      deviceId: existing?.deviceId ?? 'ADMIN-MANAGED',
      createdAt: existing?.createdAt ?? now,
    };
    this.licenses.set(shopId, updated);
    if (updates.trialDays !== undefined && nextTrialEndsAt) {
      const existingTrial = this.accountTrials.get(shop.ownerId);
      const nextTrialStatus: AccountTrialRecord['status'] =
        Date.parse(nextTrialEndsAt) <= nowMs ? 'EXPIRED' : 'ACTIVE';
      this.accountTrials.set(shop.ownerId, {
        id: existingTrial?.id ?? crypto.randomUUID(),
        userId: shop.ownerId,
        startedAt: existingTrial?.startedAt ?? now,
        trialEndsAt: nextTrialEndsAt,
        status: nextTrialStatus,
        createdAt: existingTrial?.createdAt ?? now,
        updatedAt: now,
      });
    }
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

  private async activateUserLicenses(
    userId: string,
    status: LicenseStatus,
    feeAmount?: number,
    targetShopId?: string
  ): Promise<LicenseRecord | null> {
    const now = new Date().toISOString();
    const user = this.users.get(userId);
    if (user) {
      this.users.set(userId, { ...user, subscriptionStatus: status, updatedAt: now });
    }
    const candidateShops = Array.from(this.shops.values()).filter(
      (shop) => shop.ownerId === userId || this.memberships.has(`${shop.id}:${userId}`)
    );
    const shopsToUpdate = targetShopId
      ? candidateShops.filter((shop) => shop.id === targetShopId)
      : candidateShops.slice(0, 1);

    let primaryLicense: LicenseRecord | null = null;
    for (const shop of shopsToUpdate) {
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
    currency?: string;
    receiptImageUrl?: string;
  }): Promise<
    | { ok: true; submission: PaymentSubmissionRecord }
    | { ok: false; reason: 'PENDING_EXISTS'; existing: PaymentSubmissionRecord }
    | { ok: false; reason: 'DUPLICATE_TRANSACTION' | 'INVALID_SHOP'; message: string }
  > {
    if (input.shopId) {
      const targetShop = this.shops.get(input.shopId);
      if (
        !targetShop ||
        (targetShop.ownerId !== input.userId && !this.memberships.has(`${input.shopId}:${input.userId}`))
      ) {
        return { ok: false, reason: 'INVALID_SHOP', message: 'Selected shop does not belong to this account.' };
      }
    }

    const txRef = input.transactionNumber?.trim();
    if (txRef) {
      const dupTx = Array.from(this.paymentSubmissions.values()).find(
        (s) =>
          s.paymentMethod === input.paymentMethod &&
          s.transactionNumber?.trim().toLowerCase() === txRef.toLowerCase() &&
          s.status !== 'rejected'
      );
      if (dupTx) {
        return {
          ok: false,
          reason: 'DUPLICATE_TRANSACTION',
          message: 'This transaction reference has already been submitted.',
        };
      }
    }

    const existingPending = Array.from(this.paymentSubmissions.values()).find(
      (s) =>
        s.userId === input.userId &&
        s.status === 'pending' &&
        (input.shopId ? s.shopId === input.shopId : true)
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
      transactionNumber: txRef || undefined,
      amountPaid: input.amountPaid,
      currency: input.currency ?? this.appSettings.currency,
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
    const user = this.users.get(userId);
    if (!user) return null;
    const shops = await this.listShopsForUser(userId);
    const targetShop = shopId ? shops.find((s) => s.id === shopId) : shops[0];
    const accountTrial = await this.getAccountTrial(userId);
    const rawLicense = targetShop ? (this.licenses.get(targetShop.id) ?? null) : null;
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
    const submissions = await this.listPaymentSubmissionsForUser(userId);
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
    const shop = this.shops.get(input.shopId);
    if (!shop) return { ok: false, reason: 'SHOP_NOT_FOUND' };
    if (shop.ownerId !== input.fromUserId) return { ok: false, reason: 'FORBIDDEN' };

    const normalizedPhone = input.targetPhone?.trim();
    const normalizedEmail = input.targetEmail?.trim().toLowerCase();
    const targetUser = Array.from(this.users.values()).find(
      (u) =>
        (normalizedPhone && u.phone === normalizedPhone) ||
        (normalizedEmail && u.email?.toLowerCase() === normalizedEmail)
    );
    if (!targetUser) return { ok: false, reason: 'TARGET_USER_NOT_FOUND' };
    if (targetUser.id === input.fromUserId) return { ok: false, reason: 'SAME_OWNER' };

    const now = new Date().toISOString();
    const updatedShop: ShopRecord = {
      ...shop,
      ownerId: targetUser.id,
      ownerName: targetUser.fullName || targetUser.phone || targetUser.email || shop.ownerName,
      updatedAt: now,
    };
    this.shops.set(shop.id, updatedShop);
    this.memberships.delete(`${shop.id}:${input.fromUserId}`);
    this.memberships.add(`${shop.id}:${targetUser.id}`);

    // Recompute previous owner's summary subscriptionStatus from their remaining shops
    const remainingShops = await this.listShopsForUser(input.fromUserId);
    const hasRemainingActive = remainingShops.some(
      (s) => this.licenses.get(s.id)?.status === 'active'
    );
    const prevOwner = this.users.get(input.fromUserId);
    if (prevOwner) {
      this.users.set(input.fromUserId, {
        ...prevOwner,
        subscriptionStatus: hasRemainingActive ? 'active' : 'trial',
        updatedAt: now,
      });
    }

    // If the transferred shop has a license, keep ownerId in sync and reflect active status on new owner
    const shopLicense = this.licenses.get(shop.id);
    if (shopLicense) {
      this.licenses.set(shop.id, { ...shopLicense, ownerId: targetUser.id, updatedAt: now });
      if (shopLicense.status === 'active') {
        this.users.set(targetUser.id, {
          ...targetUser,
          subscriptionStatus: 'active',
          updatedAt: now,
        });
      }
    }

    return { ok: true, shop: updatedShop };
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
  ): Promise<
    | {
        payment: PaymentSubmissionRecord;
        user: UserRecord;
        license: LicenseRecord | null;
      }
    | { error: 'ALREADY_PROCESSED' | 'PAYMENT_ALREADY_USED' | 'SHOP_REQUIRED'; message: string }
    | null
  > {
    const existing = this.paymentSubmissions.get(paymentId);
    if (!existing) return null;
    if (existing.status === 'approved' || existing.status === 'refunded') {
      return { error: 'ALREADY_PROCESSED', message: 'Payment has already been processed.' };
    }
    const alreadyUsedBy = Array.from(this.licenses.values()).find((l) => l.paymentId === paymentId);
    if (alreadyUsedBy) {
      return {
        error: 'PAYMENT_ALREADY_USED',
        message: 'This payment has already activated another shop.',
      };
    }

    const candidateShops = Array.from(this.shops.values()).filter(
      (shop) => shop.ownerId === existing.userId || this.memberships.has(`${shop.id}:${existing.userId}`)
    );
    const targetShop = existing.shopId
      ? candidateShops.find((s) => s.id === existing.shopId)
      : candidateShops.length === 1
        ? candidateShops[0]
        : undefined;
    if (!targetShop && candidateShops.length > 1) {
      return {
        error: 'SHOP_REQUIRED',
        message: 'Payment must specify which shop to activate because this account owns multiple shops.',
      };
    }

    const now = new Date().toISOString();
    const updated: PaymentSubmissionRecord = {
      ...existing,
      shopId: targetShop?.id ?? existing.shopId,
      status: 'approved',
      adminNote: adminNote?.trim() || existing.adminNote,
      reviewedByAdminId: adminId,
      reviewedAt: now,
      updatedAt: now,
    };
    this.paymentSubmissions.set(paymentId, updated);

    const qualifyingCountBefore = await this.getQualifyingPaidLicenseCount();
    const pricingAtApproval = resolvePremiumPricing(this.appSettings, qualifyingCountBefore);

    let license: LicenseRecord | null = null;
    if (targetShop) {
      const prevLicense = this.licenses.get(targetShop.id);
      license = {
        id: prevLicense?.id ?? crypto.randomUUID(),
        shopId: targetShop.id,
        ownerId: existing.userId,
        licenseType: 'LIFETIME',
        status: 'active',
        purchasedAt: now,
        activatedAt: now,
        expiresAt: null,
        trialEndsAt: prevLicense?.trialEndsAt,
        linkedAccountPhone: prevLicense?.linkedAccountPhone ?? this.users.get(existing.userId)?.phone,
        paymentId,
        feeAmount: existing.amountPaid,
        currency: existing.currency ?? this.appSettings.currency,
        deviceId: prevLicense?.deviceId ?? 'MANUAL-PAYMENT',
        createdAt: prevLicense?.createdAt ?? now,
        updatedAt: now,
      };
      this.licenses.set(targetShop.id, license);
    }

    const user = this.users.get(existing.userId)!;
    this.users.set(existing.userId, { ...user, subscriptionStatus: 'active', updatedAt: now });

    this.appendAuditLog({
      actorUserId: adminId,
      targetUserId: existing.userId,
      shopId: targetShop?.id,
      shopLicenseId: license?.id,
      paymentId,
      action: 'PAYMENT_VERIFIED',
      metadata: {
        amountPaid: existing.amountPaid,
        paymentMethod: existing.paymentMethod,
        pricingTier: pricingAtApproval.currentTier,
        qualifyingCountAtApproval: qualifyingCountBefore + (license ? 1 : 0),
      },
    });
    if (license) {
      this.appendAuditLog({
        actorUserId: adminId,
        targetUserId: existing.userId,
        shopId: targetShop?.id,
        shopLicenseId: license.id,
        paymentId,
        action: 'LICENSE_ACTIVATED',
        metadata: { via: 'manual_payment', licenseType: 'LIFETIME' },
      });
    }

    return { payment: this.enrichSubmission(updated), user: this.users.get(existing.userId)!, license };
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
    this.appendAuditLog({
      actorUserId: adminId,
      targetUserId: existing.userId,
      shopId: existing.shopId,
      paymentId,
      action: 'PAYMENT_REJECTED',
      metadata: { adminNote },
    });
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
      totalInstalls: this.appInstalls.size,
      recentPayments: allSubmissions.slice(0, 8),
    };
  }

  async recordAppInstall(input: {
    deviceId: string;
    platform?: string;
    appVersion?: string;
  }): Promise<void> {
    if (input.deviceId.trim()) {
      this.appInstalls.add(input.deviceId.trim());
    }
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

  async updateUserTwoFactor(
    userId: string,
    updates: {
      twoFactorEnabled: boolean;
      twoFactorSecret?: string | null;
      twoFactorRecoveryCodes?: string[] | null;
    }
  ): Promise<UserRecord | null> {
    const existing = this.users.get(userId);
    if (!existing) return null;
    const updated: UserRecord = {
      ...existing,
      twoFactorEnabled: updates.twoFactorEnabled,
      twoFactorSecret:
        updates.twoFactorSecret !== undefined ? updates.twoFactorSecret : existing.twoFactorSecret,
      twoFactorRecoveryCodes:
        updates.twoFactorRecoveryCodes !== undefined
          ? updates.twoFactorRecoveryCodes
          : existing.twoFactorRecoveryCodes,
      updatedAt: new Date().toISOString(),
    };
    this.users.set(userId, updated);
    return updated;
  }

  async getAppSettings(): Promise<AppSettingsRecord> {
    return { ...this.appSettings };
  }

  async getQualifyingPaidLicenseCount(): Promise<number> {
    let count = 0;
    for (const lic of this.licenses.values()) {
      if (
        lic.status === 'active' &&
        (lic.licenseType ?? 'LIFETIME') === 'LIFETIME' &&
        lic.expiresAt == null &&
        lic.paymentId
      ) {
        const payment = this.paymentSubmissions.get(lic.paymentId);
        if (payment && payment.status === 'approved') {
          count += 1;
        }
      }
    }
    return count;
  }

  async updateAppSettings(updates: Partial<AppSettingsRecord>): Promise<AppSettingsRecord> {
    const previousTrialDays = this.appSettings.trialDays;
    this.appSettings = {
      ...this.appSettings,
      ...updates,
    };
    if (
      updates.trialDays !== undefined &&
      Number.isFinite(updates.trialDays) &&
      updates.trialDays !== previousTrialDays
    ) {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const safeDays = Math.max(0, updates.trialDays);
      for (const [userId, trial] of this.accountTrials.entries()) {
        if (trial.status !== 'ACTIVE') continue;
        const startedMs = Date.parse(trial.startedAt);
        if (!Number.isFinite(startedMs)) continue;
        const nextEndsMs = startedMs + safeDays * 86400000;
        const nextEndsAt = new Date(nextEndsMs).toISOString();
        const nextTrialStatus: AccountTrialRecord['status'] =
          nextEndsMs <= nowMs ? 'EXPIRED' : 'ACTIVE';
        this.accountTrials.set(userId, {
          ...trial,
          trialEndsAt: nextEndsAt,
          status: nextTrialStatus,
          updatedAt: nowIso,
        });
        for (const shop of this.shops.values()) {
          if (shop.ownerId !== userId) continue;
          const lic = this.licenses.get(shop.id);
          if (!lic || lic.status !== 'trial') continue;
          this.licenses.set(shop.id, {
            ...lic,
            trialEndsAt: nextEndsAt,
            status: nextTrialStatus === 'EXPIRED' ? 'free_basic' : 'trial',
          });
        }
      }
    }
    return { ...this.appSettings };
  }

  async listBusinessCategories(includeInactive = false): Promise<BusinessCategoryRecord[]> {
    return Array.from(this.businessCategories.values())
      .filter((c) => includeInactive || c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => ({
        ...c,
        subcategories: c.subcategories
          .filter((s) => includeInactive || s.isActive)
          .sort((a, b) => a.sortOrder - b.sortOrder),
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
    const now = new Date().toISOString();
    const existing =
      (input.id ? this.businessCategories.get(input.id) : undefined) ??
      Array.from(this.businessCategories.values()).find((c) => c.key === input.key);
    const id = existing?.id ?? input.id ?? crypto.randomUUID();
    const record: BusinessCategoryRecord = {
      id,
      key: input.key,
      name: input.name,
      description: input.description ?? existing?.description,
      businessModel: input.businessModel ?? existing?.businessModel ?? 'product',
      defaultConfig: resolveFeatureConfig(input.key, {
        ...(existing?.defaultConfig ?? {}),
        ...(input.defaultConfig ?? {}),
      }),
      isActive: input.isActive ?? existing?.isActive ?? true,
      sortOrder: input.sortOrder ?? existing?.sortOrder ?? this.businessCategories.size + 1,
      subcategories: existing?.subcategories ?? [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.businessCategories.set(id, record);
    return record;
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
    const parent = this.businessCategories.get(input.businessCategoryId);
    if (!parent) return null;
    const now = new Date().toISOString();
    const existing =
      (input.id ? parent.subcategories.find((s) => s.id === input.id) : undefined) ??
      parent.subcategories.find((s) => s.key === input.key);
    const record: BusinessSubcategoryRecord = {
      id: existing?.id ?? input.id ?? crypto.randomUUID(),
      businessCategoryId: parent.id,
      key: input.key,
      name: input.name,
      defaultConfig: input.defaultConfig ?? existing?.defaultConfig,
      isActive: input.isActive ?? existing?.isActive ?? true,
      sortOrder: input.sortOrder ?? existing?.sortOrder ?? parent.subcategories.length + 1,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const nextSubs = existing
      ? parent.subcategories.map((s) => (s.id === record.id ? record : s))
      : [...parent.subcategories, record];
    this.businessCategories.set(parent.id, { ...parent, subcategories: nextSubs, updatedAt: now });
    return record;
  }

  async listAdminBusinesses(filter?: {
    categoryKey?: string;
    status?: 'active' | 'suspended';
    search?: string;
  }): Promise<{ businesses: AdminBusinessSummary[]; statsByCategory: CategoryRegistrationStat[] }> {
    const categories = Array.from(this.businessCategories.values());
    const allShops = Array.from(this.shops.values());

    const statsByCategory: CategoryRegistrationStat[] = categories
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((cat) => {
        const matching = allShops.filter((s) => {
          const resolvedKey = s.businessCategoryId
            ? this.businessCategories.get(s.businessCategoryId)?.key
            : resolveLegacyBusinessType(s.businessType).categoryKey;
          return resolvedKey === cat.key;
        });
        return {
          categoryId: cat.id,
          categoryKey: cat.key,
          categoryName: cat.name,
          totalBusinesses: matching.length,
          activeBusinesses: matching.filter((s) => (s.status ?? 'active') === 'active').length,
          suspendedBusinesses: matching.filter((s) => s.status === 'suspended').length,
        };
      });

    const businesses: AdminBusinessSummary[] = allShops
      .map((shop) => {
        const resolvedKey = shop.businessCategoryId
          ? this.businessCategories.get(shop.businessCategoryId)?.key
          : resolveLegacyBusinessType(shop.businessType).categoryKey;
        const cat = categories.find((c) => c.key === resolvedKey);
        const sub = cat?.subcategories.find((s) => s.id === shop.businessSubcategoryId);
        const license = this.licenses.get(shop.id);
        return {
          id: shop.id,
          name: shop.name,
          ownerId: shop.ownerId,
          ownerName: shop.ownerName,
          phone: shop.phone,
          address: shop.address,
          businessType: shop.businessType,
          businessCategoryId: cat?.id ?? shop.businessCategoryId,
          businessCategoryName: cat?.name,
          businessSubcategoryId: sub?.id ?? shop.businessSubcategoryId,
          businessSubcategoryName: sub?.name,
          businessModel: shop.businessModel ?? cat?.businessModel ?? 'product',
          status: shop.status ?? 'active',
          licenseStatus: license?.status ?? 'trial',
          createdAt: shop.createdAt,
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
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return { businesses, statsByCategory };
  }

  async updateBusinessStatus(shopId: string, status: 'active' | 'suspended'): Promise<ShopRecord | null> {
    const existing = this.shops.get(shopId);
    if (!existing) return null;
    const updated: ShopRecord = { ...existing, status, updatedAt: new Date().toISOString() };
    this.shops.set(shopId, updated);
    return updated;
  }

  async listProductVariants(shopId: string, productId?: string): Promise<ProductVariantRecord[]> {
    return Array.from(this.productVariants.values()).filter(
      (v) => v.shopId === shopId && (!productId || v.productId === productId)
    );
  }

  async upsertProductVariant(variant: ProductVariantRecord): Promise<ProductVariantRecord> {
    this.productVariants.set(variant.id, variant);
    return variant;
  }

  async listProductUnits(shopId: string, productId?: string): Promise<ProductUnitRecord[]> {
    return Array.from(this.productUnits.values()).filter(
      (u) => u.shopId === shopId && (!productId || u.productId === productId)
    );
  }

  async upsertProductUnit(unit: ProductUnitRecord): Promise<ProductUnitRecord> {
    this.productUnits.set(unit.id, unit);
    return unit;
  }

  async listProductSerials(
    shopId: string,
    productId?: string,
    status?: string
  ): Promise<ProductSerialRecord[]> {
    return Array.from(this.productSerials.values()).filter(
      (s) =>
        s.shopId === shopId &&
        (!productId || s.productId === productId) &&
        (!status || s.status === status)
    );
  }

  async upsertProductSerial(serial: ProductSerialRecord): Promise<ProductSerialRecord> {
    this.productSerials.set(serial.id, serial);
    return serial;
  }

  async listCustomerProductPrices(
    shopId: string,
    customerId?: string
  ): Promise<CustomerProductPriceRecord[]> {
    return Array.from(this.customerPrices.values()).filter(
      (p) => p.shopId === shopId && (!customerId || p.customerId === customerId)
    );
  }

  async upsertCustomerProductPrice(
    price: CustomerProductPriceRecord
  ): Promise<CustomerProductPriceRecord> {
    this.customerPrices.set(price.id, price);
    return price;
  }
}
