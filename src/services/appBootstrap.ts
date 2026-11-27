import { INITIAL_SHOP } from '@/data/mockData';
import { getDatabase } from '@/database/client';
import {
  SqliteCategoryRepository,
  SqliteLicenseRepository,
  SqliteSettingsRepository,
  SqliteShopRepository,
} from '@/database/repositories/sqliteRepositories';
import { ensureInitialFoundationData } from '@/database/seed';
import { changeAppLanguage } from '@/i18n';
import { authService } from '@/services/authService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { LanguageCode, LicenseInfo, ShopProfile } from '@/types/domain';
import { toAppError } from '@/utils/errors';

export interface BootstrapSnapshot {
  hasCompletedOnboarding: boolean;
  hasCompletedShopSetup: boolean;
  hasPinConfigured: boolean;
  isAuthenticated: boolean;
  language: LanguageCode;
  shop: ShopProfile;
  license: LicenseInfo;
}

let bootstrapPromise: Promise<BootstrapSnapshot> | null = null;

/**
 * Initializes Phase 2 foundation services (SQLite migrations, initial seed, SecureStore PIN/session)
 * and hydrates application state.
 */
export async function bootstrapApp(): Promise<BootstrapSnapshot> {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    const db = await getDatabase();
    await ensureInitialFoundationData(db);
    await authService.ensureDemoSecurityInitialized('1234');

    const settingsRepo = new SqliteSettingsRepository(db);
    const shopRepo = new SqliteShopRepository(db);
    const categoryRepo = new SqliteCategoryRepository(db);
    const licenseRepo = new SqliteLicenseRepository(db);

    const [
      hasCompletedOnboarding,
      hasCompletedShopSetup,
      language,
      shop,
      hasPinConfigured,
      session,
    ] = await Promise.all([
      settingsRepo.getBoolean('onboarding_completed', false),
      settingsRepo.getBoolean('shop_setup_completed', true),
      settingsRepo.getLanguage('om'),
      shopRepo.getActiveShop(),
      authService.hasConfiguredPin(),
      authService.getSessionState(),
    ]);

    const activeShop = shop ?? INITIAL_SHOP;
    const [categories, license] = await Promise.all([
      categoryRepo.listByShop(activeShop.id),
      licenseRepo.getByShop(activeShop.id),
    ]);

    await changeAppLanguage(language);

    const snapshot: BootstrapSnapshot = {
      hasCompletedOnboarding,
      hasCompletedShopSetup,
      hasPinConfigured,
      isAuthenticated: Boolean(session?.unlocked),
      language,
      shop: activeShop,
      license: license ?? usePrototypeStore.getState().license,
    };

    usePrototypeStore.getState().hydrateFoundationState({
      hasCompletedOnboarding: snapshot.hasCompletedOnboarding,
      hasCompletedShopSetup: snapshot.hasCompletedShopSetup,
      hasPinConfigured: snapshot.hasPinConfigured,
      isAuthenticated: snapshot.isAuthenticated,
      language: snapshot.language,
      shop: snapshot.shop,
      categories: categories.length > 0 ? categories : undefined,
      license: snapshot.license,
    });

    return snapshot;
  })().catch((error) => {
    bootstrapPromise = null;
    throw toAppError(error, 'DATABASE_ERROR');
  });

  return bootstrapPromise;
}

export function resetBootstrapForTests(): void {
  bootstrapPromise = null;
}
