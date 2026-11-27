import type {
  Category,
  Customer,
  LanguageCode,
  LicenseInfo,
  Product,
  ShopProfile,
  Supplier,
} from '@/types/domain';

export interface SettingsRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  getBoolean(key: string, fallback?: boolean): Promise<boolean>;
  setBoolean(key: string, value: boolean): Promise<void>;
  getLanguage(fallback?: LanguageCode): Promise<LanguageCode>;
  setLanguage(language: LanguageCode): Promise<void>;
}

export interface ShopRepository {
  getActiveShop(): Promise<ShopProfile | null>;
  upsertShop(shop: ShopProfile, ownerId: string): Promise<ShopProfile>;
}

export interface CategoryRepository {
  listByShop(shopId: string): Promise<Category[]>;
  upsert(category: Category): Promise<Category>;
}

export interface LicenseRepository {
  getByShop(shopId: string): Promise<LicenseInfo | null>;
  upsert(shopId: string, license: LicenseInfo, activationCodeHash?: string): Promise<LicenseInfo>;
}

// Phase 3 domain repository contracts defined in Phase 2 foundation
export interface ProductRepository {
  listByShop(shopId: string, includeArchived?: boolean): Promise<Product[]>;
  getById(id: string): Promise<Product | null>;
  upsert(product: Product): Promise<Product>;
  setArchived(id: string, isActive: boolean): Promise<void>;
}

export interface CustomerRepository {
  listByShop(shopId: string): Promise<Customer[]>;
  getById(id: string): Promise<Customer | null>;
  upsert(customer: Customer): Promise<Customer>;
}

export interface SupplierRepository {
  listByShop(shopId: string): Promise<Supplier[]>;
  getById(id: string): Promise<Supplier | null>;
  upsert(supplier: Supplier): Promise<Supplier>;
}
