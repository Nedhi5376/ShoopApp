import { enqueueDatabaseTask, getDatabase, isDatabaseInitialized } from '@/database/client';
import {
  SqliteLicenseRepository,
  SqliteSettingsRepository,
  SqliteShopRepository,
} from '@/database/repositories/sqliteRepositories';
import { DEFAULT_OWNER_ID } from '@/database/seed';
import type { ThemeMode } from '@/constants/theme';
import type { LanguageCode, LicenseInfo, RemoteLicenseConfig, ShopProfile } from '@/types/domain';
import { generateSalt, hashSecret } from '@/utils/crypto';

/**
 * Persists Phase 2 foundation updates sequentially to SQLite whenever the database is initialized.
 */
export const foundationPersistence = {
  saveLanguage(language: LanguageCode): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteSettingsRepository(db).setLanguage(language);
    });
  },

  saveThemeMode(mode: ThemeMode): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteSettingsRepository(db).set('theme_mode', mode);
    });
  },

  saveOnboardingCompleted(completed: boolean): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteSettingsRepository(db).setBoolean('onboarding_completed', completed);
    });
  },

  saveLastBackupAt(isoDate: string | null, shopId?: string): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      const key = shopId ? `last_backup_at_${shopId}` : 'last_backup_at';
      await new SqliteSettingsRepository(db).set(key, isoDate ?? '');
    });
  },

  saveFreeUsesUsed(count: number, shopId?: string): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      const key = shopId ? `free_uses_used_${shopId}` : 'free_uses_used';
      await new SqliteSettingsRepository(db).set(key, String(Math.max(0, count)));
    });
  },

  saveLastSeenTimestamp(timestampMs: number): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteSettingsRepository(db).set(
        'last_seen_timestamp',
        String(Math.floor(Math.max(0, timestampMs)))
      );
    });
  },

  saveSharedTrialEndsAt(isoDate: string): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteSettingsRepository(db).set('shared_trial_ends_at', isoDate);
    });
  },

  saveShopProfile(shop: ShopProfile, markSetupCompleted = true): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteShopRepository(db).upsertShop(shop, DEFAULT_OWNER_ID);
      if (markSetupCompleted) {
        await new SqliteSettingsRepository(db).setBoolean('shop_setup_completed', true);
      }
    });
  },

  saveLicense(shopId: string, license: LicenseInfo, rawCode?: string): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      let codeHash: string | undefined;
      if (rawCode) {
        const salt = generateSalt();
        codeHash = await hashSecret(rawCode.trim().toUpperCase(), salt);
      }
      await new SqliteLicenseRepository(db).upsert(shopId, license, codeHash);
    });
  },

  saveRemoteLicenseConfig(config: RemoteLicenseConfig): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteSettingsRepository(db).set('remote_license_config', JSON.stringify(config));
    });
  },
};
