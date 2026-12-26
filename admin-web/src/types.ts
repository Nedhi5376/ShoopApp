export type ManualPaymentMethod = 'CBE' | 'Telebirr' | 'E-Birr' | 'Coopebirr';
export type VerificationMethod = 'transaction_info' | 'screenshot';
export type PaymentSubmissionStatus = 'pending' | 'approved' | 'rejected';
export type LicenseStatus = 'trial' | 'free_basic' | 'active';

export interface PaymentSubmission {
  id: string;
  userId: string;
  shopId?: string;
  fullName: string;
  paymentMethod: ManualPaymentMethod;
  verificationMethod: VerificationMethod;
  transactionNumber?: string;
  amountPaid: number;
  receiptImageUrl?: string;
  status: PaymentSubmissionStatus;
  adminNote?: string;
  reviewedByAdminId?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  userEmail?: string;
  userPhone?: string;
  shopName?: string;
}

export interface PaymentAccount {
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

export interface AdminStats {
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
  totalInstalls?: number;
  recentPayments: PaymentSubmission[];
  overview?: {
    totalShops: number;
    trialShops: number;
    freeBasicShops: number;
    activePremiumShops: number;
    totalCodesIssued: number;
    unusedCodes: number;
    redeemedCodes: number;
    totalLicenseRevenue: number;
    currency: string;
  };
}

export interface AdminUser {
  id: string;
  email?: string;
  phone?: string;
  fullName: string;
  role: string;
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
  payments: PaymentSubmission[];
}

export interface AppSettings {
  subscriptionFee: number;
  earlyAdopterPrice?: number;
  earlyAdopterLimit?: number;
  earlyAdopterEnabled?: boolean;
  standardPrice?: number;
  currency: string;
  trialDays: number;
  freeUseLimit: number;
  maxFreeProducts: number;
  maxFreeCustomers: number;
  supportPhone: string;
  supportEmail: string;
  announcementText: string;
}

export interface ActivationCodeRecord {
  id: string;
  codeHint: string;
  activationCode?: string;
  feeAmount: number;
  currency: string;
  status: 'unused' | 'redeemed' | 'revoked';
  redeemedShopId?: string;
  redeemedAt?: string;
  notes?: string;
  createdAt: string;
}

export interface BusinessSubcategoryRecord {
  id: string;
  businessCategoryId: string;
  key: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

export interface BusinessCategoryRecord {
  id: string;
  key: string;
  name: string;
  description?: string;
  businessModel: 'product' | 'service' | 'hybrid';
  defaultConfig: Record<string, boolean>;
  isActive: boolean;
  sortOrder: number;
  subcategories: BusinessSubcategoryRecord[];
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
  businessModel: 'product' | 'service' | 'hybrid';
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
