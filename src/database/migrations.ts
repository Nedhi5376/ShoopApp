import type { SQLiteDatabaseLike } from '@/database/client';
import { AppError } from '@/utils/errors';

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

/**
 * Canonical versioned SQLite migrations matching docs/DATABASE_SCHEMA.md.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_17_core_tables',
    statements: [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY NOT NULL,
        email TEXT,
        phone TEXT,
        password_hash TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS shops (
        id TEXT PRIMARY KEY NOT NULL,
        owner_id TEXT NOT NULL,
        owner_name TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        phone TEXT,
        address TEXT,
        business_type TEXT NOT NULL,
        currency TEXT NOT NULL DEFAULT 'ETB',
        default_language TEXT NOT NULL DEFAULT 'om',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT
      );`,
      `CREATE TABLE IF NOT EXISTS shop_users (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'owner',
        created_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        category_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        buying_price REAL NOT NULL DEFAULT 0,
        selling_price REAL NOT NULL DEFAULT 0,
        unit TEXT NOT NULL DEFAULT 'pcs',
        current_stock REAL NOT NULL DEFAULT 0,
        minimum_stock REAL NOT NULL DEFAULT 0,
        barcode TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
      );`,
      `CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT,
        address TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS suppliers (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT,
        address TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS purchases (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        supplier_id TEXT NOT NULL,
        purchase_number TEXT NOT NULL,
        subtotal REAL NOT NULL DEFAULT 0,
        discount REAL NOT NULL DEFAULT 0,
        total_amount REAL NOT NULL DEFAULT 0,
        paid_amount REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT
      );`,
      `CREATE TABLE IF NOT EXISTS purchase_items (
        id TEXT PRIMARY KEY NOT NULL,
        purchase_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        unit TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit_cost REAL NOT NULL,
        total REAL NOT NULL,
        FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
      );`,
      `CREATE TABLE IF NOT EXISTS sales (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        customer_id TEXT,
        invoice_number TEXT NOT NULL,
        subtotal REAL NOT NULL DEFAULT 0,
        discount REAL NOT NULL DEFAULT 0,
        total_amount REAL NOT NULL DEFAULT 0,
        paid_amount REAL NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
      );`,
      `CREATE TABLE IF NOT EXISTS sale_items (
        id TEXT PRIMARY KEY NOT NULL,
        sale_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        unit TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit_price REAL NOT NULL,
        unit_cost_snapshot REAL NOT NULL,
        total REAL NOT NULL,
        FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
      );`,
      `CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        direction TEXT NOT NULL,
        counterparty_type TEXT NOT NULL,
        counterparty_id TEXT NOT NULL,
        sale_id TEXT,
        purchase_id TEXT,
        amount REAL NOT NULL,
        payment_method TEXT NOT NULL,
        payment_date TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE SET NULL,
        FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE SET NULL
      );`,
      `CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        expense_date TEXT NOT NULL,
        description TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS stock_movements (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        movement_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        reference_type TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
      );`,
      `CREATE TABLE IF NOT EXISTS sync_outbox (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        operation_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS sync_metadata (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL UNIQUE,
        last_sync_at TEXT,
        last_server_cursor TEXT,
        device_id TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS licenses (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL UNIQUE,
        activation_code_hash TEXT,
        status TEXT NOT NULL DEFAULT 'trial',
        activated_at TEXT,
        device_id TEXT NOT NULL,
        expires_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
      );`,
      `CREATE INDEX IF NOT EXISTS idx_products_shop ON products(shop_id, category_id);`,
      `CREATE INDEX IF NOT EXISTS idx_customers_shop ON customers(shop_id);`,
      `CREATE INDEX IF NOT EXISTS idx_suppliers_shop ON suppliers(shop_id);`,
      `CREATE INDEX IF NOT EXISTS idx_sales_shop_date ON sales(shop_id, created_at);`,
      `CREATE INDEX IF NOT EXISTS idx_purchases_shop_date ON purchases(shop_id, created_at);`,
      `CREATE INDEX IF NOT EXISTS idx_payments_shop_party ON payments(shop_id, counterparty_type, counterparty_id);`,
      `CREATE INDEX IF NOT EXISTS idx_stock_movements_shop_prod ON stock_movements(shop_id, product_id);`,
      `CREATE INDEX IF NOT EXISTS idx_sync_outbox_status ON sync_outbox(shop_id, sync_status);`,
    ],
  },
  {
    version: 2,
    name: 'app_settings_and_hybrid_license_fields',
    statements: [
      `CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `ALTER TABLE licenses ADD COLUMN activation_code_hint TEXT;`,
      `ALTER TABLE licenses ADD COLUMN trial_ends_at TEXT;`,
      `ALTER TABLE licenses ADD COLUMN linked_account_phone TEXT;`,
      `ALTER TABLE licenses ADD COLUMN fee_amount REAL NOT NULL DEFAULT 200;`,
      `ALTER TABLE licenses ADD COLUMN currency TEXT NOT NULL DEFAULT 'ETB';`,
    ],
  },
  {
    version: 3,
    name: 'five_category_multi_business_extensions',
    statements: [
      `ALTER TABLE shops ADD COLUMN business_category_id TEXT;`,
      `ALTER TABLE shops ADD COLUMN business_subcategory_id TEXT;`,
      `ALTER TABLE shops ADD COLUMN business_subcategory_key TEXT;`,
      `ALTER TABLE shops ADD COLUMN business_model TEXT NOT NULL DEFAULT 'product';`,
      `ALTER TABLE shops ADD COLUMN feature_config TEXT;`,
      `ALTER TABLE shops ADD COLUMN status TEXT NOT NULL DEFAULT 'active';`,
      `ALTER TABLE products ADD COLUMN wholesale_price REAL;`,
      `ALTER TABLE products ADD COLUMN min_wholesale_qty REAL;`,
      `ALTER TABLE products ADD COLUMN expiry_date TEXT;`,
      `ALTER TABLE products ADD COLUMN warranty_months INTEGER;`,
      `ALTER TABLE products ADD COLUMN has_variants INTEGER NOT NULL DEFAULT 0;`,
      `ALTER TABLE products ADD COLUMN track_serials INTEGER NOT NULL DEFAULT 0;`,
      `ALTER TABLE products ADD COLUMN length_unit TEXT;`,
      `ALTER TABLE products ADD COLUMN weight_unit TEXT;`,
      `ALTER TABLE products ADD COLUMN image_uris TEXT;`,
      `CREATE TABLE IF NOT EXISTS product_variants (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        sku TEXT,
        size TEXT,
        color TEXT,
        variant_name TEXT NOT NULL,
        buying_price REAL NOT NULL DEFAULT 0,
        selling_price REAL NOT NULL DEFAULT 0,
        wholesale_price REAL,
        current_stock REAL NOT NULL DEFAULT 0,
        minimum_stock REAL NOT NULL DEFAULT 0,
        barcode TEXT,
        image_uri TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );`,
      `CREATE INDEX IF NOT EXISTS idx_product_variants_shop ON product_variants(shop_id, product_id);`,
      `CREATE TABLE IF NOT EXISTS product_units (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        unit_name TEXT NOT NULL,
        conversion_factor REAL NOT NULL DEFAULT 1,
        is_base_unit INTEGER NOT NULL DEFAULT 0,
        retail_price REAL NOT NULL DEFAULT 0,
        wholesale_price REAL,
        barcode TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );`,
      `CREATE INDEX IF NOT EXISTS idx_product_units_shop ON product_units(shop_id, product_id);`,
      `CREATE TABLE IF NOT EXISTS product_serials (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        variant_id TEXT,
        serial_number TEXT NOT NULL,
        imei TEXT,
        status TEXT NOT NULL DEFAULT 'in_stock',
        purchase_id TEXT,
        sale_id TEXT,
        warranty_ends_at TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );`,
      `CREATE INDEX IF NOT EXISTS idx_product_serials_shop ON product_serials(shop_id, product_id, status);`,
      `CREATE TABLE IF NOT EXISTS customer_product_prices (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        unit_name TEXT NOT NULL DEFAULT 'pcs',
        custom_price REAL NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );`,
      `CREATE INDEX IF NOT EXISTS idx_customer_prices_shop ON customer_product_prices(shop_id, customer_id);`,
      `ALTER TABLE purchase_items ADD COLUMN variant_id TEXT;`,
      `ALTER TABLE purchase_items ADD COLUMN variant_label TEXT;`,
      `ALTER TABLE purchase_items ADD COLUMN conversion_factor REAL;`,
      `ALTER TABLE purchase_items ADD COLUMN serial_numbers TEXT;`,
      `ALTER TABLE purchase_items ADD COLUMN expiry_date TEXT;`,
      `ALTER TABLE sale_items ADD COLUMN variant_id TEXT;`,
      `ALTER TABLE sale_items ADD COLUMN variant_label TEXT;`,
      `ALTER TABLE sale_items ADD COLUMN price_tier TEXT;`,
      `ALTER TABLE sale_items ADD COLUMN conversion_factor REAL;`,
      `ALTER TABLE sale_items ADD COLUMN serial_numbers TEXT;`,
    ],
  },
  {
    version: 4,
    name: 'final_licensing_architecture',
    statements: [
      `ALTER TABLE licenses ADD COLUMN owner_id TEXT;`,
      `ALTER TABLE licenses ADD COLUMN license_type TEXT NOT NULL DEFAULT 'LIFETIME';`,
      `ALTER TABLE licenses ADD COLUMN purchased_at TEXT;`,
      `ALTER TABLE licenses ADD COLUMN payment_id TEXT;`,
      `ALTER TABLE licenses ADD COLUMN updated_at TEXT;`,
      `CREATE TABLE IF NOT EXISTS account_trials (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL UNIQUE,
        started_at TEXT NOT NULL,
        trial_ends_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS devices (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        device_fingerprint TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        registered_at TEXT NOT NULL,
        UNIQUE(user_id, device_fingerprint)
      );`,
      `CREATE INDEX IF NOT EXISTS idx_devices_fingerprint ON devices(device_fingerprint);`,
      `CREATE TABLE IF NOT EXISTS license_activations (
        id TEXT PRIMARY KEY NOT NULL,
        shop_license_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        activated_at TEXT NOT NULL,
        deactivated_at TEXT,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        FOREIGN KEY (shop_license_id) REFERENCES licenses(id) ON DELETE CASCADE,
        FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
      );`,
      `CREATE INDEX IF NOT EXISTS idx_license_activations_license ON license_activations(shop_license_id, status);`,
      `CREATE TABLE IF NOT EXISTS license_audit_logs (
        id TEXT PRIMARY KEY NOT NULL,
        actor_user_id TEXT,
        target_user_id TEXT,
        shop_id TEXT,
        shop_license_id TEXT,
        payment_id TEXT,
        device_id TEXT,
        action TEXT NOT NULL,
        metadata TEXT,
        created_at TEXT NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_license_audit_shop ON license_audit_logs(shop_id, created_at);`,
    ],
  },
];

/**
 * Applies any pending SQLite migrations inside individual transactions.
 */
export async function runMigrations(db: SQLiteDatabaseLike): Promise<number[]> {
  try {
    await db.execAsync(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );`
    );

    const appliedRows = await db.getAllAsync<{ version: number }>(
      'SELECT version FROM schema_migrations ORDER BY version ASC'
    );
    const appliedVersions = new Set(appliedRows.map((r) => r.version));
    const newlyApplied: number[] = [];

    for (const migration of MIGRATIONS) {
      if (appliedVersions.has(migration.version)) {
        continue;
      }

      await db.withTransactionAsync(async () => {
        for (const sql of migration.statements) {
          await db.execAsync(sql);
        }
        await db.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          migration.version,
          migration.name,
          new Date().toISOString()
        );
      });

      newlyApplied.push(migration.version);
    }

    return newlyApplied;
  } catch (error) {
    throw new AppError('DATABASE_ERROR', 'Failed to run database migrations.', error);
  }
}

/**
 * Returns the highest schema migration version currently applied.
 */
export async function getCurrentSchemaVersion(db: SQLiteDatabaseLike): Promise<number> {
  const row = await db.getFirstAsync<{ max_version: number | null }>(
    'SELECT MAX(version) AS max_version FROM schema_migrations'
  );
  return row?.max_version ?? 0;
}
