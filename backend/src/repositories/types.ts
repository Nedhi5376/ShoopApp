import type { UserRole } from '../utils/auth';

export interface UserRecord {
  id: string;
  email?: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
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
  unit: string;
  currentStock: number;
  minimumStock: number;
  barcode?: string;
  isActive: boolean;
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

export type LicenseStatus = 'trial' | 'free_basic' | 'active';

export interface LicenseRecord {
  id: string;
  shopId: string;
  status: LicenseStatus;
  activatedAt?: string;
  trialEndsAt?: string;
  linkedAccountPhone?: string;
  feeAmount: number;
  currency: string;
  deviceId: string;
  createdAt: string;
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
}
