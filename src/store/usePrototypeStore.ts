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
import { createBackupSnapshot, validateBackupJson } from '@/services/backupService';
import { businessPersistence } from '@/services/businessPersistence';
import { foundationPersistence } from '@/services/foundationPersistence';
import { resolveCategoryDef, resolveFeatureConfig } from '@/constants/businessCategories';
import { APP_CONFIG } from '@/constants/config';
import type { ThemeMode } from '@/constants/theme';
import {
  DAY_MS,
  getEffectiveLicenseStatus,
  getEffectiveNowMs,
  pickEarliestTrialEndsAt,
  resolveSharedTrialEndsAt,
} from '@/services/licensePolicy';
import type {
  Category,
  Customer,
  CustomerProductPrice,
  Expense,
  LanguageCode,
  LicenseInfo,
  LicenseStatus,
  Payment,
  PaymentMethod,
  Product,
  ProductSerial,
  ProductUnit,
  ProductVariant,
  Purchase,
  PurchaseItem,
  RemoteLicenseConfig,
  Sale,
  SaleItem,
  ShopProfile,
  StockMovement,
  Supplier,
} from '@/types/domain';
import { averageCost, roundMoney } from '@/utils/format';

interface PrototypeState {
  // Auth & onboarding prototype state
  hasCompletedOnboarding: boolean;
  hasPinConfigured: boolean;
  isAuthenticated: boolean;
  hasCompletedShopSetup: boolean;
  pinCode: string;
  language: LanguageCode;
  themeMode: ThemeMode;

  // Domain mock collections
  shop: ShopProfile;
  shops: ShopProfile[];
  categories: Category[];
  products: Product[];
  productVariants: ProductVariant[];
  productUnits: ProductUnit[];
  productSerials: ProductSerial[];
  customerPrices: CustomerProductPrice[];
  customers: Customer[];
  suppliers: Supplier[];
  sales: Sale[];
  purchases: Purchase[];
  payments: Payment[];
  expenses: Expense[];
  customExpenseCategories: string[];
  stockMovements: StockMovement[];
  license: LicenseInfo;
  licensesByShop: Record<string, LicenseInfo>;
  remoteLicenseConfig: RemoteLicenseConfig;
  sharedTrialEndsAt?: string;
  lastSeenTimestamp: number;
  freeUsesUsed: number;
  freeUsesByShop: Record<string, number>;
  lastBackupAt: string | null;
  lastSyncAt: string | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  pendingSyncCount: number;

  // Actions
  hydrateFoundationState: (snapshot: {
    hasCompletedOnboarding: boolean;
    hasCompletedShopSetup: boolean;
    hasPinConfigured: boolean;
    isAuthenticated: boolean;
    language: LanguageCode;
    themeMode?: ThemeMode;
    shop: ShopProfile;
    shops?: ShopProfile[];
    categories?: Category[];
    license: LicenseInfo;
    licensesByShop?: Record<string, LicenseInfo>;
    remoteLicenseConfig?: RemoteLicenseConfig;
    sharedTrialEndsAt?: string;
    lastSeenTimestamp?: number;
    freeUsesUsed?: number;
    freeUsesByShop?: Record<string, number>;
    products?: Product[];
    productVariants?: ProductVariant[];
    productUnits?: ProductUnit[];
    productSerials?: ProductSerial[];
    customerPrices?: CustomerProductPrice[];
    customers?: Customer[];
    suppliers?: Supplier[];
    sales?: Sale[];
    purchases?: Purchase[];
    payments?: Payment[];
    expenses?: Expense[];
    stockMovements?: StockMovement[];
    pendingSyncCount?: number;
    lastBackupAt?: string;
    lastSyncAt?: string;
  }) => void;
  saveError?: boolean;
  setSyncStatus: (status: 'idle' | 'syncing' | 'synced' | 'error') => void;
  applySyncSnapshot: (snapshot: {
    products: Product[];
    customers: Customer[];
    suppliers: Supplier[];
    pendingSyncCount: number;
    lastSyncAt: string;
    syncStatus: 'synced' | 'error' | 'idle';
  }) => void;
  setLanguage: (lang: LanguageCode) => void;
  completeOnboarding: () => void;
  setPinAndUnlock: (pin: string) => void;
  unlockWithPin: (pin: string) => boolean;
  lockApp: () => void;
  completeShopSetup: (updates: Partial<ShopProfile>) => void;
  updateShop: (updates: Partial<ShopProfile>) => void;
  createBusiness: (
    input: Partial<ShopProfile> & { name: string; ownerName: string; businessType: string }
  ) => ShopProfile;
  switchShop: (shopId: string) => void;

