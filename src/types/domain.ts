import type { BusinessFeatureConfig, BusinessModel } from '@/constants/businessCategories';

export type LanguageCode = 'om' | 'am' | 'en';

export type PaymentMethod = 'cash' | 'bank_transfer' | 'mobile_money' | 'credit';

export type StockMovementType = 'opening' | 'purchase' | 'sale' | 'adjustment' | 'return';

export type SyncStatus = 'offline_saved' | 'pending' | 'synced' | 'error';

export interface ShopProfile {
  id: string;
  name: string;
  ownerName: string;
  phone?: string;
  address?: string;
  businessType: string;
  businessCategoryId?: string;
  businessSubcategoryId?: string;
  businessSubcategoryKey?: string;
  businessModel?: BusinessModel;
  featureConfig?: BusinessFeatureConfig;
  status?: 'active' | 'suspended';
  currency: string;
  defaultLanguage: LanguageCode;
  createdAt: string;
}

export interface Category {
  id: string;
  shopId: string;
  name: string;
}

export interface Product {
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

export interface ProductVariant {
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

export interface ProductUnit {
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

export interface ProductSerial {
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

export interface CustomerProductPrice {
  id: string;
  shopId: string;
  customerId: string;
  productId: string;
  unitName: string;
  customPrice: number;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  shopId: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  shopId: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  createdAt: string;
}

export interface SaleItem {
  id: string;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  unitCostSnapshot: number;
  total: number;
  variantId?: string;
  variantLabel?: string;
  priceTier?: 'retail' | 'wholesale' | 'customer_specific';
  conversionFactor?: number;
  serialNumbers?: string[];
}

export interface Sale {
  id: string;
  shopId: string;
  customerId?: string;
  invoiceNumber: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  createdAt: string;
}

export interface PurchaseItem {
  id: string;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitCost: number;
  total: number;
  variantId?: string;
  variantLabel?: string;
  conversionFactor?: number;
  serialNumbers?: string[];
  expiryDate?: string;
}

export interface Purchase {
  id: string;
  shopId: string;
  supplierId: string;
  purchaseNumber: string;
  items: PurchaseItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  createdAt: string;
}

export interface Payment {
  id: string;
  shopId: string;
  direction: 'inbound' | 'outbound';
  counterpartyType: 'customer' | 'supplier';
  counterpartyId: string;
  saleId?: string;
  purchaseId?: string;
  amount: number;
  paymentMethod: Exclude<PaymentMethod, 'credit'>;
  paymentDate: string;
  notes?: string;
}

export interface Expense {
  id: string;
  shopId: string;
  category: string;
  title: string;
  amount: number;
  expenseDate: string;
  description?: string;
}

export interface StockMovement {
  id: string;
  shopId: string;
  productId: string;
  movementType: StockMovementType;
  quantityDelta: number;
  referenceType: 'sale' | 'purchase' | 'adjustment' | 'opening';
  referenceId: string;
  note?: string;
  createdAt: string;
}

export type LicenseStatus = 'trial' | 'free_basic' | 'active';

export interface LicenseInfo {
  status: LicenseStatus;
  activationCode?: string;
  activatedAt?: string;
  trialEndsAt?: string;
  linkedAccountPhone?: string;
  deviceId: string;
  feeAmount: number;
  currency: string;
}

export interface RemoteLicenseConfig {
  subscriptionFee: number;
  currency: string;
  trialDays: number;
  freeUseLimit: number;
  maxFreeProducts: number;
  maxFreeCustomers: number;
  supportPhone?: string;
  supportEmail?: string;
  announcementText?: string;
}
