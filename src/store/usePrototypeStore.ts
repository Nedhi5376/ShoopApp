import { create } from 'zustand';

import {
  INITIAL_CATEGORIES,
  INITIAL_CUSTOMERS,
  INITIAL_EXPENSES,
  INITIAL_LICENSE,
  INITIAL_PAYMENTS,
  INITIAL_PRODUCTS,
  INITIAL_PURCHASES,
  INITIAL_SALES,
  INITIAL_SHOP,
  INITIAL_STOCK_MOVEMENTS,
  INITIAL_SUPPLIERS,
} from '@/data/mockData';
import { changeAppLanguage } from '@/i18n';
import { authService } from '@/services/authService';
import { businessPersistence } from '@/services/businessPersistence';
import { foundationPersistence } from '@/services/foundationPersistence';
import type {
  Category,
  Customer,
  Expense,
  LanguageCode,
  LicenseInfo,
  LicenseStatus,
  Payment,
  PaymentMethod,
  Product,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  ShopProfile,
  StockMovement,
  Supplier,
} from '@/types/domain';
import { roundMoney } from '@/utils/format';

interface PrototypeState {
  // Auth & onboarding prototype state
  hasCompletedOnboarding: boolean;
  hasPinConfigured: boolean;
  isAuthenticated: boolean;
  hasCompletedShopSetup: boolean;
  pinCode: string;
  language: LanguageCode;

  // Domain mock collections
  shop: ShopProfile;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  sales: Sale[];
  purchases: Purchase[];
  payments: Payment[];
  expenses: Expense[];
  customExpenseCategories: string[];
  stockMovements: StockMovement[];
  license: LicenseInfo;
  lastBackupAt: string | null;
  pendingSyncCount: number;

  // Actions
  hydrateFoundationState: (snapshot: {
    hasCompletedOnboarding: boolean;
    hasCompletedShopSetup: boolean;
    hasPinConfigured: boolean;
    isAuthenticated: boolean;
    language: LanguageCode;
    shop: ShopProfile;
    categories?: Category[];
    license: LicenseInfo;
    products?: Product[];
    customers?: Customer[];
    suppliers?: Supplier[];
    sales?: Sale[];
    purchases?: Purchase[];
    payments?: Payment[];
    expenses?: Expense[];
    stockMovements?: StockMovement[];
    pendingSyncCount?: number;
  }) => void;
  setLanguage: (lang: LanguageCode) => void;
  completeOnboarding: () => void;
  setPinAndUnlock: (pin: string) => void;
  unlockWithPin: (pin: string) => boolean;
  lockApp: () => void;
  completeShopSetup: (updates: Partial<ShopProfile>) => void;
  updateShop: (updates: Partial<ShopProfile>) => void;

  // Product actions
  upsertProduct: (
    data: Omit<Product, 'id' | 'shopId' | 'createdAt' | 'updatedAt' | 'isActive'>,
    existingId?: string
  ) => Product;
  toggleArchiveProduct: (id: string) => void;
  adjustStock: (productId: string, delta: number, note?: string) => void;

  // Customer & Supplier actions
  addCustomer: (data: Omit<Customer, 'id' | 'shopId' | 'createdAt'>) => Customer;
  updateCustomer: (id: string, updates: Partial<Customer>) => void;
  addSupplier: (data: Omit<Supplier, 'id' | 'shopId' | 'createdAt'>) => Supplier;
  updateSupplier: (id: string, updates: Partial<Supplier>) => void;

  // Transactions
  recordSale: (input: {
    customerId?: string;
    items: Array<{ product: Product; quantity: number }>;
    discount: number;
    paidAmount: number;
    paymentMethod: PaymentMethod;
  }) => Sale;
  recordPurchase: (input: {
    supplierId: string;
    items: Array<{ product: Product; quantity: number; unitCost: number }>;
    discount: number;
    paidAmount: number;
  }) => Purchase;
  recordPayment: (input: {
    counterpartyType: 'customer' | 'supplier';
    counterpartyId: string;
    amount: number;
    paymentMethod: Exclude<PaymentMethod, 'credit'>;
    notes?: string;
  }) => Payment;
  addExpense: (input: Omit<Expense, 'id' | 'shopId'>) => Expense;
  addCustomExpenseCategory: (name: string) => void;

