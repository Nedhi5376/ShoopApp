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
import type { SQLiteDatabaseLike } from '@/database/client';
import { replaceShopBusinessDataInTransaction } from '@/database/repositories/businessRepositories';
import {
  SqliteLicenseRepository,
  SqliteSettingsRepository,
  SqliteShopRepository,
} from '@/database/repositories/sqliteRepositories';

export const DEFAULT_OWNER_ID = 'user-owner-1';

/**
 * Ensures initial foundation & demo business records exist in SQLite on first app launch
 * without overwriting existing user data.
 */
export async function ensureInitialFoundationData(db: SQLiteDatabaseLike): Promise<void> {
  const shopRepo = new SqliteShopRepository(db);
  const existingShop = await shopRepo.getActiveShop();
  if (existingShop) {
    return;
  }

  const licenseRepo = new SqliteLicenseRepository(db);
  const settingsRepo = new SqliteSettingsRepository(db);

  await shopRepo.upsertShop(INITIAL_SHOP, DEFAULT_OWNER_ID);
  await licenseRepo.upsert(INITIAL_SHOP.id, INITIAL_LICENSE);

  await replaceShopBusinessDataInTransaction(db, {
    shop: INITIAL_SHOP,
    categories: INITIAL_CATEGORIES,
    products: INITIAL_PRODUCTS,
    customers: INITIAL_CUSTOMERS,
    suppliers: INITIAL_SUPPLIERS,
    sales: INITIAL_SALES,
    purchases: INITIAL_PURCHASES,
    payments: INITIAL_PAYMENTS,
    expenses: INITIAL_EXPENSES,
    stockMovements: INITIAL_STOCK_MOVEMENTS,
  });

  await settingsRepo.setLanguage(INITIAL_SHOP.defaultLanguage);
  await settingsRepo.setBoolean('onboarding_completed', false);
  await settingsRepo.setBoolean('shop_setup_completed', false);
}
