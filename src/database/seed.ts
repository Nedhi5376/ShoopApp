import {
  INITIAL_CATEGORIES,
  INITIAL_LICENSE,
} from '@/data/mockData';
import type { SQLiteDatabaseLike } from '@/database/client';
import { replaceShopBusinessDataInTransaction } from '@/database/repositories/businessRepositories';
import {
  SqliteLicenseRepository,
  SqliteSettingsRepository,
  SqliteShopRepository,
} from '@/database/repositories/sqliteRepositories';
import type { ShopProfile } from '@/types/domain';

export const DEFAULT_OWNER_ID = 'user-owner-1';

/**
 * Ensures initial foundation records (clean starter shop, default categories, trial license)
 * exist in SQLite on first app launch without seeding another business's demo transactions or products.
 */
export async function ensureInitialFoundationData(db: SQLiteDatabaseLike): Promise<void> {
  const shopRepo = new SqliteShopRepository(db);
  const existingShop = await shopRepo.getActiveShop();
  if (existingShop) {
    return;
  }

  const licenseRepo = new SqliteLicenseRepository(db);
  const settingsRepo = new SqliteSettingsRepository(db);

  const cleanStarterShop: ShopProfile = {
    id: 'shop-001',
    name: 'My Shop',
    ownerName: '',
    phone: '',
    address: '',
    businessType: 'general_grocery',
    currency: 'ETB',
    defaultLanguage: 'om',
    createdAt: new Date().toISOString(),
  };

  await shopRepo.upsertShop(cleanStarterShop, DEFAULT_OWNER_ID);
  await licenseRepo.upsert(cleanStarterShop.id, INITIAL_LICENSE);

  await replaceShopBusinessDataInTransaction(db, {
    shop: cleanStarterShop,
    categories: INITIAL_CATEGORIES,
    products: [],
    customers: [],
    suppliers: [],
    sales: [],
    purchases: [],
    payments: [],
    expenses: [],
    stockMovements: [],
  });

  await settingsRepo.setLanguage(cleanStarterShop.defaultLanguage);
  await settingsRepo.setBoolean('onboarding_completed', false);
  await settingsRepo.setBoolean('shop_setup_completed', false);
}
