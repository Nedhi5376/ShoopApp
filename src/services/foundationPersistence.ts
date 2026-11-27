import { getDatabase, isDatabaseInitialized } from '@/database/client';
import {
  SqliteLicenseRepository,
  SqliteSettingsRepository,
  SqliteShopRepository,
} from '@/database/repositories/sqliteRepositories';
import { DEFAULT_OWNER_ID } from '@/database/seed';
import type { LanguageCode, LicenseInfo, ShopProfile } from '@/types/domain';
import { generateSalt, hashSecret } from '@/utils/crypto';

/**
 * Persists Phase 2 foundation updates (language, onboarding, shop profile, license)
 * to SQLite whenever the database has been initialized.
 */
export const foundationPersistence = {
  async saveLanguage(language: LanguageCode): Promise<void> {
    if (!isDatabaseInitialized()) return;
    const db = await getDatabase();
    await new SqliteSettingsRepository(db).setLanguage(language);
  },

  async saveOnboardingCompleted(completed: boolean): Promise<void> {
    if (!isDatabaseInitialized()) return;
    const db = await getDatabase();
    await new SqliteSettingsRepository(db).setBoolean('onboarding_completed', completed);
  },

  async saveShopProfile(shop: ShopProfile, markSetupCompleted = true): Promise<void> {
    if (!isDatabaseInitialized()) return;
    const db = await getDatabase();
    await new SqliteShopRepository(db).upsertShop(shop, DEFAULT_OWNER_ID);
    if (markSetupCompleted) {
      await new SqliteSettingsRepository(db).setBoolean('shop_setup_completed', true);
    }
  },

  async saveLicense(shopId: string, license: LicenseInfo, rawCode?: string): Promise<void> {
    if (!isDatabaseInitialized()) return;
    const db = await getDatabase();
    let codeHash: string | undefined;
    if (rawCode) {
      const salt = generateSalt();
      codeHash = await hashSecret(rawCode.trim().toUpperCase(), salt);
    }
    await new SqliteLicenseRepository(db).upsert(shopId, license, codeHash);
  },
};