  // Backup & License
  exportBackupJson: () => { json: string; recordCount: number };
  importBackupJson: (json: string) => { ok: boolean; error?: string };
  activateLicense: (code: string, phone?: string) => boolean;
  setLicensePreviewStatus: (status: LicenseStatus) => void;
  linkAccountPhone: (phone: string) => void;
}

const makeId = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

export const usePrototypeStore = create<PrototypeState>((set, get) => ({
  hasCompletedOnboarding: false,
  hasPinConfigured: true,
  isAuthenticated: false,
  hasCompletedShopSetup: true,
  pinCode: '1234',
  language: 'om',

  shop: INITIAL_SHOP,
  categories: INITIAL_CATEGORIES,
  products: INITIAL_PRODUCTS,
  customers: INITIAL_CUSTOMERS,
  suppliers: INITIAL_SUPPLIERS,
  sales: INITIAL_SALES,
  purchases: INITIAL_PURCHASES,
  payments: INITIAL_PAYMENTS,
  expenses: INITIAL_EXPENSES,
  customExpenseCategories: [],
  stockMovements: INITIAL_STOCK_MOVEMENTS,
  license: INITIAL_LICENSE,
  lastBackupAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  pendingSyncCount: 3,

  hydrateFoundationState: (snapshot) =>
    set((state) => ({
      hasCompletedOnboarding: snapshot.hasCompletedOnboarding,
      hasCompletedShopSetup: snapshot.hasCompletedShopSetup,
      hasPinConfigured: snapshot.hasPinConfigured,
      isAuthenticated: snapshot.isAuthenticated,
      language: snapshot.language,
      shop: snapshot.shop,
      categories: snapshot.categories ?? state.categories,
      license: snapshot.license,
      products: snapshot.products ?? state.products,
      customers: snapshot.customers ?? state.customers,
      suppliers: snapshot.suppliers ?? state.suppliers,
      sales: snapshot.sales ?? state.sales,
      purchases: snapshot.purchases ?? state.purchases,
      payments: snapshot.payments ?? state.payments,
      expenses: snapshot.expenses ?? state.expenses,
      stockMovements: snapshot.stockMovements ?? state.stockMovements,
      pendingSyncCount: snapshot.pendingSyncCount ?? state.pendingSyncCount,
    })),

  setLanguage: (lang) => {
    void changeAppLanguage(lang);
    void foundationPersistence.saveLanguage(lang).catch(() => undefined);
    set((state) => ({
      language: lang,
      shop: { ...state.shop, defaultLanguage: lang },
    }));
  },

  completeOnboarding: () => {
    void foundationPersistence.saveOnboardingCompleted(true).catch(() => undefined);
    set({ hasCompletedOnboarding: true });
  },

  setPinAndUnlock: (pin) => {
    const shopId = get().shop.id;
    void authService.setPin(pin, 'user-owner-1', shopId).catch(() => undefined);
    set({
      pinCode: pin,
      hasPinConfigured: true,
      isAuthenticated: true,
    });
  },

  unlockWithPin: (pin) => {
    if (pin === get().pinCode) {
      const shopId = get().shop.id;
      void authService.setSessionUnlocked('user-owner-1', shopId).catch(() => undefined);
      set({ isAuthenticated: true });
      return true;
    }
    return false;
  },

  lockApp: () => {
    void authService.lockSession().catch(() => undefined);
    set({ isAuthenticated: false });
  },

  completeShopSetup: (updates) =>
    set((state) => {
      const nextShop = { ...state.shop, ...updates };
      void foundationPersistence.saveShopProfile(nextShop, true).catch(() => undefined);
      return {
        hasCompletedShopSetup: true,
        shop: nextShop,
      };
    }),

  updateShop: (updates) =>
    set((state) => {
      const nextShop = { ...state.shop, ...updates };
      void foundationPersistence.saveShopProfile(nextShop, false).catch(() => undefined);
      return {
        shop: nextShop,
      };
    }),

  upsertProduct: (data, existingId) => {
    const now = new Date().toISOString();
    const state = get();
    if (existingId) {
      let updatedProduct!: Product;
      set({
        products: state.products.map((p) => {
          if (p.id !== existingId) return p;
          updatedProduct = { ...p, ...data, updatedAt: now };
          return updatedProduct;
        }),
        pendingSyncCount: state.pendingSyncCount + 1,
      });
      void businessPersistence.saveProduct(updatedProduct).catch(() => undefined);
      return updatedProduct;
    }

    const created: Product = {
      ...data,
      id: makeId('prod'),
      shopId: state.shop.id,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const openingMovement: StockMovement | undefined =
      created.currentStock > 0
        ? {
            id: makeId('sm'),
            shopId: state.shop.id,
            productId: created.id,
            movementType: 'opening',
            quantityDelta: created.currentStock,
            referenceType: 'opening',
            referenceId: created.id,
            note: 'Initial stock',
            createdAt: now,
          }
        : undefined;
    void businessPersistence.saveProduct(created, openingMovement).catch(() => undefined);
    set({
      products: [created, ...state.products],
      stockMovements: openingMovement
        ? [openingMovement, ...state.stockMovements]
        : state.stockMovements,
      pendingSyncCount: state.pendingSyncCount + 1,
    });
    return created;
  },

  toggleArchiveProduct: (id) =>
    set((state) => {
      const target = state.products.find((p) => p.id === id);
      if (target) {
        void businessPersistence.setProductArchived(id, !target.isActive).catch(() => undefined);
      }
      return {
        products: state.products.map((p) => (p.id === id ? { ...p, isActive: !p.isActive } : p)),
        pendingSyncCount: state.pendingSyncCount + 1,
      };
    }),

  adjustStock: (productId, delta, note) => {
    const now = new Date().toISOString();
    set((state) => {
      const existing = state.products.find((p) => p.id === productId);
      const nextStock = existing ? Math.max(0, roundMoney(existing.currentStock + delta)) : 0;
      const movement: StockMovement = {
        id: makeId('sm'),
        shopId: state.shop.id,
        productId,
        movementType: 'adjustment',
        quantityDelta: delta,
        referenceType: 'adjustment',
        referenceId: makeId('adj'),
        note: note || 'Manual stock adjustment',
        createdAt: now,
      };
      if (existing) {
        void businessPersistence.adjustStock(productId, movement, nextStock).catch(() => undefined);
      }
      return {
        products: state.products.map((p) =>
          p.id === productId ? { ...p, currentStock: nextStock, updatedAt: now } : p
        ),
        stockMovements: [movement, ...state.stockMovements],
        pendingSyncCount: state.pendingSyncCount + 1,
      };
    });
  },

  addCustomer: (data) => {
    const customer: Customer = {
      ...data,
      id: makeId('cust'),
      shopId: get().shop.id,
      createdAt: new Date().toISOString(),
    };
    void businessPersistence.saveCustomer(customer).catch(() => undefined);
    set((state) => ({
      customers: [customer, ...state.customers],
      pendingSyncCount: state.pendingSyncCount + 1,
    }));
    return customer;
  },

  updateCustomer: (id, updates) =>
    set((state) => {
      const nextCustomers = state.customers.map((c) => (c.id === id ? { ...c, ...updates } : c));
      const updated = nextCustomers.find((c) => c.id === id);
      if (updated) {
        void businessPersistence.saveCustomer(updated).catch(() => undefined);
      }
      return {
        customers: nextCustomers,
        pendingSyncCount: state.pendingSyncCount + 1,
      };
    }),

  addSupplier: (data) => {
    const supplier: Supplier = {
      ...data,
      id: makeId('sup'),
      shopId: get().shop.id,
      createdAt: new Date().toISOString(),
    };
    void businessPersistence.saveSupplier(supplier).catch(() => undefined);
    set((state) => ({
      suppliers: [supplier, ...state.suppliers],
      pendingSyncCount: state.pendingSyncCount + 1,
    }));
    return supplier;
  },

  updateSupplier: (id, updates) =>
    set((state) => {
      const nextSuppliers = state.suppliers.map((s) => (s.id === id ? { ...s, ...updates } : s));
      const updated = nextSuppliers.find((s) => s.id === id);
      if (updated) {
        void businessPersistence.saveSupplier(updated).catch(() => undefined);
      }
      return {
        suppliers: nextSuppliers,
        pendingSyncCount: state.pendingSyncCount + 1,
      };
    }),

  recordSale: ({ customerId, items, discount, paidAmount, paymentMethod }) => {
    const state = get();
    const now = new Date().toISOString();
    const saleId = makeId('sale');
    const saleItems: SaleItem[] = items.map(({ product, quantity }) => ({
      id: makeId('si'),
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      quantity,
      unitPrice: product.sellingPrice,
      unitCostSnapshot: product.buyingPrice,
      total: roundMoney(product.sellingPrice * quantity),
    }));
    const subtotal = roundMoney(saleItems.reduce((sum, i) => sum + i.total, 0));
    const safeDiscount = Math.min(subtotal, Math.max(0, roundMoney(discount)));
    const totalAmount = roundMoney(subtotal - safeDiscount);
    const safePaid = Math.min(totalAmount, Math.max(0, roundMoney(paidAmount)));

    const sale: Sale = {
      id: saleId,
      shopId: state.shop.id,
      customerId,
      invoiceNumber: `INV-${1001 + state.sales.length}`,
      items: saleItems,
      subtotal,
      discount: safeDiscount,
      totalAmount,
      paidAmount: safePaid,
      paymentMethod,
      createdAt: now,
    };

    const movements: StockMovement[] = saleItems.map((item) => ({
      id: makeId('sm'),
      shopId: state.shop.id,
      productId: item.productId,
      movementType: 'sale',
      quantityDelta: -item.quantity,
      referenceType: 'sale',
      referenceId: saleId,
      note: sale.invoiceNumber,
      createdAt: now,
    }));

    void businessPersistence.recordSale(sale, movements).catch(() => undefined);

    set({
      sales: [sale, ...state.sales],
      products: state.products.map((p) => {
        const sold = saleItems.find((i) => i.productId === p.id);
        return sold
          ? { ...p, currentStock: Math.max(0, roundMoney(p.currentStock - sold.quantity)), updatedAt: now }
          : p;
      }),
      stockMovements: [...movements, ...state.stockMovements],
      pendingSyncCount: state.pendingSyncCount + 1,
    });

    return sale;
  },

  recordPurchase: ({ supplierId, items, discount, paidAmount }) => {
    const state = get();
    const now = new Date().toISOString();
    const purchaseId = makeId('pur');
    const purchaseItems: PurchaseItem[] = items.map(({ product, quantity, unitCost }) => ({
      id: makeId('pi'),
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      quantity,
      unitCost,
      total: roundMoney(unitCost * quantity),
    }));
    const subtotal = roundMoney(purchaseItems.reduce((sum, i) => sum + i.total, 0));
    const safeDiscount = Math.min(subtotal, Math.max(0, roundMoney(discount)));
    const totalAmount = roundMoney(subtotal - safeDiscount);
    const safePaid = Math.min(totalAmount, Math.max(0, roundMoney(paidAmount)));

    const purchase: Purchase = {
      id: purchaseId,
      shopId: state.shop.id,
      supplierId,
      purchaseNumber: `PUR-${301 + state.purchases.length}`,
      items: purchaseItems,
      subtotal,
      discount: safeDiscount,
      totalAmount,
      paidAmount: safePaid,
      createdAt: now,
    };

    const movements: StockMovement[] = purchaseItems.map((item) => ({
      id: makeId('sm'),
      shopId: state.shop.id,
      productId: item.productId,
      movementType: 'purchase',
      quantityDelta: item.quantity,
      referenceType: 'purchase',
      referenceId: purchaseId,
      note: purchase.purchaseNumber,
      createdAt: now,
    }));

    void businessPersistence.recordPurchase(purchase, movements).catch(() => undefined);

    set({
      purchases: [purchase, ...state.purchases],
      products: state.products.map((p) => {
        const bought = purchaseItems.find((i) => i.productId === p.id);
        return bought
          ? {
              ...p,
              currentStock: roundMoney(p.currentStock + bought.quantity),
              buyingPrice: bought.unitCost,
              updatedAt: now,
            }
          : p;
      }),
      stockMovements: [...movements, ...state.stockMovements],
      pendingSyncCount: state.pendingSyncCount + 1,
    });

    return purchase;
  },

  recordPayment: ({ counterpartyType, counterpartyId, amount, paymentMethod, notes }) => {
    const payment: Payment = {
      id: makeId('pay'),
      shopId: get().shop.id,
      direction: counterpartyType === 'customer' ? 'inbound' : 'outbound',
      counterpartyType,
      counterpartyId,
      amount: roundMoney(amount),
      paymentMethod,
      paymentDate: new Date().toISOString(),
      notes,
    };
    void businessPersistence.recordPayment(payment).catch(() => undefined);
    set((state) => ({
      payments: [payment, ...state.payments],
      pendingSyncCount: state.pendingSyncCount + 1,
    }));
    return payment;
  },

  addExpense: (input) => {
    const expense: Expense = {
      ...input,
      id: makeId('exp'),
      shopId: get().shop.id,
    };
    void businessPersistence.addExpense(expense).catch(() => undefined);
    set((state) => ({
      expenses: [expense, ...state.expenses],
      pendingSyncCount: state.pendingSyncCount + 1,
    }));
    return expense;
  },

  addCustomExpenseCategory: (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((state) => ({
      customExpenseCategories: state.customExpenseCategories.includes(trimmed)
        ? state.customExpenseCategories
        : [...state.customExpenseCategories, trimmed],
    }));
  },

  exportBackupJson: () => {
    const s = get();
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      shop: s.shop,
      categories: s.categories,
      products: s.products,
      customers: s.customers,
      suppliers: s.suppliers,
      sales: s.sales,
      purchases: s.purchases,
      payments: s.payments,
      expenses: s.expenses,
      stockMovements: s.stockMovements,
    };
    const recordCount =
      s.products.length +
      s.customers.length +
      s.suppliers.length +
      s.sales.length +
      s.purchases.length +
      s.payments.length +
      s.expenses.length;
    set({ lastBackupAt: payload.exportedAt });
    return { json: JSON.stringify(payload, null, 2), recordCount };
  },

  importBackupJson: (raw) => {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (
        !parsed ||
        typeof parsed.schemaVersion !== 'number' ||
        !parsed.shop ||
        !Array.isArray(parsed.products) ||
        !Array.isArray(parsed.sales)
      ) {
        return { ok: false, error: 'INVALID_SCHEMA' };
      }
      const restoredSnapshot = {
        shop: parsed.shop as ShopProfile,
        categories: Array.isArray(parsed.categories) ? (parsed.categories as Category[]) : get().categories,
        products: parsed.products as Product[],
        customers: Array.isArray(parsed.customers) ? (parsed.customers as Customer[]) : [],
        suppliers: Array.isArray(parsed.suppliers) ? (parsed.suppliers as Supplier[]) : [],
        sales: parsed.sales as Sale[],
        purchases: Array.isArray(parsed.purchases) ? (parsed.purchases as Purchase[]) : [],
        payments: Array.isArray(parsed.payments) ? (parsed.payments as Payment[]) : [],
        expenses: Array.isArray(parsed.expenses) ? (parsed.expenses as Expense[]) : [],
        stockMovements: Array.isArray(parsed.stockMovements)
          ? (parsed.stockMovements as StockMovement[])
          : [],
      };
      void businessPersistence.restoreBackup(restoredSnapshot).catch(() => undefined);
      set({
        ...restoredSnapshot,
        lastBackupAt: new Date().toISOString(),
      });
      return { ok: true };
    } catch {
      return { ok: false, error: 'PARSE_ERROR' };
    }
  },

  activateLicense: (code, phone) => {
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length < 6) return false;
    set((state) => {
      const nextLicense: LicenseInfo = {
        ...state.license,
        status: 'active',
        activationCode: cleaned,
        activatedAt: new Date().toISOString(),
        linkedAccountPhone: phone?.trim() || state.license.linkedAccountPhone,
      };
      void foundationPersistence
        .saveLicense(state.shop.id, nextLicense, cleaned)
        .catch(() => undefined);
      return { license: nextLicense };
    });
    return true;
  },

  setLicensePreviewStatus: (status) =>
    set((state) => {
      const nextLicense: LicenseInfo = {
        ...state.license,
        status,
        trialEndsAt:
          status === 'trial'
            ? state.license.trialEndsAt ?? new Date(Date.now() + 21 * 86400000).toISOString()
            : state.license.trialEndsAt,
        activationCode:
          status === 'active'
            ? state.license.activationCode ?? 'DSB-HARAR-2026-001'
            : undefined,
        activatedAt:
          status === 'active'
            ? state.license.activatedAt ?? new Date().toISOString()
            : undefined,
      };
      void foundationPersistence.saveLicense(state.shop.id, nextLicense).catch(() => undefined);
      return { license: nextLicense };
    }),

  linkAccountPhone: (phone) =>
    set((state) => {
      const nextLicense: LicenseInfo = {
        ...state.license,
        linkedAccountPhone: phone.trim() || undefined,
      };
      void foundationPersistence.saveLicense(state.shop.id, nextLicense).catch(() => undefined);
      return { license: nextLicense };
    }),
}));
