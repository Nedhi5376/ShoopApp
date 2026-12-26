import {
  flushDatabaseQueue,
  resetDatabaseForTests,
  setDatabaseForTests,
  type SQLiteDatabaseLike,
} from '@/database/client';
import {
  SqliteCustomerRepository,
  SqliteExpenseRepository,
  SqlitePaymentRepository,
  SqliteProductRepository,
  SqlitePurchaseRepository,
  SqliteSaleRepository,
  SqliteStockMovementRepository,
  SqliteSupplierRepository,
  SqliteSyncOutboxRepository,
} from '@/database/repositories/businessRepositories';
import { ensureInitialFoundationData } from '@/database/seed';
import { bootstrapApp, resetBootstrapForTests } from '@/services/appBootstrap';
import { setSecureStorageForTests } from '@/services/authService';
import {
  DAY_MS,
  canCreateCustomer,
  canCreateProduct,
  canPerformFreeAction,
  getEffectiveNowMs,
  getRemainingTrialDays,
  isPremiumOrTrial,
  isTrialExpired,
  resolveSharedTrialEndsAt,
} from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { LicenseInfo } from '@/types/domain';
import {
  calculateCustomerDebt,
  calculateSupplierPayable,
  getCustomerSaleUnpaidBalances,
  getPurchaseUnpaidBalances,
} from '@/utils/format';

