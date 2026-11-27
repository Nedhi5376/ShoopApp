import { enqueueDatabaseTask, getDatabase, isDatabaseInitialized } from '@/database/client';
import {
  replaceShopBusinessDataInTransaction,
  SqliteCustomerRepository,
  SqliteExpenseRepository,
  SqlitePaymentRepository,
  SqliteProductRepository,
  SqlitePurchaseRepository,
  SqliteSaleRepository,
  SqliteSupplierRepository,
} from '@/database/repositories/businessRepositories';
import type {
  Category,
  Customer,
  Expense,
  Payment,
  Product,
  Purchase,
  Sale,
  ShopProfile,
  StockMovement,
  Supplier,
} from '@/types/domain';

/**
 * Persists Phase 3 core business operations sequentially to SQLite whenever the database is initialized.
 */
export const businessPersistence = {
  saveProduct(product: Product, openingMovement?: StockMovement): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteProductRepository(db).upsert(product, openingMovement);
    });
  },

  setProductArchived(id: string, isActive: boolean): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteProductRepository(db).setArchived(id, isActive);
    });
  },

  adjustStock(productId: string, movement: StockMovement, nextStock: number): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteProductRepository(db).adjustStock(productId, movement, nextStock);
    });
  },

  saveCustomer(customer: Customer): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteCustomerRepository(db).upsert(customer);
    });
  },

  saveSupplier(supplier: Supplier): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteSupplierRepository(db).upsert(supplier);
    });
  },

  recordSale(sale: Sale, movements: StockMovement[]): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteSaleRepository(db).recordSaleTransaction(sale, movements);
    });
  },

  recordPurchase(purchase: Purchase, movements: StockMovement[]): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqlitePurchaseRepository(db).recordPurchaseTransaction(purchase, movements);
    });
  },

  recordPayment(payment: Payment): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqlitePaymentRepository(db).recordPayment(payment);
    });
  },

  addExpense(expense: Expense): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await new SqliteExpenseRepository(db).addExpense(expense);
    });
  },

  restoreBackup(snapshot: {
    shop: ShopProfile;
    categories: Category[];
    products: Product[];
    customers: Customer[];
    suppliers: Supplier[];
    sales: Sale[];
    purchases: Purchase[];
    payments: Payment[];
    expenses: Expense[];
    stockMovements: StockMovement[];
  }): Promise<void> {
    if (!isDatabaseInitialized()) return Promise.resolve();
    return enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      await replaceShopBusinessDataInTransaction(db, snapshot);
    });
  },
};
