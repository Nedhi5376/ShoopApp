import { INITIAL_CATEGORIES, INITIAL_LICENSE, INITIAL_SHOP } from '@/data/mockData';
import type { SQLiteDatabaseLike } from '@/database/client';
import {
  SqliteCategoryRepository,
  SqliteLicenseRepository,
  SqliteSettingsRepository,
  SqliteShopRepository,
} from '@/database/repositories/sqliteRepositories';

export const DEFAULT_OWNER_ID = 'user-owner-1';

/**
 * Ensures initial foundation records (owner user, shop profile, default categories, license, settings)
 * exist in SQLite on first app launch without overwriting existing user data.
 */
export async function ensureInitialFoundationData(db: SQLiteDatabaseLike): Promise<void> {
  const shopRepo = new SqliteShopRepository(db);
  const existingShop = await shopRepo.getActiveShop();
  if (existingShop) {
    return;
  }

  const categoryRepo = new SqliteCategoryRepository(db);
  const licenseRepo = new SqliteLicenseRepository(db);
  const settingsRepo = new SqliteSettingsRepository(db);

  await shopRepo.upsertShop(INITIAL_SHOP, DEFAULT_OWNER_ID);

  for (const cat of INITIAL_CATEGORIES) {
    await categoryRepo.upsert(cat);
  }

  await licenseRepo.upsert(INITIAL_SHOP.id, INITIAL_LICENSE);
  await settingsRepo.setLanguage(INITIAL_SHOP.defaultLanguage);
  await settingsRepo.setBoolean('onboarding_completed', false);
  await settingsRepo.setBoolean('shop_setup_completed', true);
}
