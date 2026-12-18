import { Platform } from 'react-native';

import { APP_CONFIG } from '@/constants/config';
import { INITIAL_SHOP } from '@/data/mockData';
import { getDatabase } from '@/database/client';
import {
  SqliteCustomerRepository,
  SqliteExpenseRepository,
  SqlitePaymentRepository,
  SqliteProductExtensionRepository,
  SqliteProductRepository,
  SqlitePurchaseRepository,
  SqliteSaleRepository,
  SqliteStockMovementRepository,
  SqliteSupplierRepository,
  SqliteSyncOutboxRepository,
} from '@/database/repositories/businessRepositories';
import {
  SqliteCategoryRepository,
  SqliteLicenseRepository,
  SqliteSettingsRepository,
  SqliteShopRepository,
} from '@/database/repositories/sqliteRepositories';
import { SqliteSyncRepository } from '@/database/repositories/syncRepositories';
import { ensureInitialFoundationData } from '@/database/seed';
import { changeAppLanguage } from '@/i18n';
import { authService } from '@/services/authService';
import {
  setRemoteLicenseConfigListener,
  syncRemoteAppConfigInBackground,
  syncRemotePaymentStatusInBackground,
} from '@/services/manualPaymentService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { LanguageCode, LicenseInfo, RemoteLicenseConfig, ShopProfile } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import { generateId } from '@/utils/crypto';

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
 * Initializes Phase 2 & 3 SQLite foundation and business state, hydrating the Zustand store.
 */
