-- Safe backward-compatible migration for 5-Category Multi-Business Platform
-- Preserves all existing records and tables.

CREATE TABLE IF NOT EXISTS "business_categories" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "business_model" TEXT NOT NULL DEFAULT 'product',
  "default_config" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "business_categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "business_categories_key_key" ON "business_categories"("key");

CREATE TABLE IF NOT EXISTS "business_subcategories" (
  "id" TEXT NOT NULL,
  "business_category_id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "default_config" JSONB,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "business_subcategories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "business_subcategories_business_category_id_fkey"
    FOREIGN KEY ("business_category_id") REFERENCES "business_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "business_subcategories_business_category_id_key_key"
  ON "business_subcategories"("business_category_id", "key");
CREATE INDEX IF NOT EXISTS "business_subcategories_business_category_id_idx"
  ON "business_subcategories"("business_category_id");

ALTER TABLE "shops"
  ADD COLUMN IF NOT EXISTS "business_category_id" TEXT,
  ADD COLUMN IF NOT EXISTS "business_subcategory_id" TEXT,
  ADD COLUMN IF NOT EXISTS "business_model" TEXT NOT NULL DEFAULT 'product',
  ADD COLUMN IF NOT EXISTS "feature_config" JSONB,
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'active';

CREATE INDEX IF NOT EXISTS "shops_business_category_id_idx" ON "shops"("business_category_id");

ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "wholesale_price" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "min_wholesale_qty" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "expiry_date" TEXT,
  ADD COLUMN IF NOT EXISTS "warranty_months" INTEGER,
  ADD COLUMN IF NOT EXISTS "has_variants" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "track_serials" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "length_unit" TEXT,
  ADD COLUMN IF NOT EXISTS "weight_unit" TEXT,
  ADD COLUMN IF NOT EXISTS "image_uris" JSONB;

CREATE TABLE IF NOT EXISTS "product_variants" (
  "id" TEXT NOT NULL,
  "shop_id" TEXT NOT NULL,
  "product_id" TEXT NOT NULL,
  "sku" TEXT,
  "size" TEXT,
  "color" TEXT,
  "variant_name" TEXT NOT NULL,
  "buying_price" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "selling_price" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "wholesale_price" DECIMAL(12,2),
  "current_stock" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "minimum_stock" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "barcode" TEXT,
  "image_uri" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_variants_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "product_variants_shop_id_product_id_idx" ON "product_variants"("shop_id", "product_id");

CREATE TABLE IF NOT EXISTS "product_units" (
  "id" TEXT NOT NULL,
  "shop_id" TEXT NOT NULL,
  "product_id" TEXT NOT NULL,
  "unit_name" TEXT NOT NULL,
  "conversion_factor" DECIMAL(12,4) NOT NULL DEFAULT 1,
  "is_base_unit" BOOLEAN NOT NULL DEFAULT false,
  "retail_price" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "wholesale_price" DECIMAL(12,2),
  "barcode" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_units_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_units_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "product_units_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "product_units_product_id_unit_name_key" ON "product_units"("product_id", "unit_name");
CREATE INDEX IF NOT EXISTS "product_units_shop_id_product_id_idx" ON "product_units"("shop_id", "product_id");

CREATE TABLE IF NOT EXISTS "product_serials" (
  "id" TEXT NOT NULL,
  "shop_id" TEXT NOT NULL,
  "product_id" TEXT NOT NULL,
  "variant_id" TEXT,
  "serial_number" TEXT NOT NULL,
  "imei" TEXT,
  "status" TEXT NOT NULL DEFAULT 'in_stock',
  "purchase_id" TEXT,
  "sale_id" TEXT,
  "warranty_ends_at" TEXT,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_serials_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_serials_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "product_serials_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "product_serials_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "product_serials_shop_id_serial_number_key" ON "product_serials"("shop_id", "serial_number");
CREATE INDEX IF NOT EXISTS "product_serials_shop_id_product_id_status_idx" ON "product_serials"("shop_id", "product_id", "status");

CREATE TABLE IF NOT EXISTS "customer_product_prices" (
  "id" TEXT NOT NULL,
  "shop_id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "product_id" TEXT NOT NULL,
  "unit_name" TEXT NOT NULL DEFAULT 'pcs',
  "custom_price" DECIMAL(12,2) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_product_prices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_product_prices_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customer_product_prices_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customer_product_prices_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "customer_product_prices_shop_id_customer_id_product_id_unit_name_key"
  ON "customer_product_prices"("shop_id", "customer_id", "product_id", "unit_name");
CREATE INDEX IF NOT EXISTS "customer_product_prices_shop_id_customer_id_idx"
  ON "customer_product_prices"("shop_id", "customer_id");

ALTER TABLE "purchase_items"
  ADD COLUMN IF NOT EXISTS "variant_id" TEXT,
  ADD COLUMN IF NOT EXISTS "variant_label" TEXT,
  ADD COLUMN IF NOT EXISTS "conversion_factor" DECIMAL(12,4),
  ADD COLUMN IF NOT EXISTS "serial_numbers" JSONB,
  ADD COLUMN IF NOT EXISTS "expiry_date" TEXT;

ALTER TABLE "sale_items"
  ADD COLUMN IF NOT EXISTS "variant_id" TEXT,
  ADD COLUMN IF NOT EXISTS "variant_label" TEXT,
  ADD COLUMN IF NOT EXISTS "price_tier" TEXT,
  ADD COLUMN IF NOT EXISTS "conversion_factor" DECIMAL(12,4),
  ADD COLUMN IF NOT EXISTS "serial_numbers" JSONB;