  // Product actions
  addCategory: (name: string) => Category;
  deleteCategory: (id: string) => { ok: boolean; reason?: 'last_category' | 'in_use' };
  upsertProduct: (
    data: Omit<Product, 'id' | 'shopId' | 'createdAt' | 'updatedAt' | 'isActive'>,
    existingId?: string
  ) => Product;
  toggleArchiveProduct: (id: string) => void;
  adjustStock: (productId: string, delta: number, note?: string) => void;
  upsertProductVariant: (
    data: Omit<ProductVariant, 'id' | 'shopId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => ProductVariant;
  deleteProductVariant: (id: string) => void;
  upsertProductUnit: (
    data: Omit<ProductUnit, 'id' | 'shopId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => ProductUnit;
  deleteProductUnit: (id: string) => void;
  upsertProductSerial: (
    data: Omit<ProductSerial, 'id' | 'shopId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => ProductSerial;
  deleteProductSerial: (id: string) => void;
  upsertCustomerPrice: (
    data: Omit<CustomerProductPrice, 'id' | 'shopId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => CustomerProductPrice;
  deleteCustomerPrice: (id: string) => void;

  // Customer & Supplier actions
  addCustomer: (data: Omit<Customer, 'id' | 'shopId' | 'createdAt'>) => Customer;
  updateCustomer: (id: string, updates: Partial<Customer>) => void;
  addSupplier: (data: Omit<Supplier, 'id' | 'shopId' | 'createdAt'>) => Supplier;
  updateSupplier: (id: string, updates: Partial<Supplier>) => void;

  // Transactions
  recordSale: (input: {
    customerId?: string;
    items: Array<{
      product: Product;
      quantity: number;
      unit?: string;
      unitPrice?: number;
      priceTier?: 'retail' | 'wholesale' | 'customer_specific';
      conversionFactor?: number;
      variantId?: string;
      variantLabel?: string;
      serialNumbers?: string[];
    }>;
    discount: number;
    paidAmount: number;
    paymentMethod: PaymentMethod;
  }) => Sale;
  recordCustomerDebt: (input: { customerId: string; amount: number }) => Sale;
  recordSupplierDebt: (input: { supplierId: string; amount: number }) => Purchase;
  recordPurchase: (input: {
    supplierId: string;
    items: Array<{
      product: Product;
      quantity: number;
      unitCost: number;
      unit?: string;
      conversionFactor?: number;
      variantId?: string;
      variantLabel?: string;
      serialNumbers?: string[];
      expiryDate?: string;
    }>;
    discount: number;
    paidAmount: number;
  }) => Purchase;
  recordPayment: (input: {
    counterpartyType: 'customer' | 'supplier';
    counterpartyId: string;
    amount: number;
    paymentMethod: Exclude<PaymentMethod, 'credit'>;
    saleId?: string;
    purchaseId?: string;
    notes?: string;
  }) => Payment;
  addExpense: (input: Omit<Expense, 'id' | 'shopId'>) => Expense;
  addCustomExpenseCategory: (name: string) => void;

  // Backup & License
  exportBackupJson: () => { json: string; recordCount: number };
  importBackupJson: (json: string) => { ok: boolean; error?: string };
  importBackupJsonAsync: (json: string) => Promise<{ ok: boolean; error?: string }>;
  setLastBackupAt: (isoDate: string | null) => void;
  activateLicense: (code: string, phone?: string) => boolean;
  setLicensePreviewStatus: (status: LicenseStatus) => void;
  syncRemoteLicenseStatus: (
    status: LicenseStatus,
    feeAmount?: number,
    currency?: string,
    trialEndsAt?: string,
    serverTimeMs?: number
  ) => void;
  updateRemoteLicenseConfig: (cfg: Partial<RemoteLicenseConfig>, serverTimeMs?: number) => void;
  recordClockTimestamp: (serverTimeMs?: number) => void;
  linkAccountPhone: (phone: string) => void;
  setThemeMode: (mode: ThemeMode) => void;
}

/** Shows a visible warning when a local save fails. */
function reportSaveError(error: unknown): void {
  console.error('Local save failed', error);
  usePrototypeStore.setState({ saveError: true });
}

const makeId = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

const buildDefaultCategoriesForBusiness = (shopId: string, businessType: string): Category[] => {
  const def = resolveCategoryDef(businessType);
  return def.defaultProductCategories.map((name, idx) => ({
    id: shopId === 'shop-001' ? `cat-${idx + 1}` : `cat-${shopId}-${idx + 1}`,
    shopId,
    name,
  }));
};

export const usePrototypeStore = create<PrototypeState>((set, get) => ({
  hasCompletedOnboarding: false,
  hasPinConfigured: true,
  isAuthenticated: false,
  hasCompletedShopSetup: true,
  pinCode: '1234',
  language: 'om',
  themeMode: 'system',

  shop: { ...INITIAL_SHOP, featureConfig: resolveFeatureConfig(INITIAL_SHOP.businessType) },
  shops: [{ ...INITIAL_SHOP, featureConfig: resolveFeatureConfig(INITIAL_SHOP.businessType) }],
  categories: INITIAL_CATEGORIES,
  products: INITIAL_PRODUCTS,
  productVariants: [],
  productUnits: [],
  productSerials: [],
  customerPrices: [],
  customers: INITIAL_CUSTOMERS,
  suppliers: INITIAL_SUPPLIERS,
  sales: INITIAL_SALES,
  purchases: INITIAL_PURCHASES,
  payments: INITIAL_PAYMENTS,
  expenses: INITIAL_EXPENSES,
  customExpenseCategories: [],
  stockMovements: INITIAL_STOCK_MOVEMENTS,
  license: INITIAL_LICENSE,
  licensesByShop: { [INITIAL_SHOP.id]: INITIAL_LICENSE },
  remoteLicenseConfig: {
    subscriptionFee: APP_CONFIG.license.defaultActivationFee,
    currency: APP_CONFIG.license.currency,
    trialDays: APP_CONFIG.license.trialDays,
    freeUseLimit: APP_CONFIG.license.freeUseLimit,
    maxFreeProducts: APP_CONFIG.license.freeLimits.maxProducts,
    maxFreeCustomers: APP_CONFIG.license.freeLimits.maxCustomers,
    supportPhone: APP_CONFIG.license.supportPhone,
    supportEmail: APP_CONFIG.license.supportEmail,
    announcementText: '',
  },
  sharedTrialEndsAt: INITIAL_LICENSE.trialEndsAt,
  lastSeenTimestamp: Date.now(),
  freeUsesUsed: 0,
  freeUsesByShop: { [INITIAL_SHOP.id]: 0 },
  lastBackupAt: null,
  lastSyncAt: null,
  syncStatus: 'idle',
  pendingSyncCount: 3,

  hydrateFoundationState: (snapshot) =>
    set((state) => {
      const nextFreeUses = snapshot.freeUsesUsed ?? state.freeUsesUsed;
      const nextRemoteConfig = snapshot.remoteLicenseConfig
        ? { ...state.remoteLicenseConfig, ...snapshot.remoteLicenseConfig }
        : state.remoteLicenseConfig;
      const nextLastSeen = getEffectiveNowMs(
        snapshot.lastSeenTimestamp ?? state.lastSeenTimestamp,
        Date.now()
      );
      const nextSharedTrialEndsAt = resolveSharedTrialEndsAt(
        [
          snapshot.sharedTrialEndsAt,
          snapshot.license.status !== 'active' ? snapshot.license.trialEndsAt : undefined,
          ...Object.values(snapshot.licensesByShop ?? {}).map((l) =>
            l.status !== 'active' ? l.trialEndsAt : undefined
          ),
        ],
        nextRemoteConfig.trialDays,
        nextLastSeen
      );
      const normalizedLicense: LicenseInfo =
        snapshot.license.status === 'active'
          ? snapshot.license
          : {
              ...snapshot.license,
              trialEndsAt:
                pickEarliestTrialEndsAt([snapshot.license.trialEndsAt, nextSharedTrialEndsAt]) ??
                nextSharedTrialEndsAt,
            };
      normalizedLicense.status = getEffectiveLicenseStatus(normalizedLicense, nextLastSeen);

      APP_CONFIG.license.defaultActivationFee = nextRemoteConfig.subscriptionFee;
      APP_CONFIG.license.currency = nextRemoteConfig.currency;
      APP_CONFIG.license.trialDays = nextRemoteConfig.trialDays;
      APP_CONFIG.license.freeUseLimit = nextRemoteConfig.freeUseLimit;
      APP_CONFIG.license.freeLimits.maxProducts = nextRemoteConfig.maxFreeProducts;
      APP_CONFIG.license.freeLimits.maxCustomers = nextRemoteConfig.maxFreeCustomers;
      return {
        hasCompletedOnboarding: snapshot.hasCompletedOnboarding,
        hasCompletedShopSetup: snapshot.hasCompletedShopSetup,
        hasPinConfigured: snapshot.hasPinConfigured,
        isAuthenticated: snapshot.isAuthenticated,
        language: snapshot.language,
        themeMode: snapshot.themeMode ?? state.themeMode,
        shop: {
          ...snapshot.shop,
          featureConfig: resolveFeatureConfig(snapshot.shop.businessType, snapshot.shop.featureConfig),
        },
        shops: snapshot.shops ?? state.shops,
        categories: snapshot.categories ?? state.categories,
        license: normalizedLicense,
        licensesByShop: {
          ...state.licensesByShop,
          ...(snapshot.licensesByShop ?? {}),
          [snapshot.shop.id]: normalizedLicense,
        },
        remoteLicenseConfig: nextRemoteConfig,
        sharedTrialEndsAt: nextSharedTrialEndsAt,
        lastSeenTimestamp: nextLastSeen,
        freeUsesUsed: nextFreeUses,
        freeUsesByShop: {
          ...state.freeUsesByShop,
          ...(snapshot.freeUsesByShop ?? {}),
          [snapshot.shop.id]: nextFreeUses,
        },
        products: snapshot.products ?? state.products,
      productVariants: snapshot.productVariants ?? state.productVariants,
      productUnits: snapshot.productUnits ?? state.productUnits,
      productSerials: snapshot.productSerials ?? state.productSerials,
      customerPrices: snapshot.customerPrices ?? state.customerPrices,
      customers: snapshot.customers ?? state.customers,
      suppliers: snapshot.suppliers ?? state.suppliers,
      sales: snapshot.sales ?? state.sales,
      purchases: snapshot.purchases ?? state.purchases,
      payments: snapshot.payments ?? state.payments,
      expenses: snapshot.expenses ?? state.expenses,
      stockMovements: snapshot.stockMovements ?? state.stockMovements,
      pendingSyncCount: snapshot.pendingSyncCount ?? state.pendingSyncCount,
      lastBackupAt: snapshot.lastBackupAt ?? null,
      lastSyncAt: snapshot.lastSyncAt ?? state.lastSyncAt,
      };
    }),

  setSyncStatus: (syncStatus) => set({ syncStatus }),

  applySyncSnapshot: (snapshot) =>
    set({
      products: snapshot.products,
      customers: snapshot.customers,
      suppliers: snapshot.suppliers,
      pendingSyncCount: snapshot.pendingSyncCount,
      lastSyncAt: snapshot.lastSyncAt,
      syncStatus: snapshot.syncStatus,
    }),

  setLanguage: (lang) => {
    void changeAppLanguage(lang);
    void foundationPersistence.saveLanguage(lang).catch(reportSaveError);
    set((state) => ({
      language: lang,
      shop: { ...state.shop, defaultLanguage: lang },
    }));
  },

  completeOnboarding: () => {
    void foundationPersistence.saveOnboardingCompleted(true).catch(reportSaveError);
    set({ hasCompletedOnboarding: true });
  },

  setPinAndUnlock: (pin) => {
    const shopId = get().shop.id;
    void authService.setPin(pin, 'user-owner-1', shopId).catch(reportSaveError);
    set({
      pinCode: pin,
      hasPinConfigured: true,
      isAuthenticated: true,
    });
  },

  unlockWithPin: (pin) => {
    if (pin === get().pinCode) {
      const shopId = get().shop.id;
      void authService.setSessionUnlocked('user-owner-1', shopId).catch(reportSaveError);
      set({ isAuthenticated: true });
      return true;
    }
    return false;
  },

  lockApp: () => {
    void authService.lockSession().catch(reportSaveError);
    set({ isAuthenticated: false });
  },

  completeShopSetup: (updates) =>
    set((state) => {
      const businessType = updates.businessType ?? state.shop.businessType;
      const nextShop: ShopProfile = {
        ...state.shop,
        ...updates,
        featureConfig: resolveFeatureConfig(businessType, updates.featureConfig ?? state.shop.featureConfig),
      };
      void foundationPersistence.saveShopProfile(nextShop, true).catch(reportSaveError);
      const businessTypeChanged = Boolean(updates.businessType && updates.businessType !== state.shop.businessType);
      const shouldUpdateCategories = Boolean(updates.businessType) && (state.products.length === 0 || businessTypeChanged);
      const nextCategories = shouldUpdateCategories
        ? buildDefaultCategoriesForBusiness(nextShop.id, businessType)
        : state.categories;
      if (shouldUpdateCategories) {
        void businessPersistence.saveCategoriesForShop(nextShop.id, nextCategories).catch(reportSaveError);
      }
      const existsInShops = state.shops.some((s) => s.id === nextShop.id);
      return {
        hasCompletedShopSetup: true,
        shop: nextShop,
        categories: nextCategories,
        shops: existsInShops
          ? state.shops.map((s) => (s.id === nextShop.id ? nextShop : s))
          : [...state.shops, nextShop],
      };
    }),

  updateShop: (updates) =>
    set((state) => {
      const businessType = updates.businessType ?? state.shop.businessType;
      const nextShop: ShopProfile = {
        ...state.shop,
        ...updates,
        featureConfig: resolveFeatureConfig(businessType, updates.featureConfig ?? state.shop.featureConfig),
      };
      void foundationPersistence.saveShopProfile(nextShop, false).catch(reportSaveError);
      return {
        shop: nextShop,
        shops: state.shops.map((s) => (s.id === nextShop.id ? nextShop : s)),
      };
    }),

  createBusiness: (input) => {
    const state = get();
    const now = new Date().toISOString();
    const newShop: ShopProfile = {
      id: makeId('shop'),
      name: input.name,
      ownerName: input.ownerName,
      phone: input.phone,
      address: input.address,
      businessType: input.businessType,
      businessCategoryId: input.businessCategoryId,
      businessSubcategoryId: input.businessSubcategoryId,
      businessSubcategoryKey: input.businessSubcategoryKey,
      businessModel: input.businessModel ?? 'product',
      featureConfig: resolveFeatureConfig(input.businessType, input.featureConfig),
      status: 'active',
      currency: input.currency ?? state.shop.currency ?? 'ETB',
      defaultLanguage: input.defaultLanguage ?? state.language,
      createdAt: now,
    };
    const nextCategories = buildDefaultCategoriesForBusiness(newShop.id, newShop.businessType);
    const effectiveNow = getEffectiveNowMs(state.lastSeenTimestamp, Date.now());
    const sharedTrialEndsAt = resolveSharedTrialEndsAt(
      [
        state.sharedTrialEndsAt,
        ...Object.values(state.licensesByShop).map((l) => l.trialEndsAt),
        state.license.trialEndsAt,
      ],
      state.remoteLicenseConfig.trialDays,
      effectiveNow
    );
    const baseLicense: LicenseInfo = {
      status: 'trial',
      trialEndsAt: sharedTrialEndsAt,
      feeAmount: state.license.feeAmount ?? INITIAL_LICENSE.feeAmount,
      currency: newShop.currency ?? state.license.currency ?? INITIAL_LICENSE.currency,
      deviceId: state.license.deviceId ?? INITIAL_LICENSE.deviceId,
    };
    const freshLicense: LicenseInfo = {
      ...baseLicense,
      status: getEffectiveLicenseStatus(baseLicense, effectiveNow),
    };
    void foundationPersistence.saveShopProfile(newShop, true).catch(reportSaveError);
    void foundationPersistence.saveLicense(newShop.id, freshLicense).catch(reportSaveError);
    void foundationPersistence.saveSharedTrialEndsAt(sharedTrialEndsAt).catch(reportSaveError);
    void foundationPersistence.saveFreeUsesUsed(0, newShop.id).catch(reportSaveError);
    void businessPersistence.setActiveShopId(newShop.id).catch(reportSaveError);
    void businessPersistence.saveCategoriesForShop(newShop.id, nextCategories).catch(reportSaveError);
    set({
      hasCompletedShopSetup: true,
      shop: newShop,
      categories: nextCategories,
      shops: [...state.shops, newShop],
      license: freshLicense,
      sharedTrialEndsAt,
      licensesByShop: {
        ...state.licensesByShop,
        [state.shop.id]: state.license,
        [newShop.id]: freshLicense,
      },
      freeUsesUsed: 0,
      freeUsesByShop: {
        ...state.freeUsesByShop,
        [state.shop.id]: state.freeUsesUsed,
        [newShop.id]: 0,
      },
      products: [],
      productVariants: [],
      productUnits: [],
      productSerials: [],
      customerPrices: [],
      customers: [],
      suppliers: [],
      sales: [],
      purchases: [],
      payments: [],
      expenses: [],
      stockMovements: [],
    });
    return newShop;
  },

  switchShop: (shopId) => {
    const state = get();
    const target = state.shops.find((s) => s.id === shopId);
    if (!target || target.id === state.shop.id) return;
    void businessPersistence.setActiveShopId(target.id).catch(reportSaveError);
    const effectiveNow = getEffectiveNowMs(state.lastSeenTimestamp, Date.now());
    const sharedTrialEndsAt = resolveSharedTrialEndsAt(
      [
        state.sharedTrialEndsAt,
        ...Object.values(state.licensesByShop).map((l) => l.trialEndsAt),
        state.license.trialEndsAt,
      ],
      state.remoteLicenseConfig.trialDays,
      effectiveNow
    );
    const rawTargetLicense: LicenseInfo = state.licensesByShop[target.id] ?? {
      status: 'trial',
      trialEndsAt: sharedTrialEndsAt,
      feeAmount: state.license.feeAmount ?? INITIAL_LICENSE.feeAmount,
      currency: target.currency ?? state.license.currency ?? INITIAL_LICENSE.currency,
      deviceId: state.license.deviceId ?? INITIAL_LICENSE.deviceId,
    };
    const targetLicense: LicenseInfo =
      rawTargetLicense.status === 'active'
        ? rawTargetLicense
        : (() => {
            const effectiveEnds =
              pickEarliestTrialEndsAt([rawTargetLicense.trialEndsAt, sharedTrialEndsAt]) ??
              sharedTrialEndsAt;
            const candidate: LicenseInfo = { ...rawTargetLicense, trialEndsAt: effectiveEnds };
            return {
              ...candidate,
              status: getEffectiveLicenseStatus(candidate, effectiveNow),
            };
          })();
    const targetFreeUses = state.freeUsesByShop[target.id] ?? 0;
    set({
      shop: {
        ...target,
        featureConfig: resolveFeatureConfig(target.businessType, target.featureConfig),
      },
      license: targetLicense,
      licensesByShop: {
        ...state.licensesByShop,
        [state.shop.id]: state.license,
        [target.id]: targetLicense,
      },
      freeUsesUsed: targetFreeUses,
      freeUsesByShop: {
        ...state.freeUsesByShop,
        [state.shop.id]: state.freeUsesUsed,
        [target.id]: targetFreeUses,
      },
      products: state.products.filter((p) => p.shopId === target.id),
      productVariants: state.productVariants.filter((v) => v.shopId === target.id),
      productUnits: state.productUnits.filter((u) => u.shopId === target.id),
      productSerials: state.productSerials.filter((s) => s.shopId === target.id),
      customerPrices: state.customerPrices.filter((cp) => cp.shopId === target.id),
      customers: state.customers.filter((c) => c.shopId === target.id),
      suppliers: state.suppliers.filter((s) => s.shopId === target.id),
      sales: state.sales.filter((s) => s.shopId === target.id),
      purchases: state.purchases.filter((p) => p.shopId === target.id),
      payments: state.payments.filter((p) => p.shopId === target.id),
      expenses: state.expenses.filter((e) => e.shopId === target.id),
      stockMovements: state.stockMovements.filter((m) => m.shopId === target.id),
    });
  },

  upsertProductVariant: (data, existingId) => {
    const now = new Date().toISOString();
    const state = get();
    const existing = existingId ? state.productVariants.find((v) => v.id === existingId) : undefined;
    const variant: ProductVariant = existing
      ? { ...existing, ...data, updatedAt: now }
      : {
          ...data,
          id: makeId('var'),
          shopId: state.shop.id,
          createdAt: now,
          updatedAt: now,
        };
    void businessPersistence.saveProductVariant(variant).catch(reportSaveError);
    set({
      productVariants: existing
        ? state.productVariants.map((v) => (v.id === variant.id ? variant : v))
        : [...state.productVariants, variant],
      pendingSyncCount: state.pendingSyncCount + 1,
    });
    return variant;
  },

  upsertProductUnit: (data, existingId) => {
    const now = new Date().toISOString();
    const state = get();
    const existing = existingId ? state.productUnits.find((u) => u.id === existingId) : undefined;
    const unit: ProductUnit = existing
      ? { ...existing, ...data, updatedAt: now }
      : {
          ...data,
          id: makeId('unit'),
          shopId: state.shop.id,
          createdAt: now,
          updatedAt: now,
        };
    void businessPersistence.saveProductUnit(unit).catch(reportSaveError);
    set({
      productUnits: existing
        ? state.productUnits.map((u) => (u.id === unit.id ? unit : u))
        : [...state.productUnits, unit],
      pendingSyncCount: state.pendingSyncCount + 1,
    });
    return unit;
  },

  upsertProductSerial: (data, existingId) => {
    const now = new Date().toISOString();
    const state = get();
    const existing = existingId ? state.productSerials.find((s) => s.id === existingId) : undefined;
    const serial: ProductSerial = existing
      ? { ...existing, ...data, updatedAt: now }
      : {
          ...data,
          id: makeId('ser'),
          shopId: state.shop.id,
          createdAt: now,
          updatedAt: now,
        };
    void businessPersistence.saveProductSerial(serial).catch(reportSaveError);
    set({
      productSerials: existing
        ? state.productSerials.map((s) => (s.id === serial.id ? serial : s))
        : [serial, ...state.productSerials],
      pendingSyncCount: state.pendingSyncCount + 1,
    });
    return serial;
  },

  upsertCustomerPrice: (data, existingId) => {
    const now = new Date().toISOString();
    const state = get();
    const existing = existingId
      ? state.customerPrices.find((p) => p.id === existingId)
      : state.customerPrices.find(
          (p) =>
            p.customerId === data.customerId &&
            p.productId === data.productId &&
            p.unitName === data.unitName
        );
    const price: CustomerProductPrice = existing
      ? { ...existing, ...data, updatedAt: now }
      : {
          ...data,
          id: makeId('cprice'),
          shopId: state.shop.id,
          createdAt: now,
          updatedAt: now,
        };
    void businessPersistence.saveCustomerPrice(price).catch(reportSaveError);
    set({
      customerPrices: existing
        ? state.customerPrices.map((p) => (p.id === price.id ? price : p))
        : [price, ...state.customerPrices],
      pendingSyncCount: state.pendingSyncCount + 1,
    });
    return price;
  },

  addCategory: (name) => {
    const trimmed = name.trim();
    const state = get();
    const existing = state.categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) return existing;
    const created: Category = {
      id: makeId('cat'),
      shopId: state.shop.id,
      name: trimmed,
    };
    const nextCategories = [...state.categories, created];
    void businessPersistence.saveCategoriesForShop(state.shop.id, nextCategories).catch(reportSaveError);
    set({
      categories: nextCategories,
      pendingSyncCount: state.pendingSyncCount + 1,
    });
    return created;
  },

  deleteCategory: (id) => {
    const state = get();
    if (state.categories.length <= 1) {
      return { ok: false, reason: 'last_category' };
    }
    if (state.products.some((p) => p.categoryId === id)) {
      return { ok: false, reason: 'in_use' };
    }
    const nextCategories = state.categories.filter((c) => c.id !== id);
    void businessPersistence.saveCategoriesForShop(state.shop.id, nextCategories).catch(reportSaveError);
    set({
      categories: nextCategories,
      pendingSyncCount: state.pendingSyncCount + 1,
    });
    return { ok: true };
  },

  deleteProductVariant: (id) => {
    const removed = get().productVariants.find((v) => v.id === id);
    if (removed && removed.currentStock > 0) {
      get().adjustStock(removed.productId, -removed.currentStock, 'Variant deleted');
    }
    void businessPersistence.deleteProductVariant(id).catch(reportSaveError);
    set((state) => ({
      productVariants: state.productVariants.filter((v) => v.id !== id),
      pendingSyncCount: state.pendingSyncCount + 1,
    }));
  },

  deleteProductUnit: (id) => {
    void businessPersistence.deleteProductUnit(id).catch(reportSaveError);
    set((state) => ({
      productUnits: state.productUnits.filter((u) => u.id !== id),
      pendingSyncCount: state.pendingSyncCount + 1,
    }));
  },

  deleteProductSerial: (id) => {
    void businessPersistence.deleteProductSerial(id).catch(reportSaveError);
    set((state) => ({
      productSerials: state.productSerials.filter((s) => s.id !== id),
      pendingSyncCount: state.pendingSyncCount + 1,
    }));
  },

  deleteCustomerPrice: (id) => {
    void businessPersistence.deleteCustomerPrice(id).catch(reportSaveError);
    set((state) => ({
      customerPrices: state.customerPrices.filter((p) => p.id !== id),
      pendingSyncCount: state.pendingSyncCount + 1,
    }));
  },

  upsertProduct: (data, existingId) => {
    const now = new Date().toISOString();
    const state = get();
    if (existingId) {
      const before = state.products.find((p) => p.id === existingId);
      const delta = before ? roundMoney((data.currentStock ?? before.currentStock) - before.currentStock) : 0;
      const movement: StockMovement | undefined = delta
        ? {
            id: makeId('sm'),
            shopId: state.shop.id,
            productId: existingId,
            movementType: 'adjustment',
            quantityDelta: delta,
            referenceType: 'adjustment',
            referenceId: makeId('adj'),
            note: 'Stock edited in product form',
            createdAt: now,
          }
        : undefined;
      let updatedProduct!: Product;
      set({
        stockMovements: movement ? [movement, ...state.stockMovements] : state.stockMovements,
        products: state.products.map((p) => {
          if (p.id !== existingId) return p;
          updatedProduct = { ...p, ...data, updatedAt: now };
          return updatedProduct;
        }),
        pendingSyncCount: state.pendingSyncCount + 1,
      });
      void businessPersistence.saveProduct(updatedProduct, movement).catch(reportSaveError);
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
    const nextFreeUses =
      state.license.status === 'active' ? state.freeUsesUsed : state.freeUsesUsed + 1;
    if (state.license.status !== 'active') {
      void foundationPersistence.saveFreeUsesUsed(nextFreeUses, state.shop.id).catch(reportSaveError);
    }
    void businessPersistence.saveProduct(created, openingMovement).catch(reportSaveError);
    set({
      products: [created, ...state.products],
      stockMovements: openingMovement
        ? [openingMovement, ...state.stockMovements]
        : state.stockMovements,
      pendingSyncCount: state.pendingSyncCount + 1,
      freeUsesUsed: nextFreeUses,
      freeUsesByShop: { ...state.freeUsesByShop, [state.shop.id]: nextFreeUses },
    });
    return created;
  },

  toggleArchiveProduct: (id) =>
    set((state) => {
      const target = state.products.find((p) => p.id === id);
      if (target) {
        void businessPersistence.setProductArchived(id, !target.isActive).catch(reportSaveError);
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
        void businessPersistence.adjustStock(productId, movement, nextStock).catch(reportSaveError);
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
    void businessPersistence.saveCustomer(customer).catch(reportSaveError);
    set((state) => {
      const nextFreeUses =
        state.license.status === 'active' ? state.freeUsesUsed : state.freeUsesUsed + 1;
      if (state.license.status !== 'active') {
        void foundationPersistence.saveFreeUsesUsed(nextFreeUses, state.shop.id).catch(reportSaveError);
      }
      return {
        customers: [customer, ...state.customers],
        pendingSyncCount: state.pendingSyncCount + 1,
        freeUsesUsed: nextFreeUses,
      freeUsesByShop: { ...state.freeUsesByShop, [state.shop.id]: nextFreeUses },
      };
    });
    return customer;
  },

  updateCustomer: (id, updates) =>
    set((state) => {
      const nextCustomers = state.customers.map((c) => (c.id === id ? { ...c, ...updates } : c));
      const updated = nextCustomers.find((c) => c.id === id);
      if (updated) {
        void businessPersistence.saveCustomer(updated).catch(reportSaveError);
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
    void businessPersistence.saveSupplier(supplier).catch(reportSaveError);
    set((state) => {
      const nextFreeUses =
        state.license.status === 'active' ? state.freeUsesUsed : state.freeUsesUsed + 1;
      if (state.license.status !== 'active') {
        void foundationPersistence.saveFreeUsesUsed(nextFreeUses, state.shop.id).catch(reportSaveError);
      }
      return {
        suppliers: [supplier, ...state.suppliers],
        pendingSyncCount: state.pendingSyncCount + 1,
        freeUsesUsed: nextFreeUses,
      freeUsesByShop: { ...state.freeUsesByShop, [state.shop.id]: nextFreeUses },
      };
    });
    return supplier;
  },

  updateSupplier: (id, updates) =>
    set((state) => {
      const nextSuppliers = state.suppliers.map((s) => (s.id === id ? { ...s, ...updates } : s));
      const updated = nextSuppliers.find((s) => s.id === id);
      if (updated) {
        void businessPersistence.saveSupplier(updated).catch(reportSaveError);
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
    const saleItems: SaleItem[] = items.map(
      ({
        product,
        quantity,
        unit,
        unitPrice,
        priceTier,
        conversionFactor,
        variantId,
        variantLabel,
        serialNumbers,
      }) => {
        const effectivePrice = unitPrice ?? product.sellingPrice;
        const factor = conversionFactor && conversionFactor > 0 ? conversionFactor : 1;
        return {
          id: makeId('si'),
          productId: product.id,
          productName: variantLabel ? `${product.name} (${variantLabel})` : product.name,
          unit: unit ?? product.unit,
          quantity,
          unitPrice: effectivePrice,
          unitCostSnapshot: roundMoney(product.buyingPrice * factor),
          total: roundMoney(effectivePrice * quantity),
          variantId,
          variantLabel,
          priceTier,
          conversionFactor: factor,
          serialNumbers,
        };
      }
    );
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

    const movements: StockMovement[] = saleItems.map((item) => {
      const baseQty = roundMoney(item.quantity * (item.conversionFactor ?? 1));
      return {
        id: makeId('sm'),
        shopId: state.shop.id,
        productId: item.productId,
        movementType: 'sale',
        quantityDelta: -baseQty,
        referenceType: 'sale',
        referenceId: saleId,
        note: sale.invoiceNumber,
        createdAt: now,
      };
    });

    const soldSerialSet = new Set(saleItems.flatMap((i) => i.serialNumbers ?? []));
    const nextSerials = state.productSerials.map((s) => {
      if (!items.some((i) => i.product.id === s.productId)) return s;
      if (!soldSerialSet.has(s.serialNumber) && !soldSerialSet.has(s.imei ?? '')) return s;
      const prod = items.find((i) => i.product.id === s.productId)?.product;
      const warrantyMonths = prod?.warrantyMonths;
      const warrantyEndsAt =
        warrantyMonths && warrantyMonths > 0
          ? new Date(Date.now() + warrantyMonths * 30 * 86400000).toISOString()
          : s.warrantyEndsAt;
      const updatedSerial: ProductSerial = {
        ...s,
        status: 'sold',
        saleId,
        warrantyEndsAt,
        updatedAt: now,
      };
      void businessPersistence.saveProductSerial(updatedSerial).catch(reportSaveError);
      return updatedSerial;
    });

    const nextVariants = state.productVariants.map((v) => {
      const soldQty = saleItems
        .filter((i) => i.variantId === v.id)
        .reduce((sum, i) => sum + roundMoney(i.quantity * (i.conversionFactor ?? 1)), 0);
      if (soldQty <= 0) return v;
      const updatedVariant: ProductVariant = {
        ...v,
        currentStock: Math.max(0, roundMoney(v.currentStock - soldQty)),
        updatedAt: now,
      };
      void businessPersistence.saveProductVariant(updatedVariant).catch(reportSaveError);
      return updatedVariant;
    });

    const nextFreeUses =
      state.license.status === 'active' ? state.freeUsesUsed : state.freeUsesUsed + 1;
    if (state.license.status !== 'active') {
      void foundationPersistence.saveFreeUsesUsed(nextFreeUses, state.shop.id).catch(reportSaveError);
    }

    void businessPersistence.recordSale(sale, movements).catch(reportSaveError);

    set({
      sales: [sale, ...state.sales],
      products: state.products.map((p) => {
        const totalBaseSold = saleItems
          .filter((i) => i.productId === p.id)
          .reduce((sum, i) => sum + roundMoney(i.quantity * (i.conversionFactor ?? 1)), 0);
        return totalBaseSold > 0
          ? { ...p, currentStock: Math.max(0, roundMoney(p.currentStock - totalBaseSold)), updatedAt: now }
          : p;
      }),
      productVariants: nextVariants,
      productSerials: nextSerials,
      stockMovements: [...movements, ...state.stockMovements],
      pendingSyncCount: state.pendingSyncCount + 1,
      freeUsesUsed: nextFreeUses,
      freeUsesByShop: { ...state.freeUsesByShop, [state.shop.id]: nextFreeUses },
    });

    return sale;
  },

  recordCustomerDebt: ({ customerId, amount }) => {
    const state = get();
    const now = new Date().toISOString();
    const safeAmount = Math.max(0, roundMoney(amount));
    const sale: Sale = {
      id: makeId('sale'),
      shopId: state.shop.id,
      customerId,
      invoiceNumber: `DEBT-${1001 + state.sales.length}`,
      items: [],
      subtotal: safeAmount,
      discount: 0,
      totalAmount: safeAmount,
      paidAmount: 0,
      paymentMethod: 'credit',
      createdAt: now,
    };

    const nextFreeUses =
      state.license.status === 'active' ? state.freeUsesUsed : state.freeUsesUsed + 1;
    if (state.license.status !== 'active') {
      void foundationPersistence.saveFreeUsesUsed(nextFreeUses, state.shop.id).catch(reportSaveError);
    }

    void businessPersistence.recordSale(sale, []).catch(reportSaveError);

    set({
      sales: [sale, ...state.sales],
      pendingSyncCount: state.pendingSyncCount + 1,
      freeUsesUsed: nextFreeUses,
      freeUsesByShop: { ...state.freeUsesByShop, [state.shop.id]: nextFreeUses },
    });

    return sale;
  },

  recordSupplierDebt: ({ supplierId, amount }) => {
    const state = get();
    const now = new Date().toISOString();
    const safeAmount = Math.max(0, roundMoney(amount));
    const purchase: Purchase = {
      id: makeId('pur'),
      shopId: state.shop.id,
      supplierId,
      purchaseNumber: `DEBT-${301 + state.purchases.length}`,
      items: [],
      subtotal: safeAmount,
      discount: 0,
      totalAmount: safeAmount,
      paidAmount: 0,
      createdAt: now,
    };

    const nextFreeUses =
      state.license.status === 'active' ? state.freeUsesUsed : state.freeUsesUsed + 1;
    if (state.license.status !== 'active') {
      void foundationPersistence.saveFreeUsesUsed(nextFreeUses, state.shop.id).catch(reportSaveError);
    }

    void businessPersistence.recordPurchase(purchase, []).catch(reportSaveError);

    set({
      purchases: [purchase, ...state.purchases],
      pendingSyncCount: state.pendingSyncCount + 1,
      freeUsesUsed: nextFreeUses,
      freeUsesByShop: { ...state.freeUsesByShop, [state.shop.id]: nextFreeUses },
    });

    return purchase;
  },

  recordPurchase: ({ supplierId, items, discount, paidAmount }) => {
    const state = get();
    const now = new Date().toISOString();
    const purchaseId = makeId('pur');
    const purchaseItems: PurchaseItem[] = items.map(
      ({ product, quantity, unitCost, unit, conversionFactor, variantId, variantLabel, serialNumbers, expiryDate }) => {
        const factor = conversionFactor && conversionFactor > 0 ? conversionFactor : 1;
        return {
          id: makeId('pi'),
          productId: product.id,
          productName: variantLabel ? `${product.name} (${variantLabel})` : product.name,
          unit: unit ?? product.unit,
          quantity,
          unitCost,
          total: roundMoney(unitCost * quantity),
          variantId,
          variantLabel,
          conversionFactor: factor,
          serialNumbers,
          expiryDate,
        };
      }
    );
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

    const movements: StockMovement[] = purchaseItems.map((item) => {
      const baseQty = roundMoney(item.quantity * (item.conversionFactor ?? 1));
      return {
        id: makeId('sm'),
        shopId: state.shop.id,
        productId: item.productId,
        movementType: 'purchase',
        quantityDelta: baseQty,
        referenceType: 'purchase',
        referenceId: purchaseId,
        note: purchase.purchaseNumber,
        createdAt: now,
      };
    });

    const newSerials: ProductSerial[] = [];
    for (const item of purchaseItems) {
      for (const sn of item.serialNumbers ?? []) {
        if (!sn.trim()) continue;
        const serial: ProductSerial = {
          id: makeId('ser'),
          shopId: state.shop.id,
          productId: item.productId,
          variantId: item.variantId,
          serialNumber: sn.trim(),
          status: 'in_stock',
          purchaseId,
          createdAt: now,
          updatedAt: now,
        };
        newSerials.push(serial);
        void businessPersistence.saveProductSerial(serial).catch(reportSaveError);
      }
    }

    const nextVariants = state.productVariants.map((v) => {
      const boughtQty = purchaseItems
        .filter((i) => i.variantId === v.id)
        .reduce((sum, i) => sum + roundMoney(i.quantity * (i.conversionFactor ?? 1)), 0);
      if (boughtQty <= 0) return v;
      const updatedVariant: ProductVariant = {
        ...v,
        currentStock: roundMoney(v.currentStock + boughtQty),
        updatedAt: now,
      };
      void businessPersistence.saveProductVariant(updatedVariant).catch(reportSaveError);
      return updatedVariant;
    });

    const nextFreeUses =
      state.license.status === 'active' ? state.freeUsesUsed : state.freeUsesUsed + 1;
    if (state.license.status !== 'active') {
      void foundationPersistence.saveFreeUsesUsed(nextFreeUses, state.shop.id).catch(reportSaveError);
    }

    void businessPersistence.recordPurchase(purchase, movements).catch(reportSaveError);

    set({
      purchases: [purchase, ...state.purchases],
      products: state.products.map((p) => {
        const matching = purchaseItems.filter((i) => i.productId === p.id);
        if (matching.length === 0) return p;
        const totalBaseBought = matching.reduce(
          (sum, i) => sum + roundMoney(i.quantity * (i.conversionFactor ?? 1)),
          0
        );
        const lastBought = matching[matching.length - 1];
        const share = subtotal > 0 ? totalAmount / subtotal : 1;
        let stock = p.currentStock;
        let cost = p.buyingPrice;
        for (const i of matching) {
          const qty = roundMoney(i.quantity * (i.conversionFactor ?? 1));
          cost = averageCost(stock, cost, qty, i.total * share);
          stock = roundMoney(stock + qty);
        }
        return {
          ...p,
          currentStock: roundMoney(p.currentStock + totalBaseBought),
          buyingPrice: cost,
          expiryDate: lastBought.expiryDate ?? p.expiryDate,
          updatedAt: now,
        };
      }),
      productVariants: nextVariants,
      productSerials: [...newSerials, ...state.productSerials],
      stockMovements: [...movements, ...state.stockMovements],
      pendingSyncCount: state.pendingSyncCount + 1,
      freeUsesUsed: nextFreeUses,
      freeUsesByShop: { ...state.freeUsesByShop, [state.shop.id]: nextFreeUses },
    });

    return purchase;
  },

  recordPayment: ({ counterpartyType, counterpartyId, amount, paymentMethod, saleId, purchaseId, notes }) => {
    const payment: Payment = {
      id: makeId('pay'),
      shopId: get().shop.id,
      direction: counterpartyType === 'customer' ? 'inbound' : 'outbound',
      counterpartyType,
      counterpartyId,
      saleId,
      purchaseId,
      amount: Math.max(0, roundMoney(amount)),
      paymentMethod,
      paymentDate: new Date().toISOString(),
      notes,
    };
    void businessPersistence.recordPayment(payment).catch(reportSaveError);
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
    void businessPersistence.addExpense(expense).catch(reportSaveError);
    set((state) => {
      const nextFreeUses =
        state.license.status === 'active' ? state.freeUsesUsed : state.freeUsesUsed + 1;
      if (state.license.status !== 'active') {
        void foundationPersistence.saveFreeUsesUsed(nextFreeUses, state.shop.id).catch(reportSaveError);
      }
      return {
        expenses: [expense, ...state.expenses],
        pendingSyncCount: state.pendingSyncCount + 1,
        freeUsesUsed: nextFreeUses,
      freeUsesByShop: { ...state.freeUsesByShop, [state.shop.id]: nextFreeUses },
      };
    });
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
    const snapshot = createBackupSnapshot({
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
    });
    void foundationPersistence.saveLastBackupAt(snapshot.exportedAt, s.shop.id).catch(reportSaveError);
    set({ lastBackupAt: snapshot.exportedAt });
    return { json: snapshot.json, recordCount: snapshot.recordCount };
  },

  setLastBackupAt: (isoDate) =>
    set((state) => {
      void foundationPersistence.saveLastBackupAt(isoDate, state.shop.id).catch(reportSaveError);
      return { lastBackupAt: isoDate };
    }),

  importBackupJson: (raw) => {
    const validation = validateBackupJson(raw);
    if (!validation.ok) {
      return { ok: false, error: validation.error.message };
    }
    const restoredSnapshot = validation.data.data;
    const restoredAt = new Date().toISOString();
    void businessPersistence.restoreBackup(restoredSnapshot).catch(reportSaveError);
    void foundationPersistence
      .saveLastBackupAt(restoredAt, restoredSnapshot.shop.id)
      .catch(reportSaveError);
    set({
      ...restoredSnapshot,
      lastBackupAt: restoredAt,
    });
    return { ok: true };
  },

  importBackupJsonAsync: async (raw) => {
    const validation = validateBackupJson(raw);
    if (!validation.ok) {
      return { ok: false, error: validation.error.message };
    }
    const restoredSnapshot = validation.data.data;
    const restoredAt = new Date().toISOString();
    try {
      await businessPersistence.restoreBackup(restoredSnapshot);
      await foundationPersistence.saveLastBackupAt(restoredAt, restoredSnapshot.shop.id);
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : 'Failed to write restored data to local database.',
      };
    }
    set({
      ...restoredSnapshot,
      lastBackupAt: restoredAt,
    });
    return { ok: true };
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
        .catch(reportSaveError);
      return {
        license: nextLicense,
        licensesByShop: { ...state.licensesByShop, [state.shop.id]: nextLicense },
      };
    });
    return true;
  },

  setLicensePreviewStatus: (status) =>
    set((state) => {
      const effectiveNow = getEffectiveNowMs(state.lastSeenTimestamp, Date.now());
      const nextLicense: LicenseInfo = {
        ...state.license,
        status,
        trialEndsAt:
          status === 'trial'
            ? state.license.trialEndsAt ??
              new Date(effectiveNow + state.remoteLicenseConfig.trialDays * DAY_MS).toISOString()
            : state.license.trialEndsAt,
        activationCode:
          status === 'active'
            ? state.license.activationCode ?? 'DSB-HARAR-2026-001'
            : undefined,
        activatedAt:
          status === 'active'
            ? state.license.activatedAt ?? new Date(effectiveNow).toISOString()
            : undefined,
      };
      void foundationPersistence.saveLicense(state.shop.id, nextLicense).catch(reportSaveError);
      return {
        license: nextLicense,
        licensesByShop: { ...state.licensesByShop, [state.shop.id]: nextLicense },
      };
    }),

  linkAccountPhone: (phone) =>
    set((state) => {
      const nextLicense: LicenseInfo = {
        ...state.license,
        linkedAccountPhone: phone.trim() || undefined,
      };
      void foundationPersistence.saveLicense(state.shop.id, nextLicense).catch(reportSaveError);
      return {
        license: nextLicense,
        licensesByShop: { ...state.licensesByShop, [state.shop.id]: nextLicense },
      };
    }),

  recordClockTimestamp: (serverTimeMs) =>
    set((state) => {
      const nextLastSeen = getEffectiveNowMs(
        state.lastSeenTimestamp,
        Math.max(Date.now(), serverTimeMs ?? 0)
      );
      if (nextLastSeen > state.lastSeenTimestamp) {
        void foundationPersistence.saveLastSeenTimestamp(nextLastSeen).catch(reportSaveError);
      }
      const nextStatus = getEffectiveLicenseStatus(state.license, nextLastSeen);
      if (nextLastSeen === state.lastSeenTimestamp && nextStatus === state.license.status) {
        return state;
      }
      const nextLicense: LicenseInfo =
        nextStatus === state.license.status ? state.license : { ...state.license, status: nextStatus };
      if (nextStatus !== state.license.status) {
        void foundationPersistence.saveLicense(state.shop.id, nextLicense).catch(reportSaveError);
      }
      return {
        lastSeenTimestamp: nextLastSeen,
        license: nextLicense,
        licensesByShop: { ...state.licensesByShop, [state.shop.id]: nextLicense },
      };
    }),

  syncRemoteLicenseStatus: (status, feeAmount, currency, trialEndsAt, serverTimeMs) =>
    set((state) => {
      const nextLastSeen = getEffectiveNowMs(
        state.lastSeenTimestamp,
        Math.max(Date.now(), serverTimeMs ?? 0)
      );
      if (nextLastSeen > state.lastSeenTimestamp) {
        void foundationPersistence.saveLastSeenTimestamp(nextLastSeen).catch(reportSaveError);
      }
      const nextTrialEndsAt = trialEndsAt ?? state.license.trialEndsAt;
      const baseLicense: LicenseInfo = {
        ...state.license,
        status,
        trialEndsAt: nextTrialEndsAt,
        activatedAt:
          status === 'active'
            ? state.license.activatedAt ?? new Date(nextLastSeen).toISOString()
            : state.license.activatedAt,
        feeAmount: feeAmount ?? state.license.feeAmount,
        currency: currency ?? state.license.currency,
      };
      const nextLicense: LicenseInfo = {
        ...baseLicense,
        status: getEffectiveLicenseStatus(baseLicense, nextLastSeen),
      };
      const nextSharedTrialEndsAt =
        nextLicense.status !== 'active' && nextTrialEndsAt
          ? trialEndsAt
            ? nextTrialEndsAt
            : pickEarliestTrialEndsAt([state.sharedTrialEndsAt, nextTrialEndsAt]) ?? nextTrialEndsAt
          : state.sharedTrialEndsAt;
      if (nextSharedTrialEndsAt && nextSharedTrialEndsAt !== state.sharedTrialEndsAt) {
        void foundationPersistence.saveSharedTrialEndsAt(nextSharedTrialEndsAt).catch(reportSaveError);
      }
      void foundationPersistence.saveLicense(state.shop.id, nextLicense).catch(reportSaveError);
      return {
        lastSeenTimestamp: nextLastSeen,
        sharedTrialEndsAt: nextSharedTrialEndsAt,
        license: nextLicense,
        licensesByShop: { ...state.licensesByShop, [state.shop.id]: nextLicense },
      };
    }),

  setThemeMode: (mode) => {
    void foundationPersistence.saveThemeMode(mode).catch(reportSaveError);
    set({ themeMode: mode });
  },

  updateRemoteLicenseConfig: (cfg, serverTimeMs) =>
    set((state) => {
      const nextLastSeen = getEffectiveNowMs(
        state.lastSeenTimestamp,
        Math.max(Date.now(), serverTimeMs ?? 0)
      );
      if (nextLastSeen > state.lastSeenTimestamp) {
        void foundationPersistence.saveLastSeenTimestamp(nextLastSeen).catch(reportSaveError);
      }
      const nextConfig: RemoteLicenseConfig = {
        subscriptionFee:
          typeof cfg.subscriptionFee === 'number' && Number.isFinite(cfg.subscriptionFee)
            ? cfg.subscriptionFee
            : state.remoteLicenseConfig.subscriptionFee,
        currency:
          typeof cfg.currency === 'string' && cfg.currency.trim()
            ? cfg.currency.trim()
            : state.remoteLicenseConfig.currency,
        trialDays:
          typeof cfg.trialDays === 'number' && Number.isFinite(cfg.trialDays)
            ? cfg.trialDays
            : state.remoteLicenseConfig.trialDays,
        freeUseLimit:
          typeof cfg.freeUseLimit === 'number' && Number.isFinite(cfg.freeUseLimit)
            ? cfg.freeUseLimit
            : state.remoteLicenseConfig.freeUseLimit,
        maxFreeProducts:
          typeof cfg.maxFreeProducts === 'number' && Number.isFinite(cfg.maxFreeProducts)
            ? cfg.maxFreeProducts
            : state.remoteLicenseConfig.maxFreeProducts,
        maxFreeCustomers:
          typeof cfg.maxFreeCustomers === 'number' && Number.isFinite(cfg.maxFreeCustomers)
            ? cfg.maxFreeCustomers
            : state.remoteLicenseConfig.maxFreeCustomers,
        supportPhone:
          typeof cfg.supportPhone === 'string' && cfg.supportPhone.trim()
            ? cfg.supportPhone.trim()
            : state.remoteLicenseConfig.supportPhone ?? APP_CONFIG.license.supportPhone,
        supportEmail:
          typeof cfg.supportEmail === 'string' && cfg.supportEmail.trim()
            ? cfg.supportEmail.trim()
            : state.remoteLicenseConfig.supportEmail ?? APP_CONFIG.license.supportEmail,
        announcementText:
          typeof cfg.announcementText === 'string'
            ? cfg.announcementText.trim()
            : state.remoteLicenseConfig.announcementText ?? '',
      };
      APP_CONFIG.license.defaultActivationFee = nextConfig.subscriptionFee;
      APP_CONFIG.license.currency = nextConfig.currency;
      APP_CONFIG.license.trialDays = nextConfig.trialDays;
      APP_CONFIG.license.freeUseLimit = nextConfig.freeUseLimit;
      APP_CONFIG.license.freeLimits.maxProducts = nextConfig.maxFreeProducts;
      APP_CONFIG.license.freeLimits.maxCustomers = nextConfig.maxFreeCustomers;
      if (nextConfig.supportPhone) {
        APP_CONFIG.license.supportPhone = nextConfig.supportPhone;
      }
      if (nextConfig.supportEmail) {
        APP_CONFIG.license.supportEmail = nextConfig.supportEmail;
      }

      const nextLicense: LicenseInfo =
        state.license.status === 'active'
          ? {
              ...state.license,
              feeAmount: nextConfig.subscriptionFee,
              currency: nextConfig.currency,
            }
          : (() => {
              const preservedEndsAt = resolveSharedTrialEndsAt(
                [state.license.trialEndsAt, state.sharedTrialEndsAt],
                nextConfig.trialDays,
                nextLastSeen
              );
              const safeTrialDays = Math.max(0, nextConfig.trialDays);
              const maxAllowedEndsAtMs = nextLastSeen + safeTrialDays * DAY_MS;
              const preservedMs = Date.parse(preservedEndsAt);
              const effectiveEndsAt =
                Number.isFinite(preservedMs) && preservedMs > maxAllowedEndsAtMs
                  ? new Date(maxAllowedEndsAtMs).toISOString()
                  : preservedEndsAt;
              const candidate: LicenseInfo = {
                ...state.license,
                trialEndsAt: effectiveEndsAt,
                feeAmount: nextConfig.subscriptionFee,
                currency: nextConfig.currency,
              };
              return {
                ...candidate,
                status: getEffectiveLicenseStatus(candidate, nextLastSeen),
              };
            })();

      const nextSharedTrialEndsAt =
        nextLicense.status !== 'active' && nextLicense.trialEndsAt
          ? (() => {
              const resolved = resolveSharedTrialEndsAt(
                [state.sharedTrialEndsAt, nextLicense.trialEndsAt],
                nextConfig.trialDays,
                nextLastSeen
              );
              const maxAllowedEndsAtMs = nextLastSeen + Math.max(0, nextConfig.trialDays) * DAY_MS;
              const resolvedMs = Date.parse(resolved);
              return Number.isFinite(resolvedMs) && resolvedMs > maxAllowedEndsAtMs
                ? new Date(maxAllowedEndsAtMs).toISOString()
                : resolved;
            })()
          : state.sharedTrialEndsAt;

      const licenseChanged =
        nextLicense.trialEndsAt !== state.license.trialEndsAt ||
        nextLicense.status !== state.license.status ||
        nextLicense.feeAmount !== state.license.feeAmount ||
        nextLicense.currency !== state.license.currency;

      void foundationPersistence.saveRemoteLicenseConfig(nextConfig).catch(reportSaveError);
      if (licenseChanged) {
        void foundationPersistence.saveLicense(state.shop.id, nextLicense).catch(reportSaveError);
      }
      if (nextSharedTrialEndsAt && nextSharedTrialEndsAt !== state.sharedTrialEndsAt) {
        void foundationPersistence.saveSharedTrialEndsAt(nextSharedTrialEndsAt).catch(reportSaveError);
      }
      return {
        lastSeenTimestamp: nextLastSeen,
        sharedTrialEndsAt: nextSharedTrialEndsAt,
        remoteLicenseConfig: nextConfig,
        license: nextLicense,
        licensesByShop: { ...state.licensesByShop, [state.shop.id]: nextLicense },
      };
    }),
}));
