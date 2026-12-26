import type { UserRole } from '../utils/auth';
import type { BusinessFeatureConfig, BusinessModel } from '../constants/businessCategories';

export interface UserRecord {
  id: string;
  email?: string;
  phone?: string;
  fullName?: string;
  passwordHash: string;
  role: UserRole;
  isActive?: boolean;
  subscriptionStatus?: LicenseStatus;
  twoFactorEnabled?: boolean;
  twoFactorSecret?: string | null;
  twoFactorRecoveryCodes?: string[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessSubcategoryRecord {
  id: string;
  businessCategoryId: string;
  key: string;
  name: string;
  defaultConfig?: Partial<BusinessFeatureConfig>;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessCategoryRecord {
  id: string;
  key: string;
  name: string;
  description?: string;
  businessModel: BusinessModel;
  defaultConfig: BusinessFeatureConfig;
  isActive: boolean;
  sortOrder: number;
  subcategories: BusinessSubcategoryRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface ShopRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  phone?: string;
  address?: string;
  businessType: string;
  businessCategoryId?: string;
  businessSubcategoryId?: string;
  businessModel?: BusinessModel;
  featureConfig?: BusinessFeatureConfig;
  status?: 'active' | 'suspended';
  currency: string;
  defaultLanguage: 'om' | 'am' | 'en';
  createdAt: string;
  updatedAt: string;
}

export interface ProductRecord {
  id: string;
  shopId: string;
  categoryId: string;
  name: string;
  description?: string;
  buyingPrice: number;
  sellingPrice: number;
  wholesalePrice?: number;
  minWholesaleQty?: number;
  unit: string;
  currentStock: number;
  minimumStock: number;
  barcode?: string;
  expiryDate?: string;
  warrantyMonths?: number;
  hasVariants?: boolean;
  trackSerials?: boolean;
  lengthUnit?: string;
  weightUnit?: string;
  imageUris?: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariantRecord {
  id: string;
  shopId: string;
  productId: string;
  sku?: string;
  size?: string;
  color?: string;
  variantName: string;
  buyingPrice: number;
  sellingPrice: number;
  wholesalePrice?: number;
  currentStock: number;
  minimumStock: number;
  barcode?: string;
  imageUri?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductUnitRecord {
  id: string;
  shopId: string;
  productId: string;
  unitName: string;
  conversionFactor: number;
  isBaseUnit: boolean;
  retailPrice: number;
  wholesalePrice?: number;
  barcode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductSerialRecord {
  id: string;
  shopId: string;
  productId: string;
  variantId?: string;
  serialNumber: string;
  imei?: string;
  status: 'in_stock' | 'sold' | 'returned' | 'warranty_claim';
  purchaseId?: string;
  saleId?: string;
  warrantyEndsAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerProductPriceRecord {
  id: string;
  shopId: string;
  customerId: string;
  productId: string;
  unitName: string;
  customPrice: number;
  createdAt: string;
  updatedAt: string;
}

export interface PartyRecord {
  id: string;
  shopId: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaleRecord {
  id: string;
  shopId: string;
  customerId?: string;
  invoiceNumber: string;
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: string;
  items: Array<Record<string, unknown>>;
  createdAt: string;
}

export interface PurchaseRecord {
  id: string;
  shopId: string;
  supplierId: string;
  purchaseNumber: string;
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  items: Array<Record<string, unknown>>;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  shopId: string;
  direction: 'inbound' | 'outbound';
  counterpartyType: 'customer' | 'supplier';
  counterpartyId: string;
  saleId?: string;
  purchaseId?: string;
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  notes?: string;
}

export interface ExpenseRecord {
  id: string;
  shopId: string;
  category: string;
  title: string;
  amount: number;
  expenseDate: string;
  description?: string;
}

export type LicenseStatus = 'trial' | 'free_basic' | 'active' | 'revoked' | 'refunded';
export type LicenseType = 'LIFETIME';
export type AccountTrialStatus = 'ACTIVE' | 'EXPIRED';
export type DeviceStatus = 'ACTIVE' | 'REVOKED';
export type LicenseActivationStatus = 'ACTIVE' | 'DEACTIVATED' | 'REVOKED';
export type LicenseAuditAction =
  | 'TRIAL_STARTED'
  | 'TRIAL_ABUSE_FLAGGED'
  | 'LICENSE_CREATED'
  | 'PAYMENT_VERIFIED'
  | 'PAYMENT_REJECTED'
  | 'PAYMENT_REFUNDED'
  | 'LICENSE_ACTIVATED'
  | 'LICENSE_RESTORED'
  | 'DEVICE_TRANSFERRED'
  | 'LICENSE_REVOKED'
  | 'LICENSE_REFUNDED'
  | 'ADMIN_UPDATED';

export interface AccountTrialRecord {
  id: string;
  userId: string;
  startedAt: string;
  trialEndsAt: string;
  status: AccountTrialStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceRecord {
  id: string;
  userId: string;
  deviceFingerprint: string;
  lastSeenAt: string;
  status: DeviceStatus;
  registeredAt: string;
}

export interface LicenseActivationRecord {
  id: string;
  shopLicenseId: string;
  deviceId: string;
  activatedAt: string;
  deactivatedAt?: string;
  status: LicenseActivationStatus;
}

export interface LicenseAuditLogRecord {
  id: string;
  actorUserId?: string;
  targetUserId?: string;
  shopId?: string;
  shopLicenseId?: string;
  paymentId?: string;
  deviceId?: string;
  action: LicenseAuditAction;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface LicenseRecord {
  id: string;
  shopId: string;
  ownerId?: string;
  licenseType?: LicenseType;
  status: LicenseStatus;
  purchasedAt?: string;
  activatedAt?: string;
  trialEndsAt?: string;
  linkedAccountPhone?: string;
  paymentId?: string;
  feeAmount: number;
  currency: string;
  deviceId: string;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ActivationCodeRecord {
  id: string;
  codeHash: string;
  codeHint: string;
  feeAmount: number;
  currency: string;
  status: 'unused' | 'redeemed' | 'revoked';
  redeemedShopId?: string;
  redeemedAt?: string;
  issuedByAdminId?: string;
  notes?: string;
  createdAt: string;
}

export interface SyncMutationInput {
  entityType: string;
  entityId: string;
  operationType: 'create' | 'update' | 'archive';
  payload: Record<string, unknown>;
  idempotencyKey: string;
  createdAt?: string;
}

export interface SyncEventRecord {
  cursor: number;
  shopId: string;
  entityType: string;
  entityId: string;
  operationType: 'create' | 'update' | 'archive';
  payload: Record<string, unknown>;
  idempotencyKey: string;
  createdAt: string;
}

export type ManualPaymentMethod = 'CBE' | 'Telebirr' | 'E-Birr' | 'Coopebirr';
export type VerificationMethod = 'transaction_info' | 'screenshot';
export type PaymentSubmissionStatus = 'pending' | 'approved' | 'rejected' | 'refunded';

export interface PaymentSubmissionRecord {
  id: string;
  userId: string;
  shopId?: string;
  fullName: string;
  paymentMethod: ManualPaymentMethod;
  verificationMethod: VerificationMethod;
  transactionNumber?: string;
  amountPaid: number;
  currency?: string;
  receiptImageUrl?: string;
  status: PaymentSubmissionStatus;
  adminNote?: string;
  reviewedByAdminId?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  // Optional enriched fields for admin views
  userEmail?: string;
  userPhone?: string;
  shopName?: string;
}

export interface PaymentAccountRecord {
  id: string;
  providerKey: ManualPaymentMethod;
  displayName: string;
  accountType: 'Bank Transfer' | 'Mobile Money';
  accountNumber: string;
  accountName: string;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface AppSettingsRecord {
  subscriptionFee: number;
  earlyAdopterPrice: number;
  earlyAdopterLimit: number;
  earlyAdopterEnabled: boolean;
  standardPrice: number;
  currency: string;
  trialDays: number;
  freeUseLimit: number;
  maxFreeProducts: number;
  maxFreeCustomers: number;
  supportPhone: string;
  supportEmail: string;
  announcementText: string;
}

export interface AdminOverviewStats {
  totalShops: number;
  trialShops: number;
  freeBasicShops: number;
  activePremiumShops: number;
  totalCodesIssued: number;
  unusedCodes: number;
  redeemedCodes: number;
  totalLicenseRevenue: number;
  currency: string;
}

export interface AdminDashboardStats {
  totalUsers: number;
  activeUsers: number;
  activeSubscriptions: number;
  activePaidUsers: number;
  pendingVerifications: number;
  approvedPaymentsCount: number;
  rejectedPaymentsCount: number;
  totalRevenue: number;
  currency: string;
  totalShops: number;
  totalInstalls: number;
  recentPayments: PaymentSubmissionRecord[];
}

export interface AdminBusinessSummary {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  phone?: string;
  address?: string;
  businessType: string;
  businessCategoryId?: string;
  businessCategoryName?: string;
  businessSubcategoryId?: string;
  businessSubcategoryName?: string;
  businessModel: BusinessModel;
  status: 'active' | 'suspended';
  licenseStatus: LicenseStatus;
  createdAt: string;
}

export interface CategoryRegistrationStat {
  categoryId: string;
  categoryKey: string;
  categoryName: string;
  totalBusinesses: number;
  activeBusinesses: number;
  suspendedBusinesses: number;
}

export interface AdminUserSummary {
  id: string;
  email?: string;
  phone?: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  subscriptionStatus: LicenseStatus;
  createdAt: string;
  updatedAt: string;
  shops: Array<{
    id: string;
    name: string;
    licenseStatus: LicenseStatus;
  }>;
  totalPaid: number;
  paymentCount: number;
  lastPaymentStatus?: PaymentSubmissionStatus;
  payments: PaymentSubmissionRecord[];
}

export interface BackendStore {
  // Auth & Refresh token revocation
  createUser(input: Omit<UserRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<UserRecord>;
  findUserByIdentifier(identifier: { email?: string; phone?: string }): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  storeRefreshToken(tokenHash: string, userId: string): Promise<void>;
  hasRefreshToken(tokenHash: string): Promise<boolean>;
  revokeRefreshToken(tokenHash: string): Promise<void>;

  // Shops & Tenant Membership
  createShop(input: Omit<ShopRecord, 'id' | 'createdAt' | 'updatedAt'>, deviceId?: string): Promise<ShopRecord>;
  listShopsForUser(userId: string): Promise<ShopRecord[]>;
  getShopById(shopId: string): Promise<ShopRecord | null>;
  updateShop(shopId: string, updates: Partial<ShopRecord>): Promise<ShopRecord | null>;
  isShopMember(shopId: string, userId: string): Promise<boolean>;

  // Business Entities (Tenant-isolated by shopId)
  listProducts(shopId: string): Promise<ProductRecord[]>;
  upsertProduct(product: ProductRecord): Promise<ProductRecord>;
  archiveProduct(shopId: string, productId: string): Promise<ProductRecord | null>;

  listCustomers(shopId: string): Promise<PartyRecord[]>;
  upsertCustomer(customer: PartyRecord): Promise<PartyRecord>;

  listSuppliers(shopId: string): Promise<PartyRecord[]>;
  upsertSupplier(supplier: PartyRecord): Promise<PartyRecord>;

  listSales(shopId: string): Promise<SaleRecord[]>;
  createSale(sale: SaleRecord): Promise<SaleRecord>;

  listPurchases(shopId: string): Promise<PurchaseRecord[]>;
  createPurchase(purchase: PurchaseRecord): Promise<PurchaseRecord>;

  listPayments(shopId: string): Promise<PaymentRecord[]>;
  createPayment(payment: PaymentRecord): Promise<PaymentRecord>;

  listExpenses(shopId: string): Promise<ExpenseRecord[]>;
  createExpense(expense: ExpenseRecord): Promise<ExpenseRecord>;

  // Sync (Idempotent push + cursor pull)
  pushSyncBatch(
    shopId: string,
    deviceId: string,
    mutations: SyncMutationInput[]
  ): Promise<{ accepted: number; duplicates: number; cursor: number }>;
  pullSyncEvents(
    shopId: string,
    sinceCursor: number
  ): Promise<{ events: SyncEventRecord[]; cursor: number }>;
  getSyncStatus(shopId: string): Promise<{ lastSyncAt: string | null; cursor: number; eventCount: number }>;

  // Licensing (Shop Owner redemption + App Owner admin control)
  getShopLicense(shopId: string): Promise<LicenseRecord | null>;
  redeemActivationCode(input: {
    shopId: string;
    codeHash: string;
    deviceId: string;
    linkedAccountPhone?: string;
  }): Promise<{ ok: true; license: LicenseRecord } | { ok: false; reason: 'INVALID_CODE' | 'ALREADY_USED' | 'SHOP_NOT_FOUND' }>;

  createActivationCodes(input: {
    codes: Array<{ codeHash: string; codeHint: string }>;
    feeAmount: number;
    currency: string;
    issuedByAdminId?: string;
    notes?: string;
  }): Promise<ActivationCodeRecord[]>;
  listActivationCodes(status?: ActivationCodeRecord['status']): Promise<ActivationCodeRecord[]>;
  adminUpdateShopLicense(
    shopId: string,
    updates: { status: LicenseStatus; trialDays?: number; notes?: string }
  ): Promise<LicenseRecord | null>;
  getAdminOverview(): Promise<AdminOverviewStats>;

  // Manual Payments & Subscriptions
  listPaymentAccounts(): Promise<PaymentAccountRecord[]>;
  updatePaymentAccount(
    providerKey: ManualPaymentMethod,
    updates: Partial<Pick<PaymentAccountRecord, 'displayName' | 'accountType' | 'accountNumber' | 'accountName' | 'isActive'>>
  ): Promise<PaymentAccountRecord | null>;

  createPaymentSubmission(input: {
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
  >;
  listPaymentSubmissionsForUser(userId: string): Promise<PaymentSubmissionRecord[]>;
  getUserPaymentStatus(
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
  } | null>;

  // Account trial, devices, lifecycle & audit logs
  ensureAccountTrial(userId: string, deviceFingerprint?: string): Promise<AccountTrialRecord>;
  getAccountTrial(userId: string): Promise<AccountTrialRecord | null>;
  listDevicesForUser(userId: string): Promise<DeviceRecord[]>;
  revokeShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<LicenseRecord | null>;
  refundShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<{ license: LicenseRecord; payment?: PaymentSubmissionRecord | null } | null>;
  restoreShopLicense(
    shopId: string,
    adminId: string,
    notes?: string
  ): Promise<LicenseRecord | null>;
  transferLicenseDevice(input: {
    shopId: string;
    newDeviceFingerprint: string;
    adminId: string;
    notes?: string;
  }): Promise<{ license: LicenseRecord; activation: LicenseActivationRecord } | null>;
  listLicenseAuditLogs(filter?: {
    shopId?: string;
    userId?: string;
    action?: LicenseAuditAction;
    limit?: number;
  }): Promise<LicenseAuditLogRecord[]>;
  transferShopOwnership(input: {
    shopId: string;
    fromUserId: string;
    targetPhone?: string;
    targetEmail?: string;
  }): Promise<
    | { ok: true; shop: ShopRecord }
    | { ok: false; reason: 'SHOP_NOT_FOUND' | 'FORBIDDEN' | 'TARGET_USER_NOT_FOUND' | 'SAME_OWNER' }
  >;

  listAdminPayments(filter?: {
    status?: PaymentSubmissionStatus;
    paymentMethod?: ManualPaymentMethod;
    search?: string;
  }): Promise<PaymentSubmissionRecord[]>;
  approvePaymentSubmission(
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
  >;
  rejectPaymentSubmission(
    paymentId: string,
    adminId: string,
    adminNote?: string
  ): Promise<PaymentSubmissionRecord | null>;

  getAdminDashboardStats(): Promise<AdminDashboardStats>;
  listAdminUsers(filter?: {
    search?: string;
    status?: 'all' | 'active' | 'inactive' | 'paid' | 'trial' | 'free_basic';
  }): Promise<AdminUserSummary[]>;
  adminUpdateUser(
    userId: string,
    updates: { isActive?: boolean; subscriptionStatus?: LicenseStatus }
  ): Promise<AdminUserSummary | null>;
  updateUserTwoFactor(
    userId: string,
    updates: {
      twoFactorEnabled: boolean;
      twoFactorSecret?: string | null;
      twoFactorRecoveryCodes?: string[] | null;
    }
  ): Promise<UserRecord | null>;

  getAppSettings(): Promise<AppSettingsRecord>;
  updateAppSettings(updates: Partial<AppSettingsRecord>): Promise<AppSettingsRecord>;
  getQualifyingPaidLicenseCount(): Promise<number>;
  recordAppInstall(input: { deviceId: string; platform?: string; appVersion?: string }): Promise<void>;

  // Business Categories & Subcategories (Platform-extensible)
  listBusinessCategories(includeInactive?: boolean): Promise<BusinessCategoryRecord[]>;
  upsertBusinessCategory(input: {
    id?: string;
    key: string;
    name: string;
    description?: string;
    businessModel?: BusinessModel;
    defaultConfig?: Partial<BusinessFeatureConfig>;
    isActive?: boolean;
    sortOrder?: number;
  }): Promise<BusinessCategoryRecord>;
  upsertBusinessSubcategory(input: {
    id?: string;
    businessCategoryId: string;
    key: string;
    name: string;
    defaultConfig?: Partial<BusinessFeatureConfig>;
    isActive?: boolean;
    sortOrder?: number;
  }): Promise<BusinessSubcategoryRecord | null>;
  listAdminBusinesses(filter?: {
    categoryKey?: string;
    status?: 'active' | 'suspended';
    search?: string;
  }): Promise<{ businesses: AdminBusinessSummary[]; statsByCategory: CategoryRegistrationStat[] }>;
  updateBusinessStatus(shopId: string, status: 'active' | 'suspended'): Promise<ShopRecord | null>;

  // Category-specific Tenant Product Extensions
  listProductVariants(shopId: string, productId?: string): Promise<ProductVariantRecord[]>;
  upsertProductVariant(variant: ProductVariantRecord): Promise<ProductVariantRecord>;
  listProductUnits(shopId: string, productId?: string): Promise<ProductUnitRecord[]>;
  upsertProductUnit(unit: ProductUnitRecord): Promise<ProductUnitRecord>;
  listProductSerials(shopId: string, productId?: string, status?: string): Promise<ProductSerialRecord[]>;
  upsertProductSerial(serial: ProductSerialRecord): Promise<ProductSerialRecord>;
  listCustomerProductPrices(shopId: string, customerId?: string): Promise<CustomerProductPriceRecord[]>;
  upsertCustomerProductPrice(price: CustomerProductPriceRecord): Promise<CustomerProductPriceRecord>;
}
