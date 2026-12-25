/** Runs the sale transaction against a real SQLite engine (Node 22+). */
import { runMigrations } from '@/database/migrations';
import { SqliteProductRepository, SqliteSaleRepository } from '@/database/repositories/businessRepositories';

const { DatabaseSync } = require('node:sqlite');

it('keeps carton stock and line details after reload', async () => {
  const raw = new DatabaseSync(':memory:');
  const db: any = {
    execAsync: async (q: string) => raw.exec(q),
    runAsync: async (q: string, ...p: unknown[]) => raw.prepare(q).run(...p),
    getAllAsync: async (q: string, ...p: unknown[]) => raw.prepare(q).all(...p),
    getFirstAsync: async (q: string, ...p: unknown[]) => raw.prepare(q).get(...p) ?? null,
    withTransactionAsync: async (fn: () => Promise<void>) => fn(),
  };
  await runMigrations(db);
  raw.exec('PRAGMA foreign_keys = OFF');
  const now = new Date().toISOString();
  const products = new SqliteProductRepository(db);
  await products.upsert({
    id: 'p', shopId: 's', categoryId: 'c', name: 'Soap', buyingPrice: 5, sellingPrice: 10,
    unit: 'pcs', currentStock: 100, minimumStock: 1, isActive: true, createdAt: now, updatedAt: now,
  });
  const sales = new SqliteSaleRepository(db);
  await sales.recordSaleTransaction({
    id: 'x', shopId: 's', invoiceNumber: 'INV-1', subtotal: 240, discount: 0, totalAmount: 240,
    paidAmount: 240, paymentMethod: 'cash', createdAt: now,
    items: [{ id: 'i', productId: 'p', productName: 'Soap', unit: 'carton', quantity: 2,
      unitPrice: 120, unitCostSnapshot: 60, total: 240, conversionFactor: 12 }],
  }, []);
  expect((await products.getById('p'))?.currentStock).toBe(76);
  expect((await sales.listByShop('s'))[0].items[0].conversionFactor).toBe(12);
});