export async function bootstrapApp(): Promise<BootstrapSnapshot> {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    const db = await getDatabase();
    await ensureInitialFoundationData(db);

    const settingsRepo = new SqliteSettingsRepository(db);
    const shopRepo = new SqliteShopRepository(db);
    const categoryRepo = new SqliteCategoryRepository(db);
    const licenseRepo = new SqliteLicenseRepository(db);
    const productRepo = new SqliteProductRepository(db);
    const customerRepo = new SqliteCustomerRepository(db);
    const supplierRepo = new SqliteSupplierRepository(db);
    const saleRepo = new SqliteSaleRepository(db);
    const purchaseRepo = new SqlitePurchaseRepository(db);
    const paymentRepo = new SqlitePaymentRepository(db);
    const expenseRepo = new SqliteExpenseRepository(db);
    const movementRepo = new SqliteStockMovementRepository(db);
    const outboxRepo = new SqliteSyncOutboxRepository(db);
    const syncRepo = new SqliteSyncRepository(db);

    const [
      hasCompletedOnboarding,
      hasCompletedShopSetup,
      language,
      lastBackupAt,
      freeUsesRaw,
      shop,
      hasPinConfigured,
      session,
    ] = await Promise.all([
      settingsRepo.getBoolean('onboarding_completed', false),
      settingsRepo.getBoolean('shop_setup_completed', false),
      settingsRepo.getLanguage('om'),
      settingsRepo.get('last_backup_at'),
      settingsRepo.get('free_uses_used'),
      shopRepo.getActiveShop(),
      authService.hasConfiguredPin(),
      authService.getSessionState(),
    ]);
    const activeShop = shop ?? INITIAL_SHOP;
    const [shopFreeUsesRaw, shopLastBackupRaw] = await Promise.all([
      settingsRepo.get(`free_uses_used_${activeShop.id}`),
      settingsRepo.get(`last_backup_at_${activeShop.id}`),
    ]);
    const effectiveLastBackupAt =
      shopLastBackupRaw !== null ? shopLastBackupRaw : lastBackupAt;
    const freeUsesUsed = Math.max(
      0,
      Number.parseInt(shopFreeUsesRaw ?? freeUsesRaw ?? '0', 10) || 0
    );

    const extRepo = new SqliteProductExtensionRepository(db);
    const allShops = await shopRepo.listShops();

    const shopLicenseEntries = await Promise.all(
      allShops.map(async (s) => {
        const [lic, rawUses] = await Promise.all([
          licenseRepo.getByShop(s.id),
          settingsRepo.get(`free_uses_used_${s.id}`),
        ]);
        const uses = Math.max(0, Number.parseInt(rawUses ?? (s.id === activeShop.id ? freeUsesRaw ?? '0' : '0'), 10) || 0);
        return { shopId: s.id, license: lic, freeUses: uses };
      })
    );
    const licensesByShop: Record<string, LicenseInfo> = {};
    const freeUsesByShop: Record<string, number> = {};
    for (const entry of shopLicenseEntries) {
      if (entry.license) licensesByShop[entry.shopId] = entry.license;
      freeUsesByShop[entry.shopId] = entry.freeUses;
    }
    const [
      categories,
      license,
      products,
      productVariants,
      productUnits,
      productSerials,
      customerPrices,
      customers,
      suppliers,
      sales,
      purchases,
      payments,
      expenses,
      stockMovements,
      pendingSyncCount,
      syncMeta,
    ] = await Promise.all([
      categoryRepo.listByShop(activeShop.id),
      licenseRepo.getByShop(activeShop.id),
      productRepo.listByShop(activeShop.id, true),
      extRepo.listVariantsByShop(activeShop.id),
      extRepo.listUnitsByShop(activeShop.id),
      extRepo.listSerialsByShop(activeShop.id),
      extRepo.listCustomerPricesByShop(activeShop.id),
      customerRepo.listByShop(activeShop.id),
      supplierRepo.listByShop(activeShop.id),
      saleRepo.listByShop(activeShop.id),
      purchaseRepo.listByShop(activeShop.id),
      paymentRepo.listByShop(activeShop.id),
      expenseRepo.listByShop(activeShop.id),
      movementRepo.listByShop(activeShop.id),
      outboxRepo.countPending(activeShop.id),
      syncRepo.getMetadata(activeShop.id),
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
      shops: allShops.length > 0 ? allShops : [activeShop],
      categories: categories.length > 0 ? categories : undefined,
      license: snapshot.license,
      licensesByShop,
      products,
      productVariants,
      productUnits,
      productSerials,
      customerPrices,
      customers,
      suppliers,
      sales,
      purchases,
      payments,
      expenses,
      stockMovements,
      pendingSyncCount,
      lastBackupAt:
        effectiveLastBackupAt && effectiveLastBackupAt.trim() ? effectiveLastBackupAt : undefined,
      lastSyncAt: syncMeta.lastSyncAt ?? undefined,
      freeUsesUsed,
      freeUsesByShop,
      remoteLicenseConfig: await (async () => {
        try {
          const raw = await settingsRepo.get('remote_license_config');
          return raw ? (JSON.parse(raw) as RemoteLicenseConfig) : undefined;
        } catch {
          return undefined;
        }
      })(),
    });

    setRemoteLicenseConfigListener((cfg) => {
      usePrototypeStore.getState().updateRemoteLicenseConfig(cfg);
    });

    // Non-blocking background sync so admin-configured limits & approved payments update on startup
    void syncRemoteAppConfigInBackground();
    void syncRemotePaymentStatusInBackground((remote) => {
      usePrototypeStore
        .getState()
        .syncRemoteLicenseStatus(remote.subscriptionStatus, remote.subscriptionFee, remote.currency);
    }, undefined, activeShop.id);

    // Silent one-time install ping (invisible to user, non-blocking)
    if (process.env.NODE_ENV !== 'test') {
      void (async () => {
        try {
          const alreadySent = await settingsRepo.getBoolean('install_ping_sent', false);
          if (alreadySent) return;
          let deviceId = await settingsRepo.get('install_device_id');
          if (!deviceId) {
            deviceId = generateId();
            await settingsRepo.set('install_device_id', deviceId);
          }
          const res = await fetch(`${APP_CONFIG.api.baseUrl}/telemetry/install`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              deviceId,
              platform: Platform.OS,
              appVersion: APP_CONFIG.version,
            }),
          });
          if (res.ok) {
            await settingsRepo.setBoolean('install_ping_sent', true);
          }
        } catch {
          // Silent fallback when offline
        }
      })();
    }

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
