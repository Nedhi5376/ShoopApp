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
  canCreateCustomer,
  canCreateProduct,
  canPerformFreeAction,
  getRemainingFreeUses,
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

  it('enforces Option C Free Basic caps while keeping Trial and Premium unlimited', () => {
    const base: LicenseInfo = {
      status: 'free_basic',
      deviceId: 'DEV-1',
      feeAmount: 200,
      currency: 'ETB',
    };

    expect(canCreateProduct(base, 49).ok).toBe(true);
    const cappedProd = canCreateProduct(base, 50);
    expect(cappedProd.ok).toBe(false);
    if (!cappedProd.ok) expect(cappedProd.error.code).toBe('LICENSE_LIMIT');

    expect(canCreateCustomer(base, 24).ok).toBe(true);
    const cappedCust = canCreateCustomer(base, 25);
    expect(cappedCust.ok).toBe(false);
    if (!cappedCust.ok) expect(cappedCust.error.code).toBe('LICENSE_LIMIT');

    expect(canCreateProduct({ ...base, status: 'trial' }, 200).ok).toBe(true);
    expect(canCreateCustomer({ ...base, status: 'active' }, 200).ok).toBe(true);

    // 15 free uses limit (usage-based, not day-based) -> unlimited once active
    expect(getRemainingFreeUses({ ...base, status: 'trial' }, 0)).toBe(15);
    expect(getRemainingFreeUses({ ...base, status: 'trial' }, 14)).toBe(1);
    expect(canPerformFreeAction({ ...base, status: 'trial' }, 14).ok).toBe(true);
    expect(canPerformFreeAction({ ...base, status: 'trial' }, 15).ok).toBe(false);
    expect(canPerformFreeAction({ ...base, status: 'active' }, 500).ok).toBe(true);
    expect(getRemainingFreeUses({ ...base, status: 'active' }, 500)).toBe(Infinity);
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