interface NodeSqliteStatement {
  run(...params: Array<string | number | null>): {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  };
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

describe('Phase 3: Core Business Modules (SQLite Transactions, Ledger & Option C Limits)', () => {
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

  it('persists products, customers, suppliers, sales, purchases, payments, and expenses atomically to SQLite', async () => {
    const db = await setDatabaseForTests(createInMemorySqliteAdapter());
    await ensureInitialFoundationData(db);
    await bootstrapApp();

    const store = usePrototypeStore.getState();
    const shopId = store.shop.id;

    // 1. Add new product with opening stock
    const createdProd = store.upsertProduct({
      categoryId: store.categories[0].id,
      name: 'Teff Flour (10kg)',
      buyingPrice: 950,
      sellingPrice: 1120,
      unit: 'bag',
      currentStock: 10,
      minimumStock: 2,
    });

    // 2. Add customer & supplier
    const cust = store.addCustomer({ name: 'Fatuma Ali', phone: '+251911000111' });
    const sup = store.addSupplier({ name: 'Oromia Grain Mill', phone: '+251922000222' });

    // 3. Record purchase (+5 stock, updated buyingPrice 980, partial payment 2000 of 4900)
    store.recordPurchase({
      supplierId: sup.id,
      items: [{ product: createdProd, quantity: 5, unitCost: 980 }],
      discount: 0,
      paidAmount: 2000,
    });

    // 4. Record credit sale (-3 stock, paid 1000 of 3360)
    const afterPurchaseProd = usePrototypeStore
      .getState()
      .products.find((p) => p.id === createdProd.id)!;
    store.recordSale({
      customerId: cust.id,
      items: [{ product: afterPurchaseProd, quantity: 3 }],
      discount: 0,
      paidAmount: 1000,
      paymentMethod: 'credit',
    });

    // 5. Record customer payment (+1000) & supplier payment (+1500) & expense
    store.recordPayment({
      counterpartyType: 'customer',
      counterpartyId: cust.id,
      amount: 1000,
      paymentMethod: 'cash',
      notes: 'Partial repayment',
    });
    store.recordPayment({
      counterpartyType: 'supplier',
      counterpartyId: sup.id,
      amount: 1500,
      paymentMethod: 'bank_transfer',
    });
    store.addExpense({
      category: 'electricity',
      title: 'Shop Electricity Bill',
      amount: 450,
      expenseDate: new Date().toISOString(),
    });

    // Wait deterministically for serialized SQLite queue to finish
    await flushDatabaseQueue();

    // Verify directly from SQLite repositories (not memory!)
    const prodRepo = new SqliteProductRepository(db);
    const custRepo = new SqliteCustomerRepository(db);
    const supRepo = new SqliteSupplierRepository(db);
    const saleRepo = new SqliteSaleRepository(db);
    const purRepo = new SqlitePurchaseRepository(db);
    const payRepo = new SqlitePaymentRepository(db);
    const expRepo = new SqliteExpenseRepository(db);
    const movRepo = new SqliteStockMovementRepository(db);
    const outboxRepo = new SqliteSyncOutboxRepository(db);

    const dbProd = await prodRepo.getById(createdProd.id);
    expect(dbProd?.currentStock).toBe(12); // 10 opening + 5 purchase - 3 sale
    expect(dbProd?.buyingPrice).toBe(960); // weighted average cost

    expect((await custRepo.getById(cust.id))?.name).toBe('Fatuma Ali');
    expect((await supRepo.getById(sup.id))?.name).toBe('Oromia Grain Mill');

    const dbSales = await saleRepo.listByShop(shopId);
    const dbPurchases = await purRepo.listByShop(shopId);
    const dbPayments = await payRepo.listByShop(shopId);
    const dbExpenses = await expRepo.listByShop(shopId);
    const dbMovements = await movRepo.listByShop(shopId);

    // Derived ledger debts from persisted SQLite records
    expect(calculateCustomerDebt(cust.id, dbSales, dbPayments)).toBe(1360); // 3360 - 1000 - 1000
    expect(calculateSupplierPayable(sup.id, dbPurchases, dbPayments)).toBe(1400); // 4900 - 2000 - 1500
    expect(dbExpenses.some((e) => e.title === 'Shop Electricity Bill')).toBe(true);
    expect(dbMovements.filter((m) => m.productId === createdProd.id).length).toBe(3); // opening, purchase, sale
    expect(await outboxRepo.countPending(shopId)).toBeGreaterThanOrEqual(8);
  });

  it('enforces 15-day time-based free trial with strict read-only expiry and clock-rollback guard', () => {
    const now = Date.parse('2026-06-01T12:00:00.000Z');
    const activeTrial: LicenseInfo = {
      status: 'trial',
      trialEndsAt: new Date(now + 15 * DAY_MS).toISOString(),
      deviceId: 'DEV-1',
      feeAmount: 200,
      currency: 'ETB',
    };
    const expiredTrial: LicenseInfo = {
      ...activeTrial,
      trialEndsAt: new Date(now - 1000).toISOString(),
    };
    const paidLicense: LicenseInfo = {
      ...expiredTrial,
      status: 'active',
    };

    // During 15-day trial: full access
    expect(getRemainingTrialDays(activeTrial, now)).toBe(15);
    expect(isTrialExpired(activeTrial, now)).toBe(false);
    expect(isPremiumOrTrial(activeTrial, now)).toBe(true);
    expect(canPerformFreeAction(activeTrial, now, 15).ok).toBe(true);
    expect(canCreateProduct(activeTrial, 200, now, 15).ok).toBe(true);
    expect(canCreateCustomer(activeTrial, 200, now, 15).ok).toBe(true);

    // Exact day-15 expiration boundary: 1ms before expiry is active, at expiry is expired
    expect(getRemainingTrialDays(activeTrial, now + 15 * DAY_MS - 1)).toBe(1);
    expect(isTrialExpired(activeTrial, now + 15 * DAY_MS - 1)).toBe(false);
    expect(canPerformFreeAction(activeTrial, now + 15 * DAY_MS - 1, 15).ok).toBe(true);

    expect(getRemainingTrialDays(activeTrial, now + 15 * DAY_MS)).toBe(0);
    expect(isTrialExpired(activeTrial, now + 15 * DAY_MS)).toBe(true);
    expect(canPerformFreeAction(activeTrial, now + 15 * DAY_MS, 15).ok).toBe(false);

    // After 15 days: strict read-only (LICENSE_LIMIT)
    expect(getRemainingTrialDays(expiredTrial, now)).toBe(0);
    expect(isTrialExpired(expiredTrial, now)).toBe(true);
    expect(isPremiumOrTrial(expiredTrial, now)).toBe(false);
    const blocked = canPerformFreeAction(expiredTrial, now, 15);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.code).toBe('LICENSE_LIMIT');
    expect(canCreateProduct(expiredTrial, 0, now, 15).ok).toBe(false);
    expect(canCreateCustomer(expiredTrial, 0, now, 15).ok).toBe(false);

    // Offline clock rollback protection (cannot rewind device clock before lastSeenTimestamp)
    const rolledBackNow = getEffectiveNowMs(now + 20 * DAY_MS, now);
    expect(rolledBackNow).toBe(now + 20 * DAY_MS);
    expect(canPerformFreeAction(activeTrial, rolledBackNow, 15).ok).toBe(false);

    // Preserve existing legacy users' trialEndsAt (do NOT retroactively shorten 30-day trials)
    const legacy30Day = new Date(now + 30 * DAY_MS).toISOString();
    expect(resolveSharedTrialEndsAt([legacy30Day], 15, now)).toBe(legacy30Day);
    // New users without an existing trialEndsAt receive 15 days
    expect(resolveSharedTrialEndsAt([undefined], 15, now)).toBe(
      new Date(now + 15 * DAY_MS).toISOString()
    );

    // Paid active license: unlimited forever
    expect(getRemainingTrialDays(paidLicense, now)).toBe(Infinity);
    expect(isPremiumOrTrial(paidLicense, now)).toBe(true);
    expect(canPerformFreeAction(paidLicense, now, 15).ok).toBe(true);
    expect(canCreateProduct(paidLicense, 500, now, 15).ok).toBe(true);
    expect(canCreateCustomer(paidLicense, 500, now, 15).ok).toBe(true);
  });

  it('allocates supplier & customer payments across purchases/sales and persists supplier debt + purchaseId payments', async () => {
    const db = await setDatabaseForTests(createInMemorySqliteAdapter());
    await ensureInitialFoundationData(db);
    await bootstrapApp();
    const store = usePrototypeStore.getState();
    const shopId = store.shop.id;

    const sup = store.addSupplier({ name: 'Credit Supplier' });
    const prod = store.upsertProduct({
      categoryId: store.categories[0].id,
      name: 'Sugar Pack',
      buyingPrice: 100,
      sellingPrice: 130,
      unit: 'kg',
      currentStock: 0,
      minimumStock: 5,
    });

    // Purchase 1 on full credit with conversionFactor = 2 (5 packs * 2 kg = 10 kg, unitCost 200 -> 100/kg)
    const pur1 = store.recordPurchase({
      supplierId: sup.id,
      items: [{ product: prod, quantity: 5, unitCost: 200, conversionFactor: 2 }],
      discount: 0,
      paidAmount: 0,
    });
    // Standalone supplier opening/extra debt
    const purDebt = store.recordSupplierDebt({ supplierId: sup.id, amount: 500 });

    // Pay off purDebt explicitly by purchaseId, and pay 400 unlinked (allocated FIFO to pur1)
    store.recordPayment({
      counterpartyType: 'supplier',
      counterpartyId: sup.id,
      purchaseId: purDebt.id,
      amount: 500,
      paymentMethod: 'cash',
    });
    store.recordPayment({
      counterpartyType: 'supplier',
      counterpartyId: sup.id,
      amount: 400,
      paymentMethod: 'mobile_money',
    });

    await flushDatabaseQueue();

    const prodRepo = new SqliteProductRepository(db);
    const purRepo = new SqlitePurchaseRepository(db);
    const payRepo = new SqlitePaymentRepository(db);

    const dbProd = await prodRepo.getById(prod.id);
    expect(dbProd?.currentStock).toBe(10); // 5 * conversionFactor(2)
    expect(dbProd?.buyingPrice).toBe(100); // 200 / conversionFactor(2)

    const dbPurchases = await purRepo.listByShop(shopId);
    const dbPayments = await payRepo.listByShop(shopId);

    const unpaidMap = getPurchaseUnpaidBalances(dbPurchases, dbPayments);
    expect(unpaidMap.get(purDebt.id)).toBe(0);
    expect(unpaidMap.get(pur1.id)).toBe(600); // 1000 - 400
    expect(calculateSupplierPayable(sup.id, dbPurchases, dbPayments)).toBe(600);

    // Customer sale balance allocation
    const cust = store.addCustomer({ name: 'Credit Buyer' });
    const sale1 = store.recordCustomerDebt({ customerId: cust.id, amount: 300 });
    const sale2 = store.recordCustomerDebt({ customerId: cust.id, amount: 200 });
    store.recordPayment({
      counterpartyType: 'customer',
      counterpartyId: cust.id,
      amount: 350,
      paymentMethod: 'cash',
    });

    const latestState = usePrototypeStore.getState();
    const saleUnpaid = getCustomerSaleUnpaidBalances(latestState.sales, latestState.payments);
    expect(saleUnpaid.get(sale1.id)).toBe(0); // 300 covered FIFO
    expect(saleUnpaid.get(sale2.id)).toBe(150); // 50 remaining applied to sale2
  });
});
