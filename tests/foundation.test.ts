interface NodeSqliteStatement {
  run(...params: Array<string | number | null>): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: Array<string | number | null>): unknown;
  all(...params: Array<string | number | null>): unknown[];
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
}

const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => NodeSqliteDatabase;
};

import type { SQLiteDatabaseLike } from '@/database/client';
import { resetDatabaseForTests, setDatabaseForTests } from '@/database/client';
import { getCurrentSchemaVersion, MIGRATIONS } from '@/database/migrations';
import {
  SqliteCategoryRepository,
  SqliteLicenseRepository,
  SqliteSettingsRepository,
  SqliteShopRepository,
} from '@/database/repositories/sqliteRepositories';
import { ensureInitialFoundationData } from '@/database/seed';
import { bootstrapApp, resetBootstrapForTests } from '@/services/appBootstrap';
import { authService, setSecureStorageForTests } from '@/services/authService';
import { foundationPersistence } from '@/services/foundationPersistence';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { hashSecret, verifySecretHash } from '@/utils/crypto';
import { AppError, err, ok, toAppError } from '@/utils/errors';

function createInMemorySqliteAdapter(): SQLiteDatabaseLike {
  const nativeDb = new DatabaseSync(':memory:');
  return {
    async execAsync(source: string) {
      nativeDb.exec(source);
    },
    async runAsync(source: string, ...params: unknown[]) {
      const stmt = nativeDb.prepare(source);
      const res = stmt.run(...(params as Array<string | number | null>));
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowId: Number(res.lastInsertRowid ?? 0),
      };
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]) {
      const stmt = nativeDb.prepare(source);
      const row = stmt.get(...(params as Array<string | number | null>)) as T | undefined;
      return row ?? null;
    },
    async getAllAsync<T>(source: string, ...params: unknown[]) {
      const stmt = nativeDb.prepare(source);
      return stmt.all(...(params as Array<string | number | null>)) as T[];
    },
    async withTransactionAsync(task: () => Promise<void>) {
      nativeDb.exec('BEGIN');
      try {
        await task();
        nativeDb.exec('COMMIT');
      } catch (error) {
        nativeDb.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

describe('Phase 2: Application Foundation (SQLite, Migrations, Repositories, Secure Auth)', () => {
  beforeEach(() => {
    resetDatabaseForTests();
    resetBootstrapForTests();
    const mem = new Map<string, string>();
    setSecureStorageForTests({
      getItemAsync: async (k) => mem.get(k) ?? null,
      setItemAsync: async (k, v) => {
        mem.set(k, v);
      },
      deleteItemAsync: async (k) => {
        mem.delete(k);
      },
    });
  });

  it('applies all versioned SQLite migrations (17 core tables + app_settings) idempotently', async () => {
    const db = await setDatabaseForTests(createInMemorySqliteAdapter());

    const version = await getCurrentSchemaVersion(db);
    expect(version).toBe(MIGRATIONS[MIGRATIONS.length - 1].version);

    const tables = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name ASC"
    );
    const tableNames = tables.map((t) => t.name);

    for (const required of [
      'users',
      'shops',
      'shop_users',
      'categories',
      'products',
      'customers',
      'suppliers',
      'purchases',
      'purchase_items',
      'sales',
      'sale_items',
      'payments',
      'expenses',
      'stock_movements',
      'sync_outbox',
      'sync_metadata',
      'licenses',
      'app_settings',
      'schema_migrations',
    ]) {
      expect(tableNames).toContain(required);
    }

    // Re-running setDatabaseForTests on same adapter is idempotent
    await setDatabaseForTests(db);
    expect(await getCurrentSchemaVersion(db)).toBe(version);
  });

  it('persists settings, shop profile, categories, and Option C license via repositories', async () => {
    const db = await setDatabaseForTests(createInMemorySqliteAdapter());
    await ensureInitialFoundationData(db);

    const settingsRepo = new SqliteSettingsRepository(db);
    const shopRepo = new SqliteShopRepository(db);
    const categoryRepo = new SqliteCategoryRepository(db);
    const licenseRepo = new SqliteLicenseRepository(db);

    await settingsRepo.setLanguage('am');
    expect(await settingsRepo.getLanguage()).toBe('am');
    await settingsRepo.setBoolean('onboarding_completed', true);
    expect(await settingsRepo.getBoolean('onboarding_completed')).toBe(true);

    const activeShop = await shopRepo.getActiveShop();
    expect(activeShop).not.toBeNull();
    expect(activeShop?.name).toBe('My Shop');

    const categories = await categoryRepo.listByShop(activeShop!.id);
    expect(categories.length).toBeGreaterThanOrEqual(5);

    const license = await licenseRepo.getByShop(activeShop!.id);
    expect(license?.status).toBe('trial');

    await foundationPersistence.saveLicense(
      activeShop!.id,
      {
        ...license!,
        status: 'active',
        activationCode: 'DSB-HARAR-2026-001',
        linkedAccountPhone: '+251911223344',
        activatedAt: new Date().toISOString(),
      },
      'DSB-HARAR-2026-001'
    );

    const updatedLicense = await licenseRepo.getByShop(activeShop!.id);
    expect(updatedLicense?.status).toBe('active');
    expect(updatedLicense?.linkedAccountPhone).toBe('+251911223344');
    expect(updatedLicense?.activationCode).toBe('DSB-HARAR-2026-001');
  });

  it('hashes and verifies PINs and recovery keys securely without plaintext storage', async () => {
    const hash = await hashSecret('4829', 'random-salt');
    expect(hash).not.toBe('4829');
    expect(await verifySecretHash('4829', 'random-salt', hash)).toBe(true);
    expect(await verifySecretHash('0000', 'random-salt', hash)).toBe(false);

    const invalidPin = await authService.setPin('12');
    expect(invalidPin.ok).toBe(false);
    if (!invalidPin.ok) {
      expect(invalidPin.error.code).toBe('VALIDATION_ERROR');
    }

    const setRes = await authService.setPin('5678');
    expect(setRes.ok).toBe(true);
    expect(await authService.hasConfiguredPin()).toBe(true);

    const wrongVerify = await authService.verifyPin('1234');
    expect(wrongVerify.ok).toBe(true);
    if (wrongVerify.ok) expect(wrongVerify.data).toBe(false);

    const okVerify = await authService.verifyPin('5678');
    expect(okVerify.ok).toBe(true);
    if (okVerify.ok) expect(okVerify.data).toBe(true);

    await authService.lockSession();
    const session = await authService.getSessionState();
    expect(session?.unlocked).toBe(false);

    await authService.ensureDemoSecurityInitialized('1234');
    const recRes = await authService.verifyRecoveryKey('harar-2026');
    expect(recRes.ok).toBe(true);
    if (recRes.ok) expect(recRes.data).toBe(true);
  });

  it('bootstraps app state from SQLite + SecureStore cleanly', async () => {
    await setDatabaseForTests(createInMemorySqliteAdapter());
    const snapshot = await bootstrapApp();

    expect(snapshot.hasPinConfigured).toBe(false);
    expect(snapshot.hasCompletedShopSetup).toBe(false);
    expect(snapshot.shop.name).toBe('My Shop');
    expect(snapshot.license.status).toBe('trial');
    expect(usePrototypeStore.getState().shop.id).toBe(snapshot.shop.id);
  });

  it('normalizes Result and AppError consistently', () => {
    const success = ok(42);
    expect(success.ok).toBe(true);

    const failure = err('INSUFFICIENT_STOCK', 'Not enough stock');
    expect(failure.ok).toBe(false);

    const normalized = toAppError(new Error('SQLITE_CONSTRAINT'), 'DATABASE_ERROR');
    expect(normalized).toBeInstanceOf(AppError);
    expect(normalized.code).toBe('DATABASE_ERROR');
    expect(normalized.message).toBe('SQLITE_CONSTRAINT');
  });

  it('isolates paid status per business while sharing the 15-day trial window across businesses', async () => {
    await setDatabaseForTests(createInMemorySqliteAdapter());
    const snapshot = await bootstrapApp();
    const store = usePrototypeStore.getState();
    const initialTrialEndsAt = store.license.trialEndsAt;

    // Activate Shop 1
    expect(store.activateLicense('DSB-TEST-2026-001', '+251911000001')).toBe(true);
    expect(usePrototypeStore.getState().license.status).toBe('active');

    // Creating Business 2 must share the existing account/device trialEndsAt (cannot reset 15 days)
    const shop2 = usePrototypeStore.getState().createBusiness({
      name: 'Second Branch',
      ownerName: 'Owner',
      businessType: 'general_grocery',
    });
    expect(usePrototypeStore.getState().license.status).toBe('trial');
    expect(usePrototypeStore.getState().license.trialEndsAt).toBe(initialTrialEndsAt);
    expect(usePrototypeStore.getState().freeUsesUsed).toBe(0);

    // Switching back to Shop 1 restores its active license
    usePrototypeStore.getState().switchShop(snapshot.shop.id);
    expect(usePrototypeStore.getState().license.status).toBe('active');

    // Switching to Shop 2 restores its trial license
    usePrototypeStore.getState().switchShop(shop2.id);
    expect(usePrototypeStore.getState().license.status).toBe('trial');
    expect(usePrototypeStore.getState().license.trialEndsAt).toBe(initialTrialEndsAt);
  });

  it('preserves legacy 30-day trialEndsAt and enforces persisted last_seen_timestamp clock guard', async () => {
    const db = await setDatabaseForTests(createInMemorySqliteAdapter());
    const legacyEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const shopRepo = new SqliteShopRepository(db);
    await shopRepo.upsertShop(
      {
        id: 'shop-legacy',
        name: 'Legacy Shop',
        ownerName: 'Owner',
        businessType: 'general_grocery',
        currency: 'ETB',
        defaultLanguage: 'en',
        createdAt: new Date().toISOString(),
      },
      'user-owner-1'
    );
    const licenseRepo = new SqliteLicenseRepository(db);
    await licenseRepo.upsert('shop-legacy', {
      status: 'trial',
      trialEndsAt: legacyEndsAt,
      deviceId: 'DEV-LEGACY',
      feeAmount: 200,
      currency: 'ETB',
    });

    // Legacy 30-day trialEndsAt must NOT be shortened on bootstrap
    resetBootstrapForTests();
    const legacySnap = await bootstrapApp();
    expect(legacySnap.license.status).toBe('trial');
    expect(legacySnap.license.trialEndsAt).toBe(legacyEndsAt);

    // Simulating clock rollback: persisted last_seen_timestamp is past trialEndsAt
    const settingsRepo = new SqliteSettingsRepository(db);
    await settingsRepo.set(
      'last_seen_timestamp',
      String(Date.parse(legacyEndsAt) + 60 * 60 * 1000)
    );
    resetBootstrapForTests();
    const expiredSnap = await bootstrapApp();
    expect(expiredSnap.license.status).toBe('free_basic');
    expect(usePrototypeStore.getState().lastSeenTimestamp).toBeGreaterThanOrEqual(
      Date.parse(legacyEndsAt)
    );
  });
});
