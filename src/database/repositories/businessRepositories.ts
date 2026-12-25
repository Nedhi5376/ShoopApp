import type { SQLiteDatabaseLike } from '@/database/client';
import type {
  CustomerRepository,
  ProductRepository,
  SupplierRepository,
} from '@/database/repositories/types';
import type {
  Category,
  Customer,
  CustomerProductPrice,
  Expense,
  Payment,
  PaymentMethod,
  Product,
  ProductSerial,
  ProductUnit,
  ProductVariant,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  ShopProfile,
  StockMovement,
  StockMovementType,
  Supplier,
} from '@/types/domain';
import { generateId } from '@/utils/crypto';
import { AppError } from '@/utils/errors';
import { averageCost, roundMoney } from '@/utils/format';

/**
 * Queues a domain mutation into sync_outbox inside the caller's active SQLite transaction.
 */
async function enqueueOutbox(
  db: SQLiteDatabaseLike,
  shopId: string,
  entityType: string,
  entityId: string,
  operationType: 'create' | 'update' | 'archive',
  payload: unknown
): Promise<void> {
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO sync_outbox (
      id, shop_id, entity_type, entity_id, operation_type, payload, idempotency_key, created_at, sync_status, retry_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0)`,
    generateId(),
    shopId,
    entityType,
    entityId,
    operationType,
    JSON.stringify(payload),
    `${entityType}:${entityId}:${operationType}:${generateId()}`,
    now
  );
}

interface ProductRow {
  id: string;
  shop_id: string;
  category_id: string;
  name: string;
  description: string | null;
  buying_price: number;
  selling_price: number;
  wholesale_price: number | null;
  min_wholesale_qty: number | null;
  unit: string;
  current_stock: number;
  minimum_stock: number;
  barcode: string | null;
  expiry_date: string | null;
  warranty_months: number | null;
  has_variants: number | null;
  track_serials: number | null;
  length_unit: string | null;
  weight_unit: string | null;
  image_uris: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function mapProductRow(r: ProductRow): Product {
  let imageUris: string[] | undefined;
  if (r.image_uris) {
    try {
      const parsed = JSON.parse(r.image_uris);
      if (Array.isArray(parsed)) imageUris = parsed.map(String);
    } catch {
      imageUris = undefined;
    }
  }
  return {
    id: r.id,
    shopId: r.shop_id,
    categoryId: r.category_id,
    name: r.name,
    description: r.description ?? undefined,
    buyingPrice: r.buying_price,
    sellingPrice: r.selling_price,
    wholesalePrice: r.wholesale_price ?? undefined,
    minWholesaleQty: r.min_wholesale_qty ?? undefined,
    unit: r.unit,
    currentStock: r.current_stock,
    minimumStock: r.minimum_stock,
    barcode: r.barcode ?? undefined,
    expiryDate: r.expiry_date ?? undefined,
    warrantyMonths: r.warranty_months ?? undefined,
    hasVariants: r.has_variants === 1,
    trackSerials: r.track_serials === 1,
    lengthUnit: r.length_unit ?? undefined,
    weightUnit: r.weight_unit ?? undefined,
    imageUris,
    isActive: r.is_active === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class SqliteProductRepository implements ProductRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string, includeArchived = true): Promise<Product[]> {
    try {
      const sql = includeArchived
        ? 'SELECT * FROM products WHERE shop_id = ? ORDER BY created_at DESC'
        : 'SELECT * FROM products WHERE shop_id = ? AND is_active = 1 ORDER BY created_at DESC';
      const rows = await this.db.getAllAsync<ProductRow>(sql, shopId);
      return rows.map(mapProductRow);
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to list products.', error);
    }
  }

  async getById(id: string): Promise<Product | null> {
    try {
      const row = await this.db.getFirstAsync<ProductRow>(
        'SELECT * FROM products WHERE id = ? LIMIT 1',
        id
      );
      return row ? mapProductRow(row) : null;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load product.', error);
    }
  }

  async upsert(product: Product, openingMovement?: StockMovement): Promise<Product> {
    try {
      await this.db.withTransactionAsync(async () => {
        const existing = await this.db.getFirstAsync<{ id: string }>(
          'SELECT id FROM products WHERE id = ? LIMIT 1',
          product.id
        );
        await this.db.runAsync(
          `INSERT INTO products (
            id, shop_id, category_id, name, description, buying_price, selling_price,
            wholesale_price, min_wholesale_qty, unit, current_stock, minimum_stock,
            barcode, expiry_date, warranty_months, has_variants, track_serials,
            length_unit, weight_unit, image_uris, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            category_id = excluded.category_id,
            name = excluded.name,
            description = excluded.description,
            buying_price = excluded.buying_price,
            selling_price = excluded.selling_price,
            wholesale_price = excluded.wholesale_price,
            min_wholesale_qty = excluded.min_wholesale_qty,
            unit = excluded.unit,
            current_stock = excluded.current_stock,
            minimum_stock = excluded.minimum_stock,
            barcode = excluded.barcode,
            expiry_date = excluded.expiry_date,
            warranty_months = excluded.warranty_months,
            has_variants = excluded.has_variants,
            track_serials = excluded.track_serials,
            length_unit = excluded.length_unit,
            weight_unit = excluded.weight_unit,
            image_uris = excluded.image_uris,
            is_active = excluded.is_active,
            updated_at = excluded.updated_at`,
          product.id,
          product.shopId,
          product.categoryId,
          product.name,
          product.description ?? null,
          product.buyingPrice,
          product.sellingPrice,
          product.wholesalePrice ?? null,
          product.minWholesaleQty ?? null,
          product.unit,
          product.currentStock,
          product.minimumStock,
          product.barcode ?? null,
          product.expiryDate ?? null,
          product.warrantyMonths ?? null,
          product.hasVariants ? 1 : 0,
          product.trackSerials ? 1 : 0,
          product.lengthUnit ?? null,
          product.weightUnit ?? null,
          product.imageUris ? JSON.stringify(product.imageUris) : null,
          product.isActive ? 1 : 0,
          product.createdAt,
          product.updatedAt
        );

        if (openingMovement) {
          await insertStockMovement(this.db, openingMovement);
        }

        await enqueueOutbox(
          this.db,
          product.shopId,
          'product',
          product.id,
          existing ? 'update' : 'create',
          product
        );
      });
      return product;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to save product.', error);
    }
  }

  async setArchived(id: string, isActive: boolean): Promise<void> {
    try {
      const now = new Date().toISOString();
      await this.db.withTransactionAsync(async () => {
        const prod = await this.getById(id);
        if (!prod) return;
        await this.db.runAsync(
          'UPDATE products SET is_active = ?, updated_at = ? WHERE id = ?',
          isActive ? 1 : 0,
          now,
          id
        );
        await enqueueOutbox(this.db, prod.shopId, 'product', id, 'archive', {
          id,
          isActive,
          updatedAt: now,
        });
      });
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to update product archive status.', error);
    }
  }

  async adjustStock(productId: string, movement: StockMovement, nextStock: number): Promise<void> {
    try {
      await this.db.withTransactionAsync(async () => {
        await this.db.runAsync(
          'UPDATE products SET current_stock = ?, updated_at = ? WHERE id = ?',
          Math.max(0, roundMoney(nextStock)),
          movement.createdAt,
          productId
        );
        await insertStockMovement(this.db, movement);
        await enqueueOutbox(
          this.db,
          movement.shopId,
          'stock_movement',
          movement.id,
          'create',
          movement
        );
      });
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to adjust product stock.', error);
    }
  }
}

interface PartyRow {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
}

export class SqliteCustomerRepository implements CustomerRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string): Promise<Customer[]> {
    try {
      const rows = await this.db.getAllAsync<PartyRow>(
        'SELECT id, shop_id, name, phone, address, notes, created_at FROM customers WHERE shop_id = ? ORDER BY created_at DESC',
        shopId
      );
      return rows.map((r) => ({
        id: r.id,
        shopId: r.shop_id,
        name: r.name,
        phone: r.phone ?? undefined,
        address: r.address ?? undefined,
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
      }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to list customers.', error);
    }
  }

  async getById(id: string): Promise<Customer | null> {
    try {
      const r = await this.db.getFirstAsync<PartyRow>(
        'SELECT id, shop_id, name, phone, address, notes, created_at FROM customers WHERE id = ? LIMIT 1',
        id
      );
      if (!r) return null;
      return {
        id: r.id,
        shopId: r.shop_id,
        name: r.name,
        phone: r.phone ?? undefined,
        address: r.address ?? undefined,
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
      };
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load customer.', error);
    }
  }

  async upsert(customer: Customer): Promise<Customer> {
    try {
      const now = new Date().toISOString();
      await this.db.withTransactionAsync(async () => {
        const existing = await this.db.getFirstAsync<{ id: string }>(
          'SELECT id FROM customers WHERE id = ? LIMIT 1',
          customer.id
        );
        await this.db.runAsync(
          `INSERT INTO customers (id, shop_id, name, phone, address, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             phone = excluded.phone,
             address = excluded.address,
             notes = excluded.notes,
             updated_at = excluded.updated_at`,
          customer.id,
          customer.shopId,
          customer.name,
          customer.phone ?? null,
          customer.address ?? null,
          customer.notes ?? null,
          customer.createdAt || now,
          now
        );
        await enqueueOutbox(
          this.db,
          customer.shopId,
          'customer',
          customer.id,
          existing ? 'update' : 'create',
          customer
        );
      });
      return customer;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to save customer.', error);
    }
  }
}

export class SqliteSupplierRepository implements SupplierRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string): Promise<Supplier[]> {
    try {
      const rows = await this.db.getAllAsync<PartyRow>(
        'SELECT id, shop_id, name, phone, address, notes, created_at FROM suppliers WHERE shop_id = ? ORDER BY created_at DESC',
        shopId
      );
      return rows.map((r) => ({
        id: r.id,
        shopId: r.shop_id,
        name: r.name,
        phone: r.phone ?? undefined,
        address: r.address ?? undefined,
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
      }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to list suppliers.', error);
    }
  }

  async getById(id: string): Promise<Supplier | null> {
    try {
      const r = await this.db.getFirstAsync<PartyRow>(
        'SELECT id, shop_id, name, phone, address, notes, created_at FROM suppliers WHERE id = ? LIMIT 1',
        id
      );
      if (!r) return null;
      return {
        id: r.id,
        shopId: r.shop_id,
        name: r.name,
        phone: r.phone ?? undefined,
        address: r.address ?? undefined,
        notes: r.notes ?? undefined,
        createdAt: r.created_at,
      };
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load supplier.', error);
    }
  }

  async upsert(supplier: Supplier): Promise<Supplier> {
    try {
      const now = new Date().toISOString();
      await this.db.withTransactionAsync(async () => {
        const existing = await this.db.getFirstAsync<{ id: string }>(
          'SELECT id FROM suppliers WHERE id = ? LIMIT 1',
          supplier.id
        );
        await this.db.runAsync(
          `INSERT INTO suppliers (id, shop_id, name, phone, address, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             phone = excluded.phone,
             address = excluded.address,
             notes = excluded.notes,
             updated_at = excluded.updated_at`,
          supplier.id,
          supplier.shopId,
          supplier.name,
          supplier.phone ?? null,
          supplier.address ?? null,
          supplier.notes ?? null,
          supplier.createdAt || now,
          now
        );
        await enqueueOutbox(
          this.db,
          supplier.shopId,
          'supplier',
          supplier.id,
          existing ? 'update' : 'create',
          supplier
        );
      });
      return supplier;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to save supplier.', error);
    }
  }
}

async function insertStockMovement(db: SQLiteDatabaseLike, m: StockMovement): Promise<void> {
  await db.runAsync(
    `INSERT INTO stock_movements (
      id, shop_id, product_id, movement_type, quantity, reference_type, reference_id, note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      shop_id = excluded.shop_id,
      product_id = excluded.product_id,
      movement_type = excluded.movement_type,
      quantity = excluded.quantity,
      reference_type = excluded.reference_type,
      reference_id = excluded.reference_id,
      note = excluded.note,
      created_at = excluded.created_at`,
    m.id,
    m.shopId,
    m.productId,
    m.movementType,
    m.quantityDelta,
    m.referenceType,
    m.referenceId,
    m.note ?? null,
    m.createdAt
  );
}

interface SaleRow {
  id: string;
  shop_id: string;
  customer_id: string | null;
  invoice_number: string;
  subtotal: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  payment_method: string;
  created_at: string;
}

interface SaleItemRow {
  id: string;
  sale_id: string;
  product_id: string;
  product_name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  unit_cost_snapshot: number;
  total: number;
  variant_id?: string | null;
  variant_label?: string | null;
  price_tier?: string | null;
  conversion_factor?: number | null;
  serial_numbers?: string | null;
}

function parseSerials(raw?: string | null): string[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : undefined;
  } catch {
    return undefined;
  }
}

async function saveSaleItemExtras(db: SQLiteDatabaseLike, i: SaleItem): Promise<void> {
  await db.runAsync(
    'UPDATE sale_items SET variant_id = ?, variant_label = ?, price_tier = ?, conversion_factor = ?, serial_numbers = ? WHERE id = ?',
    i.variantId ?? null,
    i.variantLabel ?? null,
    i.priceTier ?? null,
    i.conversionFactor ?? 1,
    i.serialNumbers ? JSON.stringify(i.serialNumbers) : null,
    i.id
  );
}

async function savePurchaseItemExtras(db: SQLiteDatabaseLike, i: PurchaseItem): Promise<void> {
  await db.runAsync(
    'UPDATE purchase_items SET variant_id = ?, variant_label = ?, conversion_factor = ?, serial_numbers = ?, expiry_date = ? WHERE id = ?',
    i.variantId ?? null,
    i.variantLabel ?? null,
    i.conversionFactor ?? 1,
    i.serialNumbers ? JSON.stringify(i.serialNumbers) : null,
    i.expiryDate ?? null,
    i.id
  );
}

export class SqliteSaleRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string): Promise<Sale[]> {
    try {
      const salesRows = await this.db.getAllAsync<SaleRow>(
        'SELECT * FROM sales WHERE shop_id = ? ORDER BY created_at DESC',
        shopId
      );
      if (salesRows.length === 0) return [];

      const itemRows = await this.db.getAllAsync<SaleItemRow>(
        'SELECT si.* FROM sale_items si INNER JOIN sales s ON s.id = si.sale_id WHERE s.shop_id = ?',
        shopId
      );
      const itemsBySale = new Map<string, SaleItem[]>();
      for (const r of itemRows) {
        const list = itemsBySale.get(r.sale_id) ?? [];
        list.push({
          id: r.id,
          productId: r.product_id,
          productName: r.product_name,
          unit: r.unit,
          quantity: r.quantity,
          unitPrice: r.unit_price,
          unitCostSnapshot: r.unit_cost_snapshot,
          total: r.total,
          variantId: r.variant_id ?? undefined,
          variantLabel: r.variant_label ?? undefined,
          priceTier: (r.price_tier ?? undefined) as SaleItem['priceTier'],
          conversionFactor: r.conversion_factor ?? undefined,
          serialNumbers: parseSerials(r.serial_numbers),
        });
        itemsBySale.set(r.sale_id, list);
      }

      return salesRows.map((s) => ({
        id: s.id,
        shopId: s.shop_id,
        customerId: s.customer_id ?? undefined,
        invoiceNumber: s.invoice_number,
        items: itemsBySale.get(s.id) ?? [],
        subtotal: s.subtotal,
        discount: s.discount,
        totalAmount: s.total_amount,
        paidAmount: s.paid_amount,
        paymentMethod: s.payment_method as PaymentMethod,
        createdAt: s.created_at,
      }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load sales.', error);
    }
  }

  /**
   * Atomically persists a sale, its line items, stock deductions, stock movements, and outbox event.
   */
  async recordSaleTransaction(sale: Sale, movements: StockMovement[]): Promise<Sale> {
    try {
      await this.db.withTransactionAsync(async () => {
        await this.db.runAsync(
          `INSERT INTO sales (
            id, shop_id, customer_id, invoice_number, subtotal, discount, total_amount, paid_amount, payment_method, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sale.id,
          sale.shopId,
          sale.customerId ?? null,
          sale.invoiceNumber,
          sale.subtotal,
          sale.discount,
          sale.totalAmount,
          sale.paidAmount,
          sale.paymentMethod,
          sale.createdAt,
          sale.createdAt
        );

        for (const item of sale.items) {
          await this.db.runAsync(
            `INSERT INTO sale_items (
              id, sale_id, product_id, product_name, unit, quantity, unit_price, unit_cost_snapshot, total
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            item.id,
            sale.id,
            item.productId,
            item.productName,
            item.unit,
            item.quantity,
            item.unitPrice,
            item.unitCostSnapshot,
            item.total
          );

          await this.db.runAsync(
            'UPDATE products SET current_stock = MAX(0, current_stock - ?), updated_at = ? WHERE id = ?',
            roundMoney(item.quantity * (item.conversionFactor ?? 1)),
            sale.createdAt,
            item.productId
          );
          await saveSaleItemExtras(this.db, item);
        }

        for (const mov of movements) {
          await insertStockMovement(this.db, mov);
        }

        await enqueueOutbox(this.db, sale.shopId, 'sale', sale.id, 'create', sale);
      });
      return sale;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to record sale transaction.', error);
    }
  }
}

interface PurchaseRow {
  id: string;
  shop_id: string;
  supplier_id: string;
  purchase_number: string;
  subtotal: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  created_at: string;
}

interface PurchaseItemRow {
  id: string;
  purchase_id: string;
  product_id: string;
  product_name: string;
  unit: string;
  quantity: number;
  unit_cost: number;
  total: number;
  variant_id?: string | null;
  variant_label?: string | null;
  conversion_factor?: number | null;
  serial_numbers?: string | null;
  expiry_date?: string | null;
}

export class SqlitePurchaseRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string): Promise<Purchase[]> {
    try {
      const rows = await this.db.getAllAsync<PurchaseRow>(
        'SELECT * FROM purchases WHERE shop_id = ? ORDER BY created_at DESC',
        shopId
      );
      if (rows.length === 0) return [];

      const itemRows = await this.db.getAllAsync<PurchaseItemRow>(
        'SELECT pi.* FROM purchase_items pi INNER JOIN purchases p ON p.id = pi.purchase_id WHERE p.shop_id = ?',
        shopId
      );
      const itemsByPurchase = new Map<string, PurchaseItem[]>();
      for (const r of itemRows) {
        const list = itemsByPurchase.get(r.purchase_id) ?? [];
        list.push({
          id: r.id,
          productId: r.product_id,
          productName: r.product_name,
          unit: r.unit,
          quantity: r.quantity,
          unitCost: r.unit_cost,
          total: r.total,
          variantId: r.variant_id ?? undefined,
          variantLabel: r.variant_label ?? undefined,
          conversionFactor: r.conversion_factor ?? undefined,
          serialNumbers: parseSerials(r.serial_numbers),
          expiryDate: r.expiry_date ?? undefined,
        });
        itemsByPurchase.set(r.purchase_id, list);
      }

      return rows.map((p) => ({
        id: p.id,
        shopId: p.shop_id,
        supplierId: p.supplier_id,
        purchaseNumber: p.purchase_number,
        items: itemsByPurchase.get(p.id) ?? [],
        subtotal: p.subtotal,
        discount: p.discount,
        totalAmount: p.total_amount,
        paidAmount: p.paid_amount,
        createdAt: p.created_at,
      }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load purchases.', error);
    }
  }

  /**
   * Atomically persists a purchase, line items, stock increments, buying price updates, stock movements, and outbox event.
   */
  async recordPurchaseTransaction(
    purchase: Purchase,
    movements: StockMovement[]
  ): Promise<Purchase> {
    try {
      await this.db.withTransactionAsync(async () => {
        await this.db.runAsync(
          `INSERT INTO purchases (
            id, shop_id, supplier_id, purchase_number, subtotal, discount, total_amount, paid_amount, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          purchase.id,
          purchase.shopId,
          purchase.supplierId,
          purchase.purchaseNumber,
          purchase.subtotal,
          purchase.discount,
          purchase.totalAmount,
          purchase.paidAmount,
          purchase.createdAt,
          purchase.createdAt
        );

        for (const item of purchase.items) {
          await this.db.runAsync(
            `INSERT INTO purchase_items (
              id, purchase_id, product_id, product_name, unit, quantity, unit_cost, total
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            item.id,
            purchase.id,
            item.productId,
            item.productName,
            item.unit,
            item.quantity,
            item.unitCost,
            item.total
          );

          const factor =
            item.conversionFactor && item.conversionFactor > 0 ? item.conversionFactor : 1;
          const baseQty = roundMoney(item.quantity * factor);
          const baseUnitCost = roundMoney(item.unitCost / factor);

          const share = purchase.subtotal > 0 ? purchase.totalAmount / purchase.subtotal : 1;
          const current = await this.db.getFirstAsync<{ current_stock: number; buying_price: number }>(
            'SELECT * FROM products WHERE id = ? LIMIT 1',
            item.productId
          );
          const newCost = current
            ? averageCost(current.current_stock, current.buying_price, baseQty, item.total * share)
            : baseUnitCost;

          await this.db.runAsync(
            'UPDATE products SET current_stock = current_stock + ?, buying_price = ?, updated_at = ? WHERE id = ?',
            baseQty,
            newCost,
            purchase.createdAt,
            item.productId
          );
          if (item.expiryDate) {
            await this.db.runAsync(
              'UPDATE products SET expiry_date = ? WHERE id = ?',
              item.expiryDate,
              item.productId
            );
          }
          await savePurchaseItemExtras(this.db, item);
        }

        for (const mov of movements) {
          await insertStockMovement(this.db, mov);
        }

        await enqueueOutbox(this.db, purchase.shopId, 'purchase', purchase.id, 'create', purchase);
      });
      return purchase;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to record purchase transaction.', error);
    }
  }
}

interface PaymentRow {
  id: string;
  shop_id: string;
  direction: string;
  counterparty_type: string;
  counterparty_id: string;
  sale_id: string | null;
  purchase_id: string | null;
  amount: number;
  payment_method: string;
  payment_date: string;
  notes: string | null;
}

export class SqlitePaymentRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string): Promise<Payment[]> {
    try {
      const rows = await this.db.getAllAsync<PaymentRow>(
        'SELECT * FROM payments WHERE shop_id = ? ORDER BY payment_date DESC',
        shopId
      );
      return rows.map((r) => ({
        id: r.id,
        shopId: r.shop_id,
        direction: r.direction as 'inbound' | 'outbound',
        counterpartyType: r.counterparty_type as 'customer' | 'supplier',
        counterpartyId: r.counterparty_id,
        saleId: r.sale_id ?? undefined,
        purchaseId: r.purchase_id ?? undefined,
        amount: r.amount,
        paymentMethod: r.payment_method as Exclude<PaymentMethod, 'credit'>,
        paymentDate: r.payment_date,
        notes: r.notes ?? undefined,
      }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load payments.', error);
    }
  }

  async recordPayment(payment: Payment): Promise<Payment> {
    try {
      await this.db.withTransactionAsync(async () => {
        await this.db.runAsync(
          `INSERT INTO payments (
            id, shop_id, direction, counterparty_type, counterparty_id, sale_id, purchase_id, amount, payment_method, payment_date, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          payment.id,
          payment.shopId,
          payment.direction,
          payment.counterpartyType,
          payment.counterpartyId,
          payment.saleId ?? null,
          payment.purchaseId ?? null,
          payment.amount,
          payment.paymentMethod,
          payment.paymentDate,
          payment.notes ?? null,
          payment.paymentDate
        );
        await enqueueOutbox(this.db, payment.shopId, 'payment', payment.id, 'create', payment);
      });
      return payment;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to record payment.', error);
    }
  }
}

interface ExpenseRow {
  id: string;
  shop_id: string;
  category: string;
  title: string;
  amount: number;
  expense_date: string;
  description: string | null;
}

export class SqliteExpenseRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string): Promise<Expense[]> {
    try {
      const rows = await this.db.getAllAsync<ExpenseRow>(
        'SELECT * FROM expenses WHERE shop_id = ? ORDER BY expense_date DESC',
        shopId
      );
      return rows.map((r) => ({
        id: r.id,
        shopId: r.shop_id,
        category: r.category,
        title: r.title,
        amount: r.amount,
        expenseDate: r.expense_date,
        description: r.description ?? undefined,
      }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load expenses.', error);
    }
  }

  async addExpense(expense: Expense): Promise<Expense> {
    try {
      await this.db.withTransactionAsync(async () => {
        await this.db.runAsync(
          `INSERT INTO expenses (
            id, shop_id, category, title, amount, expense_date, description, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          expense.id,
          expense.shopId,
          expense.category,
          expense.title,
          expense.amount,
          expense.expenseDate,
          expense.description ?? null,
          expense.expenseDate,
          expense.expenseDate
        );
        await enqueueOutbox(this.db, expense.shopId, 'expense', expense.id, 'create', expense);
      });
      return expense;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to save expense.', error);
    }
  }
}

interface StockMovementRow {
  id: string;
  shop_id: string;
  product_id: string;
  movement_type: string;
  quantity: number;
  reference_type: string;
  reference_id: string;
  note: string | null;
  created_at: string;
}

export class SqliteStockMovementRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string): Promise<StockMovement[]> {
    try {
      const rows = await this.db.getAllAsync<StockMovementRow>(
        'SELECT * FROM stock_movements WHERE shop_id = ? ORDER BY created_at DESC',
        shopId
      );
      return rows.map((r) => ({
        id: r.id,
        shopId: r.shop_id,
        productId: r.product_id,
        movementType: r.movement_type as StockMovementType,
        quantityDelta: r.quantity,
        referenceType: r.reference_type as StockMovement['referenceType'],
        referenceId: r.reference_id,
        note: r.note ?? undefined,
        createdAt: r.created_at,
      }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load stock movements.', error);
    }
  }
}

export class SqliteSyncOutboxRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async countPending(shopId: string): Promise<number> {
    try {
      const row = await this.db.getFirstAsync<{ total: number }>(
        "SELECT COUNT(*) AS total FROM sync_outbox WHERE shop_id = ? AND sync_status = 'pending'",
        shopId
      );
      return Number(row?.total ?? 0);
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to count pending sync items.', error);
    }
  }
}

/**
 * Atomically replaces a shop's operational ledger tables during validated backup restore.
 */
export async function replaceShopBusinessDataInTransaction(
  db: SQLiteDatabaseLike,
  snapshot: {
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
  }
): Promise<void> {
  const shopId = snapshot.shop.id;
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    const ownerRow = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM users ORDER BY created_at ASC LIMIT 1'
    );
    const ownerId = ownerRow?.id ?? 'user-owner-1';

    await db.runAsync(
      `INSERT INTO users (id, phone, created_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
      ownerId,
      snapshot.shop.phone ?? null,
      snapshot.shop.createdAt || now,
      now
    );

    await db.runAsync(
      `INSERT INTO shops (
        id, owner_id, owner_name, name, phone, address, business_type, currency, default_language, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        owner_name = excluded.owner_name,
        name = excluded.name,
        phone = excluded.phone,
        address = excluded.address,
        business_type = excluded.business_type,
        currency = excluded.currency,
        default_language = excluded.default_language,
        updated_at = excluded.updated_at`,
      shopId,
      ownerId,
      snapshot.shop.ownerName,
      snapshot.shop.name,
      snapshot.shop.phone ?? null,
      snapshot.shop.address ?? null,
      snapshot.shop.businessType,
      snapshot.shop.currency,
      snapshot.shop.defaultLanguage,
      snapshot.shop.createdAt || now,
      now
    );

    const existingLink = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM shop_users WHERE shop_id = ? AND user_id = ?',
      shopId,
      ownerId
    );
    if (!existingLink) {
      await db.runAsync(
        'INSERT INTO shop_users (id, shop_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)',
        generateId(),
        shopId,
        ownerId,
        'owner',
        now
      );
    }

    await db.runAsync(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('active_shop_id', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      shopId,
      now
    );

    await db.runAsync('DELETE FROM stock_movements WHERE shop_id = ?', shopId);
    await db.runAsync('DELETE FROM payments WHERE shop_id = ?', shopId);
    await db.runAsync('DELETE FROM expenses WHERE shop_id = ?', shopId);
    await db.runAsync('DELETE FROM sales WHERE shop_id = ?', shopId);
    await db.runAsync('DELETE FROM purchases WHERE shop_id = ?', shopId);
    await db.runAsync('DELETE FROM products WHERE shop_id = ?', shopId);
    await db.runAsync('DELETE FROM customers WHERE shop_id = ?', shopId);
    await db.runAsync('DELETE FROM suppliers WHERE shop_id = ?', shopId);
    await db.runAsync('DELETE FROM categories WHERE shop_id = ?', shopId);

    for (const c of snapshot.categories) {
      await db.runAsync(
        `INSERT INTO categories (id, shop_id, name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           shop_id = excluded.shop_id,
           name = excluded.name,
           updated_at = excluded.updated_at`,
        c.id,
        shopId,
        c.name,
        now,
        now
      );
    }

    for (const p of snapshot.products) {
      await db.runAsync(
        `INSERT INTO products (
          id, shop_id, category_id, name, description, buying_price, selling_price,
          unit, current_stock, minimum_stock, barcode, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          shop_id = excluded.shop_id,
          category_id = excluded.category_id,
          name = excluded.name,
          description = excluded.description,
          buying_price = excluded.buying_price,
          selling_price = excluded.selling_price,
          unit = excluded.unit,
          current_stock = excluded.current_stock,
          minimum_stock = excluded.minimum_stock,
          barcode = excluded.barcode,
          is_active = excluded.is_active,
          updated_at = excluded.updated_at`,
        p.id,
        shopId,
        p.categoryId,
        p.name,
        p.description ?? null,
        p.buyingPrice,
        p.sellingPrice,
        p.unit,
        p.currentStock,
        p.minimumStock,
        p.barcode ?? null,
        p.isActive ? 1 : 0,
        p.createdAt,
        p.updatedAt
      );
    }

    for (const cust of snapshot.customers) {
      await db.runAsync(
        `INSERT INTO customers (id, shop_id, name, phone, address, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           shop_id = excluded.shop_id,
           name = excluded.name,
           phone = excluded.phone,
           address = excluded.address,
           notes = excluded.notes,
           updated_at = excluded.updated_at`,
        cust.id,
        shopId,
        cust.name,
        cust.phone ?? null,
        cust.address ?? null,
        cust.notes ?? null,
        cust.createdAt,
        now
      );
    }

    for (const sup of snapshot.suppliers) {
      await db.runAsync(
        `INSERT INTO suppliers (id, shop_id, name, phone, address, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           shop_id = excluded.shop_id,
           name = excluded.name,
           phone = excluded.phone,
           address = excluded.address,
           notes = excluded.notes,
           updated_at = excluded.updated_at`,
        sup.id,
        shopId,
        sup.name,
        sup.phone ?? null,
        sup.address ?? null,
        sup.notes ?? null,
        sup.createdAt,
        now
      );
    }

    for (const pur of snapshot.purchases) {
      await db.runAsync(
        `INSERT INTO purchases (
          id, shop_id, supplier_id, purchase_number, subtotal, discount, total_amount, paid_amount, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          shop_id = excluded.shop_id,
          supplier_id = excluded.supplier_id,
          purchase_number = excluded.purchase_number,
          subtotal = excluded.subtotal,
          discount = excluded.discount,
          total_amount = excluded.total_amount,
          paid_amount = excluded.paid_amount,
          updated_at = excluded.updated_at`,
        pur.id,
        shopId,
        pur.supplierId,
        pur.purchaseNumber,
        pur.subtotal,
        pur.discount,
        pur.totalAmount,
        pur.paidAmount,
        pur.createdAt,
        pur.createdAt
      );
      for (const item of pur.items) {
        await db.runAsync(
          `INSERT INTO purchase_items (id, purchase_id, product_id, product_name, unit, quantity, unit_cost, total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             purchase_id = excluded.purchase_id,
             product_id = excluded.product_id,
             product_name = excluded.product_name,
             unit = excluded.unit,
             quantity = excluded.quantity,
             unit_cost = excluded.unit_cost,
             total = excluded.total`,
          item.id,
          pur.id,
          item.productId,
          item.productName,
          item.unit,
          item.quantity,
          item.unitCost,
          item.total
        );
        await savePurchaseItemExtras(db, item);
      }
    }

    for (const s of snapshot.sales) {
      await db.runAsync(
        `INSERT INTO sales (
          id, shop_id, customer_id, invoice_number, subtotal, discount, total_amount, paid_amount, payment_method, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          shop_id = excluded.shop_id,
          customer_id = excluded.customer_id,
          invoice_number = excluded.invoice_number,
          subtotal = excluded.subtotal,
          discount = excluded.discount,
          total_amount = excluded.total_amount,
          paid_amount = excluded.paid_amount,
          payment_method = excluded.payment_method,
          updated_at = excluded.updated_at`,
        s.id,
        shopId,
        s.customerId ?? null,
        s.invoiceNumber,
        s.subtotal,
        s.discount,
        s.totalAmount,
        s.paidAmount,
        s.paymentMethod,
        s.createdAt,
        s.createdAt
      );
      for (const item of s.items) {
        await db.runAsync(
          `INSERT INTO sale_items (id, sale_id, product_id, product_name, unit, quantity, unit_price, unit_cost_snapshot, total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             sale_id = excluded.sale_id,
             product_id = excluded.product_id,
             product_name = excluded.product_name,
             unit = excluded.unit,
             quantity = excluded.quantity,
             unit_price = excluded.unit_price,
             unit_cost_snapshot = excluded.unit_cost_snapshot,
             total = excluded.total`,
          item.id,
          s.id,
          item.productId,
          item.productName,
          item.unit,
          item.quantity,
          item.unitPrice,
          item.unitCostSnapshot,
          item.total
        );
        await saveSaleItemExtras(db, item);
      }
    }

    for (const pay of snapshot.payments) {
      await db.runAsync(
        `INSERT INTO payments (
          id, shop_id, direction, counterparty_type, counterparty_id, sale_id, purchase_id, amount, payment_method, payment_date, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          shop_id = excluded.shop_id,
          direction = excluded.direction,
          counterparty_type = excluded.counterparty_type,
          counterparty_id = excluded.counterparty_id,
          sale_id = excluded.sale_id,
          purchase_id = excluded.purchase_id,
          amount = excluded.amount,
          payment_method = excluded.payment_method,
          payment_date = excluded.payment_date,
          notes = excluded.notes`,
        pay.id,
        shopId,
        pay.direction,
        pay.counterpartyType,
        pay.counterpartyId,
        pay.saleId ?? null,
        pay.purchaseId ?? null,
        pay.amount,
        pay.paymentMethod,
        pay.paymentDate,
        pay.notes ?? null,
        pay.paymentDate
      );
    }

    for (const exp of snapshot.expenses) {
      await db.runAsync(
        `INSERT INTO expenses (
          id, shop_id, category, title, amount, expense_date, description, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          shop_id = excluded.shop_id,
          category = excluded.category,
          title = excluded.title,
          amount = excluded.amount,
          expense_date = excluded.expense_date,
          description = excluded.description,
          updated_at = excluded.updated_at`,
        exp.id,
        shopId,
        exp.category,
        exp.title,
        exp.amount,
        exp.expenseDate,
        exp.description ?? null,
        exp.expenseDate,
        exp.expenseDate
      );
    }

    for (const mov of snapshot.stockMovements) {
      await insertStockMovement(db, { ...mov, shopId });
    }
  });
}

export class SqliteProductExtensionRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listVariantsByShop(shopId: string): Promise<ProductVariant[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      shop_id: string;
      product_id: string;
      sku: string | null;
      size: string | null;
      color: string | null;
      variant_name: string;
      buying_price: number;
      selling_price: number;
      wholesale_price: number | null;
      current_stock: number;
      minimum_stock: number;
      barcode: string | null;
      image_uri: string | null;
      is_active: number;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM product_variants WHERE shop_id = ? ORDER BY created_at ASC', shopId);
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shop_id,
      productId: r.product_id,
      sku: r.sku ?? undefined,
      size: r.size ?? undefined,
      color: r.color ?? undefined,
      variantName: r.variant_name,
      buyingPrice: r.buying_price,
      sellingPrice: r.selling_price,
      wholesalePrice: r.wholesale_price ?? undefined,
      currentStock: r.current_stock,
      minimumStock: r.minimum_stock,
      barcode: r.barcode ?? undefined,
      imageUri: r.image_uri ?? undefined,
      isActive: r.is_active === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async upsertVariant(v: ProductVariant): Promise<ProductVariant> {
    await this.db.runAsync(
      `INSERT INTO product_variants (
        id, shop_id, product_id, sku, size, color, variant_name,
        buying_price, selling_price, wholesale_price, current_stock, minimum_stock,
        barcode, image_uri, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        sku = excluded.sku,
        size = excluded.size,
        color = excluded.color,
        variant_name = excluded.variant_name,
        buying_price = excluded.buying_price,
        selling_price = excluded.selling_price,
        wholesale_price = excluded.wholesale_price,
        current_stock = excluded.current_stock,
        minimum_stock = excluded.minimum_stock,
        barcode = excluded.barcode,
        image_uri = excluded.image_uri,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at`,
      v.id,
      v.shopId,
      v.productId,
      v.sku ?? null,
      v.size ?? null,
      v.color ?? null,
      v.variantName,
      v.buyingPrice,
      v.sellingPrice,
      v.wholesalePrice ?? null,
      v.currentStock,
      v.minimumStock,
      v.barcode ?? null,
      v.imageUri ?? null,
      v.isActive ? 1 : 0,
      v.createdAt,
      v.updatedAt
    );
    return v;
  }

  async listUnitsByShop(shopId: string): Promise<ProductUnit[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      shop_id: string;
      product_id: string;
      unit_name: string;
      conversion_factor: number;
      is_base_unit: number;
      retail_price: number;
      wholesale_price: number | null;
      barcode: string | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM product_units WHERE shop_id = ? ORDER BY conversion_factor ASC', shopId);
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shop_id,
      productId: r.product_id,
      unitName: r.unit_name,
      conversionFactor: r.conversion_factor,
      isBaseUnit: r.is_base_unit === 1,
      retailPrice: r.retail_price,
      wholesalePrice: r.wholesale_price ?? undefined,
      barcode: r.barcode ?? undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async upsertUnit(u: ProductUnit): Promise<ProductUnit> {
    await this.db.runAsync(
      `INSERT INTO product_units (
        id, shop_id, product_id, unit_name, conversion_factor, is_base_unit,
        retail_price, wholesale_price, barcode, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        unit_name = excluded.unit_name,
        conversion_factor = excluded.conversion_factor,
        is_base_unit = excluded.is_base_unit,
        retail_price = excluded.retail_price,
        wholesale_price = excluded.wholesale_price,
        barcode = excluded.barcode,
        updated_at = excluded.updated_at`,
      u.id,
      u.shopId,
      u.productId,
      u.unitName,
      u.conversionFactor,
      u.isBaseUnit ? 1 : 0,
      u.retailPrice,
      u.wholesalePrice ?? null,
      u.barcode ?? null,
      u.createdAt,
      u.updatedAt
    );
    return u;
  }

  async listSerialsByShop(shopId: string): Promise<ProductSerial[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      shop_id: string;
      product_id: string;
      variant_id: string | null;
      serial_number: string;
      imei: string | null;
      status: string;
      purchase_id: string | null;
      sale_id: string | null;
      warranty_ends_at: string | null;
      notes: string | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM product_serials WHERE shop_id = ? ORDER BY created_at DESC', shopId);
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shop_id,
      productId: r.product_id,
      variantId: r.variant_id ?? undefined,
      serialNumber: r.serial_number,
      imei: r.imei ?? undefined,
      status: r.status as ProductSerial['status'],
      purchaseId: r.purchase_id ?? undefined,
      saleId: r.sale_id ?? undefined,
      warrantyEndsAt: r.warranty_ends_at ?? undefined,
      notes: r.notes ?? undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async upsertSerial(s: ProductSerial): Promise<ProductSerial> {
    await this.db.runAsync(
      `INSERT INTO product_serials (
        id, shop_id, product_id, variant_id, serial_number, imei, status,
        purchase_id, sale_id, warranty_ends_at, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        variant_id = excluded.variant_id,
        serial_number = excluded.serial_number,
        imei = excluded.imei,
        status = excluded.status,
        purchase_id = excluded.purchase_id,
        sale_id = excluded.sale_id,
        warranty_ends_at = excluded.warranty_ends_at,
        notes = excluded.notes,
        updated_at = excluded.updated_at`,
      s.id,
      s.shopId,
      s.productId,
      s.variantId ?? null,
      s.serialNumber,
      s.imei ?? null,
      s.status,
      s.purchaseId ?? null,
      s.saleId ?? null,
      s.warrantyEndsAt ?? null,
      s.notes ?? null,
      s.createdAt,
      s.updatedAt
    );
    return s;
  }

  async listCustomerPricesByShop(shopId: string): Promise<CustomerProductPrice[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      shop_id: string;
      customer_id: string;
      product_id: string;
      unit_name: string;
      custom_price: number;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM customer_product_prices WHERE shop_id = ? ORDER BY updated_at DESC', shopId);
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shop_id,
      customerId: r.customer_id,
      productId: r.product_id,
      unitName: r.unit_name,
      customPrice: r.custom_price,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async upsertCustomerPrice(p: CustomerProductPrice): Promise<CustomerProductPrice> {
    await this.db.runAsync(
      `INSERT INTO customer_product_prices (
        id, shop_id, customer_id, product_id, unit_name, custom_price, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        unit_name = excluded.unit_name,
        custom_price = excluded.custom_price,
        updated_at = excluded.updated_at`,
      p.id,
      p.shopId,
      p.customerId,
      p.productId,
      p.unitName,
      p.customPrice,
      p.createdAt,
      p.updatedAt
    );
    return p;
  }

  async deleteVariant(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM product_variants WHERE id = ?', id);
  }

  async deleteUnit(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM product_units WHERE id = ?', id);
  }

  async deleteSerial(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM product_serials WHERE id = ?', id);
  }

  async deleteCustomerPrice(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM customer_product_prices WHERE id = ?', id);
  }
}
