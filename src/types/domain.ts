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
  unit: string;
  currentStock: number;
  minimumStock: number;
  barcode?: string;
  isActive: boolean;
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
