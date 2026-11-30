import type { SQLiteDatabaseLike } from '@/database/client';
import { resetDatabaseForTests, setDatabaseForTests } from '@/database/client';
import {
  replaceShopBusinessDataInTransaction,
  SqliteProductRepository,
} from '@/database/repositories/businessRepositories';
import { SqliteShopRepository } from '@/database/repositories/sqliteRepositories';
import { ensureInitialFoundationData } from '@/database/seed';
import {
  INITIAL_CATEGORIES,
  INITIAL_CUSTOMERS,
  INITIAL_EXPENSES,
  INITIAL_PAYMENTS,
  INITIAL_PRODUCTS,
  INITIAL_PURCHASES,
  INITIAL_SALES,
  INITIAL_SHOP,
  INITIAL_STOCK_MOVEMENTS,
  INITIAL_SUPPLIERS,
} from '@/data/mockData';
import {
  createBackupSnapshot,
  validateBackupJson,
} from '@/services/backupService';
import {
  googleDriveBackupService,
  resetGoogleDriveSessionForTests,
} from '@/services/googleDriveBackupService';
import {
  formatReportShareText,
  generateFinancialReport,
} from '@/services/reportService';

describe('Phase 4: Financial Reports & Checksummed Backup Engine', () => {
  it('computes accurate cash flow, gross margin, top products, and expense breakdown', () => {
    const report = generateFinancialReport({
      range: 'all',
      sales: INITIAL_SALES,
      purchases: INITIAL_PURCHASES,
      expenses: INITIAL_EXPENSES,
      payments: INITIAL_PAYMENTS,
      products: INITIAL_PRODUCTS,
      customers: INITIAL_CUSTOMERS,
      suppliers: INITIAL_SUPPLIERS,
    });

    expect(report.revenue).toBe(6105);
    expect(report.cogs).toBe(5208);
    expect(report.grossProfit).toBe(897);
    expect(report.grossMarginPct).toBeCloseTo(14.69, 2);
    expect(report.totalExpenses).toBe(5170);
    expect(report.netProfit).toBe(-4273);
    // Cash collected: paidAtSale (855 + 950 + 1000 + 900) + inbound payment (600) = 4305
    expect(report.cashCollected).toBe(4305);
    // Cash paid out: purchases paid (7200 + 5000) + outbound payment (1500) + expenses (5170) = 18870
    expect(report.cashPaidOut).toBe(18870);
    expect(report.topProducts.length).toBeGreaterThan(0);
    expect(report.expenseBreakdown.length).toBeGreaterThan(0);

    const shareText = formatReportShareText(report, INITIAL_SHOP.name, INITIAL_SHOP.currency);
    expect(shareText).toContain(INITIAL_SHOP.name);
    expect(shareText).toContain('6,105 ETB');
  });

  it('creates v2 checksummed backup snapshots and detects tampered or malformed backups', () => {
    const snapshot = createBackupSnapshot({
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

    const valid = validateBackupJson(snapshot.json);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.checksumVerified).toBe(true);
      expect(valid.data.shopName).toBe(INITIAL_SHOP.name);
      expect(valid.data.recordCount).toBe(snapshot.recordCount);
    }

    // Tamper with a single character in shop name inside JSON
    const tamperedJson = snapshot.json.replace('Baraka General Store', 'Tampered Store');
    const tamperedResult = validateBackupJson(tamperedJson);
    expect(tamperedResult.ok).toBe(false);

    // Malformed JSON
    expect(validateBackupJson('not-json').ok).toBe(false);

    // Legacy v1 compatibility
    const legacyV1 = JSON.stringify({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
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
    const legacyValid = validateBackupJson(legacyV1);
    expect(legacyValid.ok).toBe(true);
    if (legacyValid.ok) {
      expect(legacyValid.data.checksumVerified).toBe(false);
    }
  });

  it('restores a backup from another phone (different shop.id) into SQLite with foreign keys enabled', async () => {
    const { DatabaseSync } = require('node:sqlite') as {
      DatabaseSync: new (path: string) => {
        exec(sql: string): void;
        prepare(sql: string): {
          run(...params: Array<string | number | null>): { changes: number; lastInsertRowid: number };
          get(...params: Array<string | number | null>): unknown;
          all(...params: Array<string | number | null>): unknown[];
        };
      };
    };
    const nativeDb = new DatabaseSync(':memory:');
    const db: SQLiteDatabaseLike = {
      async execAsync(source) {
        nativeDb.exec(source);
      },
      async runAsync(source, ...params) {
        const res = nativeDb.prepare(source).run(...(params as Array<string | number | null>));
        return { changes: Number(res.changes ?? 0), lastInsertRowId: Number(res.lastInsertRowid ?? 0) };
      },
      async getFirstAsync<T>(source: string, ...params: unknown[]) {
        const row = nativeDb.prepare(source).get(...(params as Array<string | number | null>)) as T | undefined;
        return row ?? null;
      },
      async getAllAsync<T>(source: string, ...params: unknown[]) {
        return nativeDb.prepare(source).all(...(params as Array<string | number | null>)) as T[];
      },
      async withTransactionAsync(task) {
        nativeDb.exec('BEGIN');
        try {
          await task();
          nativeDb.exec('COMMIT');
        } catch (err) {
          nativeDb.exec('ROLLBACK');
          throw err;
        }
      },
    };

    await setDatabaseForTests(db);
    await ensureInitialFoundationData(db);

    const otherPhoneShopId = 'shop-other-phone-999';
    const snapshot = createBackupSnapshot({
      shop: {
        ...INITIAL_SHOP,
        id: otherPhoneShopId,
        name: 'Restored Harar Market',
        createdAt: new Date(Date.now() + 86400000).toISOString(),
      },
      categories: INITIAL_CATEGORIES.map((c) => ({ ...c, shopId: otherPhoneShopId })),
      products: INITIAL_PRODUCTS.map((p) => ({ ...p, shopId: otherPhoneShopId })),
      customers: INITIAL_CUSTOMERS.map((c) => ({ ...c, shopId: otherPhoneShopId })),
      suppliers: INITIAL_SUPPLIERS.map((s) => ({ ...s, shopId: otherPhoneShopId })),
      sales: INITIAL_SALES.map((s) => ({ ...s, shopId: otherPhoneShopId })),
      purchases: INITIAL_PURCHASES.map((p) => ({ ...p, shopId: otherPhoneShopId })),
      payments: INITIAL_PAYMENTS.map((p) => ({ ...p, shopId: otherPhoneShopId })),
      expenses: INITIAL_EXPENSES.map((e) => ({ ...e, shopId: otherPhoneShopId })),
      stockMovements: INITIAL_STOCK_MOVEMENTS.map((m) => ({ ...m, shopId: otherPhoneShopId })),
    });

    const parsed = validateBackupJson(snapshot.json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      await replaceShopBusinessDataInTransaction(db, parsed.data.data);
    }

    const activeShop = await new SqliteShopRepository(db).getActiveShop();
    expect(activeShop?.id).toBe(otherPhoneShopId);
    expect(activeShop?.name).toBe('Restored Harar Market');

    const restoredProducts = await new SqliteProductRepository(db).listByShop(otherPhoneShopId, true);
    expect(restoredProducts.length).toBe(INITIAL_PRODUCTS.length);

    resetDatabaseForTests();
  });

  it('uploads, updates, downloads, and clears session on 401 in googleDriveBackupService', async () => {
    resetGoogleDriveSessionForTests();
    await googleDriveBackupService.saveSession({
      accessToken: 'gd-token',
      email: 'shop@gmail.com',
    });

    const mockFetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/drive/v3/files?spaces=appDataFolder')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ files: [] }),
        } as unknown as Response;
      }
      if (url.includes('/upload/drive/v3/files?uploadType=multipart')) {
        expect(init?.method).toBe('POST');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'drive-file-1',
            name: 'digital-shop-book-backup.json',
            modifiedTime: '2026-11-30T12:00:00.000Z',
          }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
    }) as unknown as typeof fetch;

    const uploadRes = await googleDriveBackupService.uploadBackup('gd-token', '{"ok":true}', mockFetch);
    expect(uploadRes.ok).toBe(true);
    if (uploadRes.ok) {
      expect(uploadRes.data.id).toBe('drive-file-1');
    }

    const savedSession = await googleDriveBackupService.getSession();
    expect(savedSession?.lastFileId).toBe('drive-file-1');

    // Download backup when found
    const downloadFetch = jest.fn(async (url: string) => {
      if (url.includes('/drive/v3/files?spaces=appDataFolder')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            files: [{ id: 'drive-file-1', name: 'digital-shop-book-backup.json' }],
          }),
        } as unknown as Response;
      }
      if (url.includes('/drive/v3/files/drive-file-1?alt=media')) {
        return {
          ok: true,
          status: 200,
          text: async () => '{"restored":true}',
        } as unknown as Response;
      }
      return { ok: false, status: 404 } as unknown as Response;
    }) as unknown as typeof fetch;

    const dlRes = await googleDriveBackupService.downloadLatestBackup('gd-token', downloadFetch);
    expect(dlRes.ok).toBe(true);
    if (dlRes.ok) {
      expect(dlRes.data.content).toBe('{"restored":true}');
    }

    // 401 clears stored session
    const expiredFetch = jest.fn(async () => ({ ok: false, status: 401 })) as unknown as typeof fetch;
    const expiredRes = await googleDriveBackupService.findLatestBackup('gd-token', expiredFetch);
    expect(expiredRes.ok).toBe(false);
    expect(await googleDriveBackupService.getSession()).toBeNull();
  });
});
