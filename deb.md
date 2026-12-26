# Digital Shop Book — Complete Database Audit & Documentation (`deb.md`)

> **Audit Mode:** Strictly READ-ONLY. No application code, schemas, migrations, or customer data were modified while producing this document.
> **Scope:** Full repository inspection covering `backend/prisma/schema.prisma`, `backend/prisma/migrations/*`, `backend/src/**`, `src/database/**`, `src/services/**`, `src/store/usePrototypeStore.ts`, `src/utils/crypto.ts`, and `admin-web/src/api/adminApi.ts`.

---

## 1. Executive Summary

**Digital Shop Book** uses a **dual-database, offline-first architecture**:

1. **Client Local Database — SQLite (`digital_shop_book.db`)** via `expo-sqlite` (`~58.0.18`), initialized with `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`, managed by **4 versioned migrations** (`v1`–`v4`, **27 domain/system tables** plus `schema_migrations`).
2. **Server Database — PostgreSQL** via **Prisma ORM** (`@prisma/client ^6.5.0`, generated v6.19.3), defined by **33 models** and **5 SQL migrations**. When `DATABASE_URL` is omitted locally, the backend falls back to `InMemoryBackendStore` (`backend/src/server.ts:10-13`).
3. **Admin Web Dashboard (`admin-web/`)** has **zero direct database dependencies**; it interacts exclusively with the Express REST API (`admin-web/src/api/adminApi.ts:1-30`).

**Key strengths:** Strict multi-tenant `shop_id` scoping on core tables, transactional SQLite & Prisma migrations, serialized FIFO SQLite write queue (`enqueueDatabaseTask`), solid financial snapshot columns (`unit_cost_snapshot`, `product_name`), additive licensing architecture (`account_trials`, `licenses` as `LIFETIME` shop license, `devices`, `license_activations`, `license_audit_logs`), and checksummed v2 JSON backups.

**Top verified risks:**
- **High:** `backend/src/server.ts:17` contains a hardcoded fallback admin seed password (`'Nadhii@12'`).
- **High:** `sync_outbox` push does **not** materialize synced rows into PostgreSQL business tables (`prismaStore.ts:994-1031`), and client `applyPulledEvents` only pulls `customer`, `supplier`, and `product` (omitting `sales`, `purchases`, `payments`, `expenses`, `stock_movements`, and v3 extension tables).
- **High:** `payment_submissions` unique constraint `@@unique([payment_method, transaction_number])` blocks resubmitting a corrected transaction reference after a prior `'rejected'` submission.
- **Medium–High:** Backup snapshots (`backupService.ts:18-29`) omit `productVariants`, `productUnits`, `productSerials`, `customerPrices`, and `licenses`, and use a custom non-cryptographic checksum.
- **Medium:** Multiple SQLite tables (`shop_users`, `product_units`, `product_serials`, `customer_product_prices`, `licenses.payment_id`) lack the `UNIQUE` constraints enforced in PostgreSQL.
- **Medium:** `prismaStore.ts:1068` (`getShopLicense`) returns a partial projection omitting `ownerId`, `licenseType`, `purchasedAt`, `paymentId`, `expiresAt`, and `updatedAt`.
- **Medium:** `transferShopOwnership` does not update `licenses.owner_id`.

---

## 2. Project Database Architecture

| Layer | Technology / Library | Source | Where Used |
|---|---|---|---|
| **Mobile & Web Local DB** | SQLite (`expo-sqlite ~58.0.18`), file `digital_shop_book.db` | `src/database/client.ts:1-6`, `package.json:25` | 100% offline-first storage for shop profile, catalog, POS sales, purchases, ledgers, expenses, sync outbox, settings, licensing |
| **Backend Server DB** | PostgreSQL (`@prisma/client ^6.5.0`, `prisma ^6.5.0`) | `backend/prisma/schema.prisma:1-8`, `backend/package.json:15,37` | Multi-tenant SaaS API, auth, refresh tokens, 2FA, licensing, manual payments, sync event log, admin reporting |
| **Backend Dev Fallback** | In-memory JavaScript `Map`/`Set` store (`InMemoryBackendStore`) | `backend/src/server.ts:10-13`, `backend/src/repositories/inMemoryStore.ts:46-108` | Used automatically when `process.env.DATABASE_URL` is unset |
| **Client Secure Credentials** | `expo-secure-store ~58.0.3` (with in-memory fallback) | `src/services/authService.ts:1-69` | Local 4-digit salted PIN hash/salt, recovery key hash/salt, unlocked session state |
| **Admin Web** | None (REST API client only) | `admin-web/src/api/adminApi.ts:1-30` | Consumes `/api/admin/*` and `/api/v1/admin/*` over HTTP |
| **Other DBs (MySQL/Mongo/Redis)** | **NOT FOUND** | — | Not used anywhere in the repository |

---

## 3. Technology Stack Summary

- **ORM:** Prisma 6 (`backend/prisma/schema.prisma`, generated client v6.19.3).
- **Local SQL Access:** Hand-written parameterized SQL over `SQLiteDatabaseLike` (`src/database/client.ts:16-22`).
- **Schema Validation:** `zod` (`^4.6.7` mobile, `^3.24.2` backend).
- **State Store:** `zustand ^5.1.0` (`src/store/usePrototypeStore.ts`) mirroring SQLite in memory for reactive UI.
- **Credential Hashing:** `bcryptjs ^3.0.2` (10 salt rounds) on backend (`backend/src/utils/auth.ts:34-40`), `expo-crypto` SHA-256 with random 16-byte salt on client (`src/utils/crypto.ts:27-75`).
- **JWT & 2FA:** `jsonwebtoken ^9.0.2` (`15m` access token, `30d` rotated refresh token stored hashed in `refresh_tokens`), RFC 6238 TOTP (`backend/src/utils/totp.ts`).

---

## 4. Database Inventory

### PostgreSQL / Prisma Models (**33 models** in `backend/prisma/schema.prisma`)

1. `users` (`User`) — Accounts, auth, role, 2FA, legacy `subscription_status`
2. `refresh_tokens` (`RefreshToken`) — Hashed rotated JWT refresh tokens
3. `business_categories` (`BusinessCategory`) — Platform business categories
4. `business_subcategories` (`BusinessSubcategory`) — Subcategories & feature overrides
5. `shops` (`Shop`) — Tenant shop profiles
6. `shop_users` (`ShopUser`) — User-to-shop membership & role
7. `categories` (`Category`) — Per-shop product categories
8. `products` (`Product`) — Catalog items & cached stock
9. `product_variants` (`ProductVariant`) — Size/color/SKU variants
10. `product_units` (`ProductUnit`) — Multi-unit conversion definitions
11. `product_serials` (`ProductSerial`) — Serial/IMEI tracking & warranty
12. `customer_product_prices` (`CustomerProductPrice`) — Negotiated customer prices
13. `customers` (`Customer`) — Buyer accounts
14. `suppliers` (`Supplier`) — Vendor accounts
15. `purchases` (`Purchase`) — Inbound purchase headers
16. `purchase_items` (`PurchaseItem`) — Purchase line items
17. `sales` (`Sale`) — Outbound sales headers
18. `sale_items` (`SaleItem`) — Sales line items + cost snapshot
19. `payments` (`Payment`) — Customer/supplier debt & invoice payments
20. `expenses` (`Expense`) — Operating expenses
21. `stock_movements` (`StockMovement`) — Stock change audit ledger
22. `sync_outbox` (`SyncOutbox`) — Synced mutation event log (idempotent)
23. `sync_metadata` (`SyncMetadata`) — Per-shop sync cursor & device
24. `account_trials` (`AccountTrial`) — One 15-day account-level trial per user
25. `licenses` (`License`) — One `LIFETIME` shop-level license per shop
26. `devices` (`Device`) — Registered user devices
27. `license_activations` (`LicenseActivation`) — Shop license ↔ device activation history
28. `license_audit_logs` (`LicenseAuditLog`) — Immutable licensing/payment/admin audit log
29. `activation_codes` (`ActivationCode`) — Single-use hashed activation codes
30. `payment_submissions` (`PaymentSubmission`) — Manual subscription payments & receipts
31. `payment_accounts` (`PaymentAccount`) — Official receiving bank/wallet accounts
32. `app_settings` (`AppSetting`) — Global SaaS configuration KV store
33. `app_installs` (`AppInstall`) — Anonymous install telemetry

### SQLite Local Tables (**27 tables + `schema_migrations`** in `src/database/migrations.ts`)
`schema_migrations`, `users`, `shops`, `shop_users`, `categories`, `products`, `product_variants`, `product_units`, `product_serials`, `customer_product_prices`, `customers`, `suppliers`, `purchases`, `purchase_items`, `sales`, `sale_items`, `payments`, `expenses`, `stock_movements`, `sync_outbox`, `sync_metadata`, `licenses`, `app_settings`, `account_trials`, `devices`, `license_activations`, `license_audit_logs`.

*(Server-only tables absent from SQLite: `refresh_tokens`, `business_categories`, `business_subcategories`, `activation_codes`, `payment_submissions`, `payment_accounts`, `app_installs`.)*

---

## 5. Complete Table and Column Documentation

All PostgreSQL definitions originate in `backend/prisma/schema.prisma` (line ranges noted). SQLite equivalents in `src/database/migrations.ts` store UUIDs/ISO dates as `TEXT`, booleans as `INTEGER` (`0`/`1`), JSON as `TEXT`, and decimals as `REAL`.

### 5.1 `users` (`User`)
- **Purpose:** User accounts, authentication credentials, platform admin TOTP 2FA, legacy summary `subscription_status`.
- **Source:** `backend/prisma/schema.prisma:10-31`, SQLite v1 `migrations.ts:18-25` (minimal subset: `id`, `email`, `phone`, `password_hash`, `created_at`, `updated_at`).
- **Indexes/Constraints:** PK `id`; UNIQUE `email`, `phone`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | User UUID |
| `email` | `String` / `TEXT` | No | No | Yes | `NULL` | Yes (PG) | Email login/OTP address |
| `phone` | `String` / `TEXT` | No | No | Yes | `NULL` | Yes (PG) | Phone login identifier |
| `full_name` | `String` | No | No | No | `""` | No | Display name (PG only) |
| `password_hash` | `String` / `TEXT` | No | No | No (PG) / Yes (SQLite) | — | No | bcrypt hash (PG) |
| `role` | `String` | No | No | No | `"shop_owner"` | No | `"shop_owner"` \| `"platform_admin"` (PG only) |
| `is_active` | `Boolean` | No | No | No | `true` | No | Account enable flag (PG only) |
| `subscription_status` | `String` | No | No | No | `"trial"` | No | Legacy summary status (PG only) |
| `two_factor_enabled` | `Boolean` | No | No | No | `false` | No | Admin TOTP enabled (PG only) |
| `two_factor_secret` | `String` | No | No | Yes | `NULL` | No | Base32 TOTP secret (PG only) |
| `two_factor_recovery_codes` | `Json` | No | No | Yes | `NULL` | No | Hashed recovery codes array (PG only) |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Creation timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Last update timestamp |

### 5.2 `refresh_tokens` (`RefreshToken`) — PG Only
- **Purpose:** Persist hashed rotated JWT refresh tokens for revocation/rotation.
- **Source:** `backend/prisma/schema.prisma:33-42`. Indexes: `@@index([userId])`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `token_hash` | `String` | Yes | No | No | — | Yes | SHA-256 hash of refresh token |
| `user_id` | `String` | No | `users.id` (`CASCADE`) | No | — | No | Token owner |
| `created_at` | `DateTime` | No | No | No | `now()` | No | Issuance timestamp |

### 5.3 `business_categories` (`BusinessCategory`) — PG Only
- **Purpose:** Platform-level business templates and default feature flags.
- **Source:** `backend/prisma/schema.prisma:44-60`. Indexes: UNIQUE `key`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` | Yes | No | No | `uuid()` | Yes | Category UUID |
| `key` | `String` | No | No | No | — | Yes | Stable slug (e.g. `general_grocery`) |
| `name` | `String` | No | No | No | — | No | Display name |
| `description` | `String` | No | No | Yes | `NULL` | No | Optional description |
| `business_model` | `String` | No | No | No | `"product"` | No | `product` \| `service` \| `hybrid` |
| `default_config` | `Json` | No | No | No | `{}` | No | Default `BusinessFeatureConfig` |
| `is_active` | `Boolean` | No | No | No | `true` | No | Active flag |
| `sort_order` | `Int` | No | No | No | `0` | No | Display order |
| `created_at` | `DateTime` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.4 `business_subcategories` (`BusinessSubcategory`) — PG Only
- **Purpose:** Subcategories with optional feature-flag overrides under a `BusinessCategory`.
- **Source:** `backend/prisma/schema.prisma:62-79`. Constraints: `@@unique([businessCategoryId, key])`, `@@index([businessCategoryId])`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` | Yes | No | No | `uuid()` | Yes | Subcategory UUID |
| `business_category_id` | `String` | No | `business_categories.id` (`CASCADE`) | No | — | Comp. | Parent category |
| `key` | `String` | No | No | No | — | Comp. | Subcategory slug |
| `name` | `String` | No | No | No | — | No | Display name |
| `default_config` | `Json` | No | No | Yes | `NULL` | No | Feature flag overrides |
| `is_active` | `Boolean` | No | No | No | `true` | No | Active flag |
| `sort_order` | `Int` | No | No | No | `0` | No | Display order |
| `created_at` | `DateTime` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.5 `shops` (`Shop`)
- **Purpose:** Primary tenant entity isolating all business data.
- **Source:** `backend/prisma/schema.prisma:81-124`; SQLite v1 `migrations.ts:26-39`, v3 `migrations.ts:256-261`. Indexes: `@@index([businessCategoryId])` (PG).

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Shop UUID |
| `owner_id` | `String` / `TEXT` | No | `users.id` (`RESTRICT`) | No | — | No | Owner user ID |
| `owner_name` | `String` / `TEXT` | No | No | No | `""` | No | Cached owner display name |
| `name` | `String` / `TEXT` | No | No | No | — | No | Shop name |
| `phone` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Contact phone |
| `address` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Address |
| `business_type` | `String` / `TEXT` | No | No | No | — | No | Legacy business type key |
| `business_category_id` | `String` / `TEXT` | No | `business_categories.id` (`SetNull`, PG) | Yes | `NULL` | No | Platform category ID |
| `business_subcategory_id` | `String` / `TEXT` | No | `business_subcategories.id` (`SetNull`, PG) | Yes | `NULL` | No | Platform subcategory ID |
| `business_subcategory_key` | `TEXT` | No | No | Yes | `NULL` | No | SQLite only (v3) |
| `business_model` | `String` / `TEXT` | No | No | No | `"product"` | No | `product` \| `service` \| `hybrid` |
| `feature_config` | `Json` / `TEXT` | No | No | Yes | `NULL` | No | Shop-level feature flags |
| `status` | `String` / `TEXT` | No | No | No | `"active"` | No | `active` \| `suspended` |
| `currency` | `String` / `TEXT` | No | No | No | `"ETB"` | No | Currency code |
| `default_language` | `String` / `TEXT` | No | No | No | `"om"` | No | `om` \| `am` \| `en` |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.6 `shop_users` (`ShopUser`)
- **Purpose:** Maps users to shops with a role (`owner`, staff).
- **Source:** `backend/prisma/schema.prisma:126-138`; SQLite v1 `migrations.ts:40-48`. Constraints: PG `@@unique([shopId, userId])` (**missing in SQLite**).

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Membership UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | Comp. (PG) | Shop ID |
| `user_id` | `String` / `TEXT` | No | `users.id` (`CASCADE`) | No | — | Comp. (PG) | User ID |
| `role` | `String` / `TEXT` | No | No | No | `"owner"` | No | Membership role |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Joined timestamp |

### 5.7 `categories` (`Category`)
- **Purpose:** Per-shop product grouping categories.
- **Source:** `backend/prisma/schema.prisma:140-152`; SQLite v1 `migrations.ts:49-56`. Indexes: `@@index([shopId])` (PG).

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Category UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `name` | `String` / `TEXT` | No | No | No | — | No | Category name |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.8 `products` (`Product`)
- **Purpose:** Shop product catalog with retail/wholesale pricing, stock thresholds, and category feature extensions.
- **Source:** `backend/prisma/schema.prisma:154-191`; SQLite v1 `migrations.ts:57-74`, v3 `migrations.ts:262-270`. Indexes: `(shop_id, category_id)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Product UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `category_id` | `String` / `TEXT` | No | `categories.id` (`RESTRICT`) | No | — | No | Product category |
| `name` | `String` / `TEXT` | No | No | No | — | No | Product name |
| `description` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Optional description |
| `buying_price` | `Decimal(12,2)` / `REAL` | No | No | No | `0` (SQLite) | No | Purchase cost |
| `selling_price` | `Decimal(12,2)` / `REAL` | No | No | No | `0` (SQLite) | No | Retail selling price |
| `wholesale_price` | `Decimal(12,2)` / `REAL` | No | No | Yes | `NULL` | No | Bulk/wholesale price |
| `min_wholesale_qty` | `Decimal(12,2)` / `REAL` | No | No | Yes | `NULL` | No | Min qty for wholesale tier |
| `unit` | `String` / `TEXT` | No | No | No | `"pcs"` | No | Base unit label |
| `current_stock` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Cached on-hand quantity |
| `minimum_stock` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Low-stock alert threshold |
| `barcode` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Barcode (app checks duplicates) |
| `expiry_date` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Expiry date (`YYYY-MM-DD`) |
| `warranty_months` | `Int` / `INTEGER` | No | No | Yes | `NULL` | No | Warranty period |
| `has_variants` | `Boolean` / `INTEGER` | No | No | No | `false` / `0` | No | Uses `product_variants` |
| `track_serials` | `Boolean` / `INTEGER` | No | No | No | `false` / `0` | No | Uses `product_serials` |
| `length_unit` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Optional length unit |
| `weight_unit` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Optional weight unit |
| `image_uris` | `Json` / `TEXT` | No | No | Yes | `NULL` | No | Array of image URIs |
| `is_active` | `Boolean` / `INTEGER` | No | No | No | `true` / `1` | No | Soft-archive flag |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.9 `product_variants` (`ProductVariant`)
- **Purpose:** Clothing/fashion/SKU variants (size, color, variant-level pricing & stock).
- **Source:** `backend/prisma/schema.prisma:193-218`; SQLite v3 `migrations.ts:271-292`. Indexes: `(shop_id, product_id)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Variant UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `product_id` | `String` / `TEXT` | No | `products.id` (`CASCADE`) | No | — | No | Parent product |
| `sku` | `String` / `TEXT` | No | No | Yes | `NULL` | No | SKU code |
| `size` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Size attribute |
| `color` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Color attribute |
| `variant_name` | `String` / `TEXT` | No | No | No | — | No | Combined label |
| `buying_price` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Variant cost |
| `selling_price` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Variant retail price |
| `wholesale_price` | `Decimal(12,2)` / `REAL` | No | No | Yes | `NULL` | No | Variant wholesale price |
| `current_stock` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Variant stock count |
| `minimum_stock` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Low-stock threshold |
| `barcode` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Variant barcode |
| `image_uri` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Variant image URI |
| `is_active` | `Boolean` / `INTEGER` | No | No | No | `true` / `1` | No | Soft-archive flag |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.10 `product_units` (`ProductUnit`)
- **Purpose:** Alternate selling/buying units (e.g., carton = 24 pcs) and unit-level pricing.
- **Source:** `backend/prisma/schema.prisma:220-239`; SQLite v3 `migrations.ts:293-308`. Constraints: PG `@@unique([productId, unitName])` (**missing in SQLite**); index `(shop_id, product_id)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Unit UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `product_id` | `String` / `TEXT` | No | `products.id` (`CASCADE`) | No | — | Comp. (PG) | Parent product |
| `unit_name` | `String` / `TEXT` | No | No | No | — | Comp. (PG) | Unit name |
| `conversion_factor` | `Decimal(12,4)` / `REAL` | No | No | No | `1` | No | Base-unit multiplier |
| `is_base_unit` | `Boolean` / `INTEGER` | No | No | No | `false` / `0` | No | Base unit flag |
| `retail_price` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Retail unit price |
| `wholesale_price` | `Decimal(12,2)` / `REAL` | No | No | Yes | `NULL` | No | Wholesale unit price |
| `barcode` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Unit barcode |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.11 `product_serials` (`ProductSerial`)
- **Purpose:** Individual device serial/IMEI tracking and warranty expiration.
- **Source:** `backend/prisma/schema.prisma:241-263`; SQLite v3 `migrations.ts:309-326`. Constraints: PG `@@unique([shopId, serialNumber])` (**missing in SQLite**); index `(shop_id, product_id, status)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Serial UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | Comp. (PG) | Owning shop |
| `product_id` | `String` / `TEXT` | No | `products.id` (`CASCADE`) | No | — | No | Parent product |
| `variant_id` | `String` / `TEXT` | No | `product_variants.id` (`SetNull`, PG only) | Yes | `NULL` | No | Optional variant |
| `serial_number` | `String` / `TEXT` | No | No | No | — | Comp. (PG) | Serial number |
| `imei` | `String` / `TEXT` | No | No | Yes | `NULL` | No | IMEI number |
| `status` | `String` / `TEXT` | No | No | No | `"in_stock"` | No | `in_stock` \| `sold` \| `returned` \| `warranty_claim` |
| `purchase_id` | `String` / `TEXT` | No | No (logical) | Yes | `NULL` | No | Source purchase ID |
| `sale_id` | `String` / `TEXT` | No | No (logical) | Yes | `NULL` | No | Sale ID when sold |
| `warranty_ends_at` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Warranty expiry string |
| `notes` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Optional notes |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.12 `customer_product_prices` (`CustomerProductPrice`)
- **Purpose:** Custom negotiated pricing per customer/product/unit.
- **Source:** `backend/prisma/schema.prisma:265-282`; SQLite v3 `migrations.ts:327-340`. Constraints: PG `@@unique([shopId, customerId, productId, unitName])` (**missing in SQLite**); index `(shop_id, customer_id)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Price UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | Comp. (PG) | Owning shop |
| `customer_id` | `String` / `TEXT` | No | `customers.id` (`CASCADE`) | No | — | Comp. (PG) | Customer |
| `product_id` | `String` / `TEXT` | No | `products.id` (`CASCADE`) | No | — | Comp. (PG) | Product |
| `unit_name` | `String` / `TEXT` | No | No | No | `"pcs"` | Comp. (PG) | Unit |
| `custom_price` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Negotiated unit price |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.13 `customers` (`Customer`) & 5.14 `suppliers` (`Supplier`)
- **Purpose:** Credit buyers and inventory vendors scoped per shop.
- **Source:** `backend/prisma/schema.prisma:284-317`; SQLite v1 `migrations.ts:75-96`. Indexes: `(shop_id)`. Both share identical columns:

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Party UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `name` | `String` / `TEXT` | No | No | No | — | No | Name |
| `phone` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Phone |
| `address` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Address |
| `notes` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Notes |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.15 `purchases` (`Purchase`)
- **Purpose:** Inbound purchase orders and supplier debt headers.
- **Source:** `backend/prisma/schema.prisma:319-338`; SQLite v1 `migrations.ts:97-110`. Indexes: `(shop_id, created_at)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Purchase UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `supplier_id` | `String` / `TEXT` | No | `suppliers.id` (`RESTRICT`) | No | — | No | Supplier |
| `purchase_number` | `String` / `TEXT` | No | No | No | — | No | Display number (e.g. `PUR-301`, opening debt uses prefix) |
| `subtotal` | `Decimal(12,2)` / `REAL` | No | No | No | `0` (SQLite) | No | Pre-discount total |
| `discount` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Discount amount |
| `total_amount` | `Decimal(12,2)` / `REAL` | No | No | No | `0` (SQLite) | No | Net purchase total |
| `paid_amount` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Paid at purchase time |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.16 `purchase_items` (`PurchaseItem`)
- **Purpose:** Line items for each purchase.
- **Source:** `backend/prisma/schema.prisma:340-359`; SQLite v1 `migrations.ts:111-122`, v3 `migrations.ts:341-345`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Line UUID |
| `purchase_id` | `String` / `TEXT` | No | `purchases.id` (`CASCADE`) | No | — | No | Parent purchase |
| `product_id` | `String` / `TEXT` | No | `products.id` (`RESTRICT`) | No | — | No | Product |
| `product_name` | `String` / `TEXT` | No | No | No | — | No | Historical name snapshot |
| `unit` | `String` / `TEXT` | No | No | No | — | No | Unit sold/bought |
| `quantity` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Quantity |
| `unit_cost` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Unit cost |
| `total` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Line total |
| `variant_id` | `String` / `TEXT` | No | No (logical) | Yes | `NULL` | No | Optional variant ID |
| `variant_label` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Variant snapshot label |
| `conversion_factor` | `Decimal(12,4)` / `REAL` | No | No | Yes | `NULL` | No | Unit multiplier snapshot |
| `serial_numbers` | `Json` / `TEXT` | No | No | Yes | `NULL` | No | Array of serial/IMEI strings |
| `expiry_date` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Batch expiry date |

### 5.17 `sales` (`Sale`)
- **Purpose:** Outbound POS sales invoices and customer credit debt headers.
- **Source:** `backend/prisma/schema.prisma:361-381`; SQLite v1 `migrations.ts:123-137`. Indexes: `(shop_id, created_at)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Sale UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `customer_id` | `String` / `TEXT` | No | `customers.id` (`RESTRICT`) | Yes | `NULL` | No | Optional buyer (`NULL` = walk-in) |
| `invoice_number` | `String` / `TEXT` | No | No | No | — | No | Display invoice number |
| `subtotal` | `Decimal(12,2)` / `REAL` | No | No | No | `0` (SQLite) | No | Pre-discount total |
| `discount` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Discount amount |
| `total_amount` | `Decimal(12,2)` / `REAL` | No | No | No | `0` (SQLite) | No | Net invoice total |
| `paid_amount` | `Decimal(12,2)` / `REAL` | No | No | No | `0` | No | Paid at sale time |
| `payment_method` | `String` / `TEXT` | No | No | No | — | No | `cash` \| `bank_transfer` \| `mobile_money` \| `credit` |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Sale timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.18 `sale_items` (`SaleItem`)
- **Purpose:** Sales invoice lines with historical cost snapshot for COGS/profit calculation.
- **Source:** `backend/prisma/schema.prisma:383-403`; SQLite v1 `migrations.ts:138-150`, v3 `migrations.ts:346-350`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Line UUID |
| `sale_id` | `String` / `TEXT` | No | `sales.id` (`CASCADE`) | No | — | No | Parent sale |
| `product_id` | `String` / `TEXT` | No | `products.id` (`RESTRICT`) | No | — | No | Product |
| `product_name` | `String` / `TEXT` | No | No | No | — | No | Historical name snapshot |
| `unit` | `String` / `TEXT` | No | No | No | — | No | Unit |
| `quantity` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Quantity |
| `unit_price` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Sold price |
| `unit_cost_snapshot` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Cost snapshot for COGS |
| `total` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Line total |
| `variant_id` | `String` / `TEXT` | No | No (logical) | Yes | `NULL` | No | Optional variant ID |
| `variant_label` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Variant snapshot label |
| `price_tier` | `String` / `TEXT` | No | No | Yes | `NULL` | No | `retail` \| `wholesale` \| `customer_specific` |
| `conversion_factor` | `Decimal(12,4)` / `REAL` | No | No | Yes | `NULL` | No | Unit multiplier snapshot |
| `serial_numbers` | `Json` / `TEXT` | No | No | Yes | `NULL` | No | Sold serials/IMEIs |

### 5.19 `payments` (`Payment`)
- **Purpose:** Subsequent customer/supplier debt repayments (distinct from SaaS `payment_submissions`).
- **Source:** `backend/prisma/schema.prisma:405-425`; SQLite v1 `migrations.ts:151-167`. Indexes: `(shop_id, counterparty_type, counterparty_id)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Payment UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `direction` | `String` / `TEXT` | No | No | No | — | No | `inbound` \| `outbound` |
| `counterparty_type` | `String` / `TEXT` | No | No | No | — | No | `customer` \| `supplier` |
| `counterparty_id` | `String` / `TEXT` | No | No (polymorphic) | No | — | No | Customer or supplier ID |
| `sale_id` | `String` / `TEXT` | No | `sales.id` (`SetNull`) | Yes | `NULL` | No | Optional linked sale |
| `purchase_id` | `String` / `TEXT` | No | `purchases.id` (`SetNull`) | Yes | `NULL` | No | Optional linked purchase |
| `amount` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Payment amount |
| `payment_method` | `String` / `TEXT` | No | No | No | — | No | `cash` \| `bank_transfer` \| `mobile_money` |
| `payment_date` | `DateTime` / `TEXT` | No | No | No | — | No | Payment date |
| `notes` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Optional note |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |

### 5.20 `expenses` (`Expense`)
- **Purpose:** Operating expenses deducted from gross profit to yield net profit.
- **Source:** `backend/prisma/schema.prisma:427-442`; SQLite v1 `migrations.ts:168-179`. Indexes: `(shop_id, expense_date)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Expense UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `category` | `String` / `TEXT` | No | No | No | — | No | Category name/slug |
| `title` | `String` / `TEXT` | No | No | No | — | No | Title |
| `amount` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Expense amount |
| `expense_date` | `DateTime` / `TEXT` | No | No | No | — | No | Date |
| `description` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Optional description |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.21 `stock_movements` (`StockMovement`)
- **Purpose:** Append-only stock ledger recording opening, purchase, sale, adjustment, and return deltas.
- **Source:** `backend/prisma/schema.prisma:444-460`; SQLite v1 `migrations.ts:180-192`. Indexes: `(shop_id, product_id)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Movement UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `product_id` | `String` / `TEXT` | No | `products.id` (`RESTRICT`) | No | — | No | Product |
| `movement_type` | `String` / `TEXT` | No | No | No | — | No | `opening` \| `purchase` \| `sale` \| `adjustment` \| `return` |
| `quantity` | `Decimal(12,2)` / `REAL` | No | No | No | — | No | Signed delta (`quantityDelta` in TS) |
| `reference_type` | `String` / `TEXT` | No | No | No | — | No | `sale` \| `purchase` \| `adjustment` \| `opening` |
| `reference_id` | `String` / `TEXT` | No | No (polymorphic) | No | — | No | Source record ID |
| `note` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Optional note |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Movement timestamp |

### 5.22 `sync_outbox` (`SyncOutbox`)
- **Purpose:** Local pending queue (SQLite) and synced event log (PostgreSQL).
- **Source:** `backend/prisma/schema.prisma:462-478`; SQLite v1 `migrations.ts:193-205`. Indexes: UNIQUE `idempotency_key`; PG `(shop_id, created_at)`; SQLite `(shop_id, sync_status)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Event UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | No | Owning shop |
| `entity_type` | `String` / `TEXT` | No | No | No | — | No | e.g. `product`, `customer`, `sale` |
| `entity_id` | `String` / `TEXT` | No | No | No | — | No | Target record ID |
| `operation_type` | `String` / `TEXT` | No | No | No | — | No | `create` \| `update` \| `archive` |
| `payload` | `Json` / `TEXT` | No | No | No | — | No | Serialized mutation payload |
| `idempotency_key` | `String` / `TEXT` | No | No | No | — | Yes | Dedup key |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `sync_status` | `String` / `TEXT` | No | No | No | `"synced"` (PG) / `"pending"` (SQLite) | No | Sync state |
| `retry_count` | `Int` / `INTEGER` | No | No | No | `0` | No | Failed push attempts |

### 5.23 `sync_metadata` (`SyncMetadata`)
- **Purpose:** Tracks last sync timestamp, cursor, and device ID per shop.
- **Source:** `backend/prisma/schema.prisma:480-491`; SQLite v1 `migrations.ts:206-214`. Constraints: UNIQUE `shop_id`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Metadata UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | Yes | Owning shop |
| `last_sync_at` | `DateTime` / `TEXT` | No | No | Yes | `NULL` | No | Last completed sync |
| `last_server_cursor` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Stored offset cursor |
| `device_id` | `String` / `TEXT` | No | No | No | — | No | Local device identifier |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.24 `account_trials` (`AccountTrial`)
- **Purpose:** Enforces one shared 15-day account-level trial per user across all owned shops.
- **Source:** `backend/prisma/schema.prisma:493-504`; SQLite v4 `migrations.ts:363-371`. Constraints: UNIQUE `user_id`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Trial UUID |
| `user_id` | `String` / `TEXT` | No | `users.id` (`CASCADE`, PG only) | No | — | Yes | Account owner |
| `started_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Trial start timestamp |
| `trial_ends_at` | `DateTime` / `TEXT` | No | No | No | — | No | Expiry timestamp (legacy preserved) |
| `status` | `String` / `TEXT` | No | No | No | `"ACTIVE"` | No | `ACTIVE` \| `EXPIRED` |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.25 `licenses` (`License` — serves as `ShopLicense`)
- **Purpose:** Independent `LIFETIME` Premium license per shop (`expires_at = NULL`).
- **Source:** `backend/prisma/schema.prisma:506-530`; SQLite v1 `migrations.ts:215-225`, v2 `245-249`, v4 `358-362`. Constraints: UNIQUE `shop_id`; PG UNIQUE `payment_id` (**missing in SQLite**); PG index `(owner_id)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | License UUID |
| `shop_id` | `String` / `TEXT` | No | `shops.id` (`CASCADE`) | No | — | Yes | One license per shop |
| `owner_id` | `String` / `TEXT` | No | No (logical) | Yes | `NULL` | No | Shop owner user ID |
| `license_type` | `String` / `TEXT` | No | No | No | `"LIFETIME"` | No | Always `"LIFETIME"` |
| `activation_code_hash` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Hashed redeemed code |
| `activation_code_hint` | `TEXT` | No | No | Yes | `NULL` | No | SQLite only (masked hint) |
| `status` | `String` / `TEXT` | No | No | No | `"trial"` | No | `trial` \| `free_basic` \| `active` \| `revoked` \| `refunded` |
| `purchased_at` | `DateTime` / `TEXT` | No | No | Yes | `NULL` | No | Purchase timestamp |
| `activated_at` | `DateTime` / `TEXT` | No | No | Yes | `NULL` | No | Activation timestamp |
| `trial_ends_at` | `DateTime` / `TEXT` | No | No | Yes | `NULL` | No | Mirrored account trial expiry |
| `linked_account_phone` | `String` / `TEXT` | No | No | Yes | `NULL` | No | Linked owner phone |
| `payment_id` | `String` / `TEXT` | No | No (logical) | Yes | `NULL` | Yes (PG) | Bound verified payment ID |
| `fee_amount` | `Decimal(12,2)` / `REAL` | No | No | No | `200` | No | Historical fee amount |
| `currency` | `String` / `TEXT` | No | No | No | `"ETB"` | No | Currency code |
| `device_id` | `String` / `TEXT` | No | No | No | — | No | Last device fingerprint string |
| `expires_at` | `DateTime` / `TEXT` | No | No | Yes | `NULL` | No | `NULL` for `LIFETIME` licenses |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` / `TEXT` | No | No | No (PG) / Yes (SQLite) | `now()` (PG) | No | Updated timestamp |

### 5.26 `devices` (`Device`)
- **Purpose:** Authorized device registrations per user for recovery & trial-abuse detection.
- **Source:** `backend/prisma/schema.prisma:532-546`; SQLite v4 `migrations.ts:372-381`. Constraints: UNIQUE `(user_id, device_fingerprint)`; index `(device_fingerprint)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Device UUID |
| `user_id` | `String` / `TEXT` | No | `users.id` (`CASCADE`, PG only) | No | — | Comp. | Owning user |
| `device_fingerprint` | `String` / `TEXT` | No | No | No | — | Comp. | Client device identifier |
| `last_seen_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Last contact timestamp |
| `status` | `String` / `TEXT` | No | No | No | `"ACTIVE"` | No | `ACTIVE` \| `REVOKED` |
| `registered_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Registration timestamp |

### 5.27 `license_activations` (`LicenseActivation`)
- **Purpose:** History of active/deactivated/revoked device bindings for a shop license.
- **Source:** `backend/prisma/schema.prisma:548-563`; SQLite v4 `migrations.ts:382-392`. Indexes: `(shop_license_id, status)`, PG `(device_id, status)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Activation UUID |
| `shop_license_id` | `String` / `TEXT` | No | `licenses.id` (`CASCADE`) | No | — | No | Bound shop license |
| `device_id` | `String` / `TEXT` | No | `devices.id` (`CASCADE`) | No | — | No | `devices.id` UUID |
| `activated_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Activation time |
| `deactivated_at` | `DateTime` / `TEXT` | No | No | Yes | `NULL` | No | Deactivation/transfer time |
| `status` | `String` / `TEXT` | No | No | No | `"ACTIVE"` | No | `ACTIVE` \| `DEACTIVATED` \| `REVOKED` |

### 5.28 `license_audit_logs` (`LicenseAuditLog`)
- **Purpose:** Append-only audit trail for trial, payment, activation, transfer, revocation, refund, and admin actions.
- **Source:** `backend/prisma/schema.prisma:565-581`; SQLite v4 `migrations.ts:393-405`. Indexes: `(shop_id, created_at)`, PG `(target_user_id, created_at)`, PG `(action, created_at)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` / `TEXT` | Yes | No | No | `uuid()` | Yes | Log UUID |
| `actor_user_id` | `String` / `TEXT` | No | No (weak ref) | Yes | `NULL` | No | Admin/user performing action |
| `target_user_id` | `String` / `TEXT` | No | No (weak ref) | Yes | `NULL` | No | Affected user |
| `shop_id` | `String` / `TEXT` | No | No (weak ref) | Yes | `NULL` | No | Affected shop |
| `shop_license_id` | `String` / `TEXT` | No | No (weak ref) | Yes | `NULL` | No | Affected license |
| `payment_id` | `String` / `TEXT` | No | No (weak ref) | Yes | `NULL` | No | Related payment |
| `device_id` | `String` / `TEXT` | No | No (weak ref) | Yes | `NULL` | No | Device ID/fingerprint |
| `action` | `String` / `TEXT` | No | No | No | — | No | Action enum string |
| `metadata` | `Json` / `TEXT` | No | No | Yes | `NULL` | No | Event details JSON |
| `created_at` | `DateTime` / `TEXT` | No | No | No | `now()` | No | Event timestamp |

### 5.29 `activation_codes` (`ActivationCode`) — PG Only
- **Purpose:** Single-use hashed activation codes issued by platform admins.
- **Source:** `backend/prisma/schema.prisma:583-598`. Indexes: UNIQUE `code_hash`; index `(status)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` | Yes | No | No | `uuid()` | Yes | Code UUID |
| `code_hash` | `String` | No | No | No | — | Yes | SHA-256 of normalized code |
| `code_hint` | `String` | No | No | No | — | No | Masked display hint |
| `fee_amount` | `Decimal(12,2)` | No | No | No | `200` | No | Code fee amount |
| `currency` | `String` | No | No | No | `"ETB"` | No | Currency |
| `status` | `String` | No | No | No | `"unused"` | No | `unused` \| `redeemed` \| `revoked` |
| `redeemed_shop_id` | `String` | No | No (logical) | Yes | `NULL` | No | Shop that redeemed it |
| `redeemed_at` | `DateTime` | No | No | Yes | `NULL` | No | Redemption timestamp |
| `issued_by_admin_id` | `String` | No | No (logical) | Yes | `NULL` | No | Issuing admin |
| `notes` | `String` | No | No | Yes | `NULL` | No | Batch notes |
| `created_at` | `DateTime` | No | No | No | `now()` | No | Created timestamp |

### 5.30 `payment_submissions` (`PaymentSubmission`) — PG Only
- **Purpose:** Manual SaaS Premium payment submissions and uploaded receipt evidence.
- **Source:** `backend/prisma/schema.prisma:600-626`. Constraints: `@@unique([paymentMethod, transactionNumber])`; indexes `(user_id, status)`, `(shop_id, status)`, `(status, payment_method)`, `(transaction_number)`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` | Yes | No | No | `uuid()` | Yes | Submission UUID |
| `user_id` | `String` | No | `users.id` (`CASCADE`) | No | — | No | Submitting user |
| `shop_id` | `String` | No | No (logical) | Yes | `NULL` | No | Target shop to activate |
| `full_name` | `String` | No | No | No | — | No | Payer full name |
| `payment_method` | `String` | No | No | No | — | Comp. | `CBE` \| `Telebirr` \| `E-Birr` \| `Coopebirr` |
| `verification_method` | `String` | No | No | No | — | No | `transaction_info` \| `screenshot` |
| `transaction_number` | `String` | No | No | Yes | `NULL` | Comp. | SMS/bank reference |
| `amount_paid` | `Decimal(12,2)` | No | No | No | — | No | Paid amount |
| `currency` | `String` | No | No | No | `"ETB"` | No | Currency |
| `receipt_image_url` | `String` | No | No | Yes | `NULL` | No | Uploaded receipt URL |
| `status` | `String` | No | No | No | `"pending"` | No | `pending` \| `approved` \| `rejected` \| `refunded` |
| `admin_note` | `String` | No | No | Yes | `NULL` | No | Reviewer note/reason |
| `reviewed_by_admin_id` | `String` | No | No (logical) | Yes | `NULL` | No | Admin reviewer ID |
| `reviewed_at` | `DateTime` | No | No | Yes | `NULL` | No | Review timestamp |
| `created_at` | `DateTime` | No | No | No | `now()` | No | Created timestamp |
| `updated_at` | `DateTime` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.31 `payment_accounts` (`PaymentAccount`) — PG Only
- **Purpose:** Official receiving bank/mobile-money accounts displayed on mobile Pay screen.
- **Source:** `backend/prisma/schema.prisma:628-640`. Constraints: UNIQUE `provider_key`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` | Yes | No | No | `uuid()` | Yes | Account UUID |
| `provider_key` | `String` | No | No | No | — | Yes | `Telebirr` \| `CBE` \| `E-Birr` \| `Coopebirr` |
| `display_name` | `String` | No | No | No | — | No | Label |
| `account_type` | `String` | No | No | No | — | No | `Bank Transfer` \| `Mobile Money` |
| `account_number` | `String` | No | No | No | — | No | Phone/account number |
| `account_name` | `String` | No | No | No | — | No | Holder name |
| `is_active` | `Boolean` | No | No | No | `true` | No | Visibility flag |
| `sort_order` | `Int` | No | No | No | `0` | No | Order |
| `updated_at` | `DateTime` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.32 `app_settings` (`AppSetting`)
- **Purpose:** Key-value store for global SaaS config (PG) and local app preferences/clock guard (SQLite: `language`, `onboarding_completed`, `shop_setup_completed`, `last_backup_at_*`, `last_seen_timestamp`, `shared_trial_ends_at`, `remote_license_config`, legacy `free_uses_used_*`).
- **Source:** `backend/prisma/schema.prisma:642-648`; SQLite v2 `migrations.ts:240-244`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `key` | `String` / `TEXT` | Yes | No | No | — | Yes | Setting key |
| `value` | `String` / `TEXT` | No | No | No | — | No | Setting value / JSON |
| `updated_at` | `DateTime` / `TEXT` | No | No | No | `@updatedAt` | No | Updated timestamp |

### 5.33 `app_installs` (`AppInstall`) — PG Only
- **Purpose:** Anonymous first-launch install counter.
- **Source:** `backend/prisma/schema.prisma:650-658`. Constraints: UNIQUE `device_id`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `id` | `String` | Yes | No | No | `uuid()` | Yes | Install UUID |
| `device_id` | `String` | No | No | No | — | Yes | Random install UUID |
| `platform` | `String` | No | No | No | `"android"` | No | Client platform |
| `app_version` | `String` | No | No | No | `"1.0.0"` | No | App version |
| `created_at` | `DateTime` | No | No | No | `now()` | No | First ping timestamp |

### 5.34 `schema_migrations` — SQLite Only
- **Purpose:** Tracks applied SQLite migration versions.
- **Source:** `src/database/migrations.ts:361-365`.

| Column | Data Type | Primary Key | Foreign Key | Nullable | Default | Unique | Description |
|---|---|---|---|---|---|---|---|
| `version` | `INTEGER` | Yes | No | No | — | Yes | Migration version (`1`–`4`) |
| `name` | `TEXT` | No | No | No | — | No | Migration name |
| `applied_at` | `TEXT` | No | No | No | — | No | Applied ISO timestamp |

---

## 6. Primary Keys and Foreign Keys

- **All PKs** are UUID strings (`String @id @default(uuid())` / `TEXT PRIMARY KEY`), except `refresh_tokens.token_hash`, `app_settings.key`, and `schema_migrations.version` (`INTEGER`).
- **Delete rules:**
  - `ON DELETE CASCADE`: All shop-owned operational tables (`shop_users`, `categories`, `products`, `variants`, `units`, `serials`, `customer_prices`, `customers`, `suppliers`, `purchases`, `purchase_items`, `sales`, `sale_items`, `payments`, `expenses`, `stock_movements`, `sync_outbox`, `sync_metadata`, `licenses`), `refresh_tokens`, `business_subcategories`, `account_trials`, `devices`, `license_activations`, `payment_submissions`.
  - `ON DELETE RESTRICT`: `shops.owner_id → users`, `products.category_id → categories`, `purchases.supplier_id → suppliers`, `sales.customer_id → customers`, `purchase_items.product_id → products`, `sale_items.product_id → products`, `stock_movements.product_id → products`.
  - `ON DELETE SET NULL`: `shops.business_category_id`, `shops.business_subcategory_id`, `product_serials.variant_id` (PG), `payments.sale_id`, `payments.purchase_id`.
- **Update behavior:** Default PostgreSQL/SQLite `NO ACTION` / Prisma default `CASCADE` in SQL migration files.

---

## 7. Relationships and Cardinality

- **One-to-One:** `users ↔ account_trials`, `shops ↔ sync_metadata`, `shops ↔ licenses`, `payment_submissions ↔ licenses` (logical via `payment_id @unique`).
- **One-to-Many:** `users → shops` (owned), `users → refresh_tokens`, `users → devices`, `users → payment_submissions`, `business_categories → business_subcategories`, `shops → categories/products/customers/suppliers/purchases/sales/payments/expenses/stock_movements/sync_outbox`, `categories → products`, `products → variants/units/serials/customer_prices/purchase_items/sale_items/stock_movements`, `customers → sales/customer_prices`, `suppliers → purchases`, `purchases → purchase_items/payments`, `sales → sale_items/payments`, `licenses → license_activations`, `devices → license_activations`.
- **Many-to-Many:** `users ↔ shops` via `shop_users`.

---

## 8. Entity Relationship Diagrams

### 8.1 Server Database (PostgreSQL / Prisma)
```mermaid
erDiagram
  users ||--o{ refresh_tokens : "authenticates"
  users ||--o{ shops : "owns"
  users ||--o{ shop_users : "joins"
  users ||--o| account_trials : "has one"
  users ||--o{ devices : "registers"
  users ||--o{ payment_submissions : "submits"

  business_categories ||--o{ business_subcategories : "contains"
  business_categories ||--o{ shops : "classifies"
  business_subcategories ||--o{ shops : "refines"

  shops ||--o{ shop_users : "members"
  shops ||--o{ categories : "owns"
  shops ||--o{ products : "owns"
  shops ||--o{ customers : "owns"
  shops ||--o{ suppliers : "owns"
  shops ||--o{ purchases : "owns"
  shops ||--o{ sales : "owns"
  shops ||--o{ payments : "owns"
  shops ||--o{ expenses : "owns"
  shops ||--o{ stock_movements : "owns"
  shops ||--o{ sync_outbox : "logs"
  shops ||--o| sync_metadata : "cursor"
  shops ||--o| licenses : "entitlement"

  categories ||--o{ products : "groups"
  products ||--o{ product_variants : "variants"
  products ||--o{ product_units : "units"
  products ||--o{ product_serials : "serials"
  products ||--o{ customer_product_prices : "custom_prices"
  products ||--o{ purchase_items : "bought"
  products ||--o{ sale_items : "sold"
  products ||--o{ stock_movements : "tracks"
  product_variants ||--o{ product_serials : "optional"
  customers ||--o{ sales : "optional"
  customers ||--o{ customer_product_prices : "negotiated"
  suppliers ||--o{ purchases : "supplies"
  purchases ||--o{ purchase_items : "lines"
  purchases ||--o{ payments : "optional"
  sales ||--o{ sale_items : "lines"
  sales ||--o{ payments : "optional"
  licenses ||--o{ license_activations : "binds"
  devices ||--o{ license_activations : "activates"
```

### 8.2 Client Local Database (SQLite) & Connection to Server
SQLite mirrors the shop-scoped tables (`shops`, `shop_users`, `categories`, `products`, `product_variants`, `product_units`, `product_serials`, `customer_product_prices`, `customers`, `suppliers`, `purchases`, `purchase_items`, `sales`, `sale_items`, `payments`, `expenses`, `stock_movements`, `sync_outbox`, `sync_metadata`, `licenses`, `account_trials`, `devices`, `license_activations`, `license_audit_logs`, minimal `users`) plus local `app_settings` and `schema_migrations`.
**Data bridge:** REST APIs connect the two databases via:
- Sync: `POST /api/v1/shops/:shopId/sync/push` & `GET /api/v1/shops/:shopId/sync/pull`
- Auth: `POST /api/v1/auth/register`, `/login`, `/refresh`
- Licensing & Payments: `GET /api/v1/payment-accounts`, `POST /api/v1/payments/submit`, `GET /api/v1/payments/my-status`, `POST /api/v1/shops/:shopId/licenses/redeem`

---

## 9. Data Access Architecture

- **Frontend:** UI screens → Zustand store (`usePrototypeStore`) → immediate optimistic memory update + fire-and-forget `foundationPersistence` / `businessPersistence` → `enqueueDatabaseTask()` FIFO queue → SQLite repositories (`sqliteRepositories.ts`, `businessRepositories.ts`, `syncRepositories.ts`).
- **Backend:** Express routers (`authRoutes`, `shopRoutes`, `syncRoutes`, `paymentRoutes`, `adminRoutes`) → middleware (`requireAuth`, `requireShopMember`, `requirePlatformAdmin`, `createRateLimiter`) → `BackendStore` interface → `PrismaBackendStore` (PostgreSQL) or `InMemoryBackendStore`.
- **Transactions:** SQLite uses `db.withTransactionAsync(...)` serialized by `writeQueue` (`src/database/client.ts:26-38`); Prisma uses `this.prisma.$transaction(...)` for `createShop`, `ensureAccountTrial`, `redeemActivationCode`, `approvePaymentSubmission`, `revokeShopLicense`, `refundShopLicense`, `restoreShopLicense`, `transferLicenseDevice`, and `transferShopOwnership`.
- **Validation:** `zod` schemas at API boundaries, React Hook Form + Zod on mobile forms, `zod` validation on backup import.
- **Connection management:** Singleton `dbInstance` / `initPromise` on client (`src/database/client.ts:24-73`); single `PrismaClient` instance passed into `PrismaBackendStore` in `backend/src/server.ts:12`.

---

## 10. Offline Database Architecture

- File: `digital_shop_book.db` (`src/database/client.ts:6`).
- Pragmas: `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;` (`client.ts:61-62`).
- Boot sequence: `bootstrapApp()` runs migrations → seeds clean starter shop/categories/trial if empty → loads all shop collections into Zustand → syncs remote license config & payment status non-blockingly.
- Local auth & PIN: Stored in `expo-secure-store` (`src/services/authService.ts:7-13`), not in SQLite.
- Offline clock guard: `last_seen_timestamp` stored in SQLite `app_settings`, updated on launch, foreground resume, 60s active interval, and online server-time responses.

---

## 11. Synchronization and Conflict Resolution

- **Push (`src/services/syncService.ts:87-127`, `backend/src/repositories/prismaStore.ts:994-1031`):** Reads up to 100 `'pending'` rows from local `sync_outbox`, posts to `/sync/push`, backend deduplicates by `idempotencyKey` and inserts into PG `sync_outbox` with `syncStatus: 'synced'`. Client marks pushed rows `'synced'` or increments `retry_count` on failure.
- **Pull (`src/services/syncService.ts:129-155`, `prismaStore.ts:1033-1055`):** Fetches PG `sync_outbox` rows using offset `skip: sinceCursor` ordered by `createdAt ASC`.
- **Apply (`src/database/repositories/syncRepositories.ts:186-284`):** Only handles `customer`, `supplier`, and `product` via `ON CONFLICT(id) DO UPDATE` (**naive Last-Write-Wins** — no version column, no timestamp check, no conflict log). Does **not** apply `sales`, `purchases`, `payments`, `expenses`, `stock_movements`, or v3 extension tables.
- **Same-device echo:** Comment on `syncService.ts:147` mentions avoiding re-applying local mutations, but the code calls `applyPulledEvents` unconditionally without filtering by `deviceId`.

---

## 12. Backup and Restore

- **Format (`src/services/backupService.ts:18-183`):** Versioned JSON envelope (`schemaVersion: 2`, `appVersion`, `exportedAt`, `checksum`, `data`). Also accepts legacy v1 flat JSON (unverified checksum).
- **Checksum:** Custom deterministic 64-bit hash (`DSB-xxxxxxxx-xxxxxxxx`, `backupService.ts:76-88`) — catches corruption/accidental edits, **not** cryptographic tampering or encryption.
- **Contents included:** `shop`, `categories`, `products`, `customers`, `suppliers`, `sales`, `purchases`, `payments`, `expenses`, `stockMovements`.
- **Omitted from backups:** `productVariants`, `productUnits`, `productSerials`, `customerPrices`, `licenses`, `account_trials`, `devices`, `sync_outbox`.
- **Cloud/Drive backup:** Supported via `cloudBackupService.ts` and `googleDriveBackupService.ts` (outside local DB schema).

---

## 13. Business Data Flow

- **Users & Auth:** `users` + `refresh_tokens` (PG); `expo-secure-store` for local PIN/recovery/session.
- **Shops & Ownership:** `shops` + `shop_users` (multi-tenant boundary).
- **Products & Categories:** `categories` → `products` → optional `product_variants`, `product_units`, `product_serials`, `customer_product_prices`.
- **Stock & Inventory:** Cached on `products.current_stock` / `product_variants.current_stock`; audited in `stock_movements`.
- **Sales & Purchases:** `sales` → `sale_items` (+ `unit_cost_snapshot`); `purchases` → `purchase_items`; linked optional `payments`.
- **Customer & Supplier Debts:** **Derived (not stored as a balance column)** from `sales`/`purchases` (`total_amount - paid_amount`) minus allocated/inbound/outbound `payments`.
- **Expenses & Profit Reports:** Derived from `sales` + `sale_items.unit_cost_snapshot` (COGS) minus `expenses`.
- **Trial & Premium:** `account_trials` (account-level 15-day trial) + `licenses` (shop-level `LIFETIME`, `expires_at = NULL`) + `payment_submissions` + `activation_codes` + `devices` + `license_activations` + `license_audit_logs`.
- **Settings & Install Telemetry:** `app_settings` (both DBs) and `app_installs` (PG).

---

## 14. Data Integrity Audit

| # | Finding | Evidence | Risk | Consequence | Recommended Solution |
|---|---|---|---|---|---|
| 1 | `payment_submissions` unique constraint blocks resubmitting corrected refs after `'rejected'` | `schema.prisma:620`, `20261226_final_licensing_architecture/migration.sql:33-34` | **High** | Legitimate customer whose submission was rejected cannot resubmit the same transaction ref | Replace with partial unique index `WHERE status <> 'rejected' AND transaction_number IS NOT NULL` |
| 2 | `pushSyncBatch` never materializes synced rows into PG business tables | `prismaStore.ts:994-1031` | **High** | Server reports/REST endpoints (`GET /shops/:id/products`, etc.) stay stale relative to `sync_outbox` | Materialize mutations transactionally into target tables or explicitly document outbox as event-relay only |
| 3 | `pullSyncEvents` uses offset `skip: sinceCursor` ordered by `createdAt` | `prismaStore.ts:1033-1055` | **High** | Events with identical timestamps or deletions can be skipped or duplicated across devices | Add monotonic `BIGSERIAL` sequence cursor column on `sync_outbox` |
| 4 | `getShopLicense` omits v4 licensing columns | `prismaStore.ts:1068-1083` | **Medium** | `GET /shops/:shopId/license` omits `ownerId`, `licenseType`, `purchasedAt`, `paymentId`, `expiresAt`, `updatedAt` | Replace manual mapping with `this.mapLicense(l)` |
| 5 | `transferShopOwnership` doesn't update `licenses.owner_id` | `prismaStore.ts:1088-1125`, `inMemoryStore.ts:730-756` | **Medium** | Stale `owner_id` on `licenses` and wrong target in audit logs after ownership transfer | Update `licenses.owner_id` inside the same transaction |
| 6 | SQLite missing `UNIQUE` constraints present in PG | `migrations.ts:40-48, 293-340, 361` (`shop_users`, `product_units`, `product_serials`, `customer_product_prices`, `licenses.payment_id`) | **Medium** | Duplicate rows possible locally | Add unique indexes in a future SQLite v5 migration after deduping |
| 7 | Missing formal FKs on `payment_submissions.shop_id`, `licenses.payment_id`, `licenses.owner_id`, `activation_codes.redeemed_shop_id` | `schema.prisma:506-626` | **Medium** | Possible orphaned IDs if deleted outside app flows | Add nullable FKs with `ON DELETE SET NULL` |
| 8 | Missing `UNIQUE` on `sales(shop_id, invoice_number)` and `purchases(shop_id, purchase_number)` | `schema.prisma:319-381` | **Low–Medium** | Duplicate invoice/purchase numbers under concurrency | Add composite unique indexes (confirm opening-debt prefix format first) |
| 9 | Missing `product_serials.variant_id` FK in SQLite | `migrations.ts:313` | **Low** | Orphaned `variant_id` if variant deleted locally | Add FK in SQLite table rebuild if needed |
| 10 | `backupService` omits v3 extension tables | `backupService.ts:18-29` | **Medium–High** | Restoring a backup loses variants, unit conversions, serials/IMEIs, and customer-specific prices | Include v3 tables in backup schema v3 (keeping v1/v2 import compatible) |

---

## 15. Security Audit

| # | Finding | Evidence | Risk | Consequence | Recommended Solution |
|---|---|---|---|---|---|
| 1 | Hardcoded fallback admin seed password `'Nadhii@12'` | `backend/src/server.ts:17` | **High** | Predictable admin login if `ADMIN_SEED_PASSWORD` is omitted | Require `ADMIN_SEED_PASSWORD` explicitly; skip seeding or fail fast in production |
| 2 | Non-cryptographic JS hash & `Math.random()` salt fallback | `src/utils/crypto.ts:38-57` | **Medium** | Weak PIN/recovery hashing if native `expo-crypto` unexpectedly throws | Throw error on production native failure instead of downgrading to weak hash |
| 3 | Hardcoded `DEFAULT_DEMO_RECOVERY_KEY = 'HARAR-2026'` & `defaultPin = '1234'` | `src/services/authService.ts:15, 99` | **Medium** | If demo helper is ever called in production, credentials are predictable | Ensure demo initializer is disabled in production builds |
| 4 | Backup checksum is non-cryptographic FNV/hash without encryption | `src/services/backupService.ts:76-88` | **Low–Medium** | Backups are plaintext JSON and checksum is forgeable | Document clearly; optionally add password-based encryption later |
| 5 | Client-side clock/device ID limits | `src/services/licensePolicy.ts:15-22` | **Low–Medium** | Rooted/jailbroken devices can tamper with local storage/clock before first server contact | Inherent offline-first trade-off; keep server authoritative on sync & payment |
| 6 | Server-side shop CRUD routes lack expired-trial entitlement middleware | `backend/src/routes/shopRoutes.ts:248-470` | **Medium** | Modified client calling API directly after trial expiry can still mutate records | Add `requireShopEntitlement(store)` middleware on write routes |
| 7 | `NODE_ENV` guard in `backend/src/config.ts:6-13` | `config.ts:6-21` | **Low** | Dev secret fallbacks allowed if `NODE_ENV=development` is accidentally deployed | Ensure deployment enforces `NODE_ENV=production` |
| 8 | **Verified positives:** bcrypt (cost 10) passwords, hashed refresh tokens, hashed activation codes, hashed admin 2FA recovery codes, salted SHA-256 PINs, `requireShopMember` tenant isolation, `requirePlatformAdmin` | `utils/auth.ts:34-44`, `middleware/auth.ts:14-102`, `authService.ts:87-176` | — | Strong baseline credential & tenant security | Maintain |

---

## 16. Migration History

### PostgreSQL (`backend/prisma/migrations/`) — Execution Order
1. **`20261202_five_category_platform/migration.sql`** — Creates `business_categories`, `business_subcategories`, `product_variants`, `product_units`, `product_serials`, `customer_product_prices`; adds category/extension columns to `shops`, `products`, `purchase_items`, `sale_items`. Non-destructive (`IF NOT EXISTS`).
2. **`20261203_app_installs/migration.sql`** — Creates `app_installs` + unique `device_id` index. Non-destructive.
3. **`20261204_admin_2fa/migration.sql`** — Adds `two_factor_enabled`, `two_factor_secret`, `two_factor_recovery_codes` to `users`. Non-destructive.
4. **`20261204_refresh_tokens/migration.sql`** — Creates `refresh_tokens` with FK to `users` and `user_id` index. Non-destructive.
5. **`20261226_final_licensing_architecture/migration.sql`** — Creates `account_trials`, `devices`, `license_activations`, `license_audit_logs`; adds columns/indexes to `licenses` and `payment_submissions`; backfills `licenses.owner_id` and `account_trials` preserving earliest legacy `trial_ends_at`. **Caution:** Unique index `(payment_method, transaction_number)` will fail on existing databases if duplicate non-null transaction numbers already exist — deduplicate or switch to a partial unique index before deploying.
- **Note:** Initial base-table migration (`users`, `shops`, `products`, etc.) is **NOT FOUND** in `backend/prisma/migrations/` (implies DB was originally created with `prisma db push` or an earlier unversioned migration).

### SQLite (`src/database/migrations.ts`) — Current Version: **`4`**
1. **v1 (`initial_17_core_tables`)** — Creates 17 core tables + 8 indexes.
2. **v2 (`app_settings_and_hybrid_license_fields`)** — Creates `app_settings`; adds 5 columns to `licenses`.
3. **v3 (`five_category_multi_business_extensions`)** — Extends `shops`, `products`, `purchase_items`, `sale_items`; creates 4 extension tables + 4 indexes.
4. **v4 (`final_licensing_architecture`)** — Adds 5 columns to `licenses`; creates `account_trials`, `devices`, `license_activations`, `license_audit_logs` + 3 indexes. All transactional, zero destructive statements.

---

## 17. Database Normalization Assessment

- **Overall:** Well-normalized (3NF) across transactional entities (`sales`/`sale_items`, `purchases`/`purchase_items`, `products`/`variants`/`units`/`serials`), with intentional accounting snapshots (`product_name`, `unit_cost_snapshot`, `variant_label`).
- **Controlled denormalizations:** `products.current_stock`, `product_variants.current_stock`, `shops.owner_name`, `users.subscription_status`, `licenses.trial_ends_at`.
- **Naming ambiguity:** `licenses.device_id` stores a raw fingerprint string while `license_activations.device_id` stores a `devices.id` UUID. `payments` (shop ledger) vs `payment_submissions` (SaaS billing) are well separated but similarly named.

---

## 18. Performance and Indexing Assessment

- **Well-indexed:** Most `(shop_id, ...)` listing/filtering queries, `idempotency_key`, `code_hash`, `account_trials.user_id`, `licenses.shop_id`, `license_audit_logs`.
- **Missing beneficial indexes:**
  - `products (shop_id, barcode)` for POS barcode lookup.
  - `payments (sale_id)` and `payments (purchase_id)` for invoice repayment joins.
  - `sales (customer_id)` and `purchases (supplier_id)` for party ledger views.
  - `shops (owner_id)` for multi-shop owner lookups.

---

## 19. Multi-Shop and Tenant Isolation Assessment

- Every operational table carries `shop_id` with `ON DELETE CASCADE` (except `purchase_items`/`sale_items`, scoped via parent `purchase`/`sale`).
- Backend enforces tenant isolation via `requireShopMember` (`backend/src/middleware/auth.ts:71-102`).
- **Potential leakage check:** `GET /api/v1/payments/my-status` now evaluates the requested `shopId` license independently (`prismaStore.ts:1525-1555`), so Shop A's `active` license does not activate Shop B. However, legacy `users.subscription_status` is still set to `'active'` upon approval — avoid reading `user.subscriptionStatus` for shop access decisions.
- **SQLite switching:** `usePrototypeStore.switchShop()` filters in-memory collections by `shopId`; `businessPersistence` persists per `shopId`.

---

## 20. Existing Database Strengths

- Dual offline-first SQLite + PostgreSQL design with shared domain model.
- `PRAGMA foreign_keys = ON`, WAL mode, and serialized FIFO SQLite task queue.
- Strong financial precision on server (`Decimal(12,2)` / `Decimal(12,4)`) and historical cost/name snapshots.
- Comprehensive licensing audit trail (`license_audit_logs`) and unique constraints protecting one trial per account and one payment per shop.
- Purely additive migrations preserving existing customer data and legacy `trial_ends_at` values.
- Strong credential hygiene (bcrypt, hashed refresh tokens, hashed codes, TOTP 2FA).

---

## 21. Identified Problems and Risks

See full evidence tables in Sections 14 and 15. Highest-priority items:
1. Hardcoded fallback admin seed password (`backend/src/server.ts:17`).
2. `sync_outbox` push does not materialize business entities in PostgreSQL; pull only covers 3 entity types using offset pagination (`prismaStore.ts:994-1055`, `syncRepositories.ts:186-284`).
3. `payment_submissions` unique index blocks resubmitting rejected transaction references.
4. Backups omit v3 extension tables (`productVariants`, `productUnits`, `productSerials`, `customerPrices`).
5. SQLite v4 tables (`account_trials`, `devices`, `license_activations`, `license_audit_logs`) exist in schema but client still stores trial/clock state in `app_settings`.
6. No initial PostgreSQL baseline migration file found in `backend/prisma/migrations/`.

---

## 22. Recommended Improvements (Proposed — NOT Applied)

| Priority | Mandatory? | Problem & Proposed Solution | Affected Files / Tables | Migration Risk |
|---|---|---|---|---|
| **P1** | Mandatory | Remove hardcoded `'Nadhii@12'` fallback; require `ADMIN_SEED_PASSWORD` env var | `backend/src/server.ts` | None |
| **P1** | Mandatory | Replace unique index on `payment_submissions(payment_method, transaction_number)` with partial unique index `WHERE status <> 'rejected' AND transaction_number IS NOT NULL` | `backend/prisma/migrations/...`, `payment_submissions` | Low (additive index swap) |
| **P1** | Mandatory | Fix `getShopLicense` to use `this.mapLicense(l)` and update `licenses.owner_id` inside `transferShopOwnership` | `backend/src/repositories/prismaStore.ts`, `inMemoryStore.ts` | None |
| **P1** | Mandatory | Add `requireShopEntitlement` middleware on backend shop write routes | `backend/src/routes/shopRoutes.ts`, `middleware/auth.ts` | Low |
| **P2** | Recommended | Include v3 product extension tables in `backupService` (schemaVersion 3) | `src/services/backupService.ts` | None (keep v1/v2 import) |
| **P2** | Recommended | Replace offset `skip: sinceCursor` with monotonic `BIGSERIAL` cursor on `sync_outbox` and filter same-device echoes | `schema.prisma`, `prismaStore.ts`, `syncService.ts` | Medium |
| **P2** | Recommended | Add missing indexes: `products(shop_id, barcode)`, `payments(sale_id)`, `payments(purchase_id)`, `sales(customer_id)`, `purchases(supplier_id)`, `shops(owner_id)` | New Prisma + SQLite migration | Low |
| **P2** | Recommended | Add SQLite v5 unique indexes matching PG (`shop_users`, `product_units`, `product_serials`, `customer_product_prices`, `licenses.payment_id`) | `src/database/migrations.ts` | Medium (dedupe existing rows first) |
| **P3** | Optional | Fail loudly instead of falling back to weak JS hash / `Math.random()` in production | `src/utils/crypto.ts` | None |
| **P3** | Optional | Clarify/rename `licenses.device_id` → `last_device_fingerprint` in future major version | `schema.prisma`, `migrations.ts` | Medium (code + API rename) |

---

## 23. Unknown and Unverified Areas

- **Live production PostgreSQL state:** `NOT VERIFIED` — no `DATABASE_URL` was accessible in this environment; duplicate rows, actual table row counts, existing indexes, and applied migration history on production are **UNKNOWN**.
- **Initial PostgreSQL baseline migration:** `NOT FOUND` in `backend/prisma/migrations/` (only incremental migrations from `20261202` onward exist).
- **Production SQLite devices:** `UNKNOWN` whether any existing user devices have duplicate rows in tables lacking SQLite `UNIQUE` constraints.
- **Cloud Backup / Google Drive server storage:** Exact remote payload retention policies and Google Drive quota handling were not audited in depth.

---

## 24. Source File Reference Index

- `backend/prisma/schema.prisma` (lines 1–658)
- `backend/prisma/migrations/20261202_five_category_platform/migration.sql`
- `backend/prisma/migrations/20261203_app_installs/migration.sql`
- `backend/prisma/migrations/20261204_admin_2fa/migration.sql`
- `backend/prisma/migrations/20261204_refresh_tokens/migration.sql`
- `backend/prisma/migrations/20261226_final_licensing_architecture/migration.sql`
- `backend/src/config.ts`, `backend/src/server.ts`, `backend/src/app.ts`
- `backend/src/middleware/auth.ts`, `backend/src/utils/auth.ts`
- `backend/src/repositories/types.ts`, `prismaStore.ts`, `inMemoryStore.ts`
- `backend/src/routes/authRoutes.ts`, `shopRoutes.ts`, `syncRoutes.ts`, `paymentRoutes.ts`, `adminRoutes.ts`
- `src/database/client.ts`, `src/database/migrations.ts`, `src/database/seed.ts`
- `src/database/repositories/sqliteRepositories.ts`, `businessRepositories.ts`, `syncRepositories.ts`
- `src/services/appBootstrap.ts`, `authService.ts`, `backupService.ts`, `syncService.ts`, `licensePolicy.ts`, `foundationPersistence.ts`, `manualPaymentService.ts`
- `src/utils/crypto.ts`, `src/store/usePrototypeStore.ts`
- `admin-web/src/api/adminApi.ts`

---

## 25. Final Database Assessment

Digital Shop Book has a **solid, well-structured, multi-tenant, offline-first database foundation** that cleanly supports 5 business categories, accurate COGS/debt accounting, and a secure account-trial + shop-lifetime-license model. **No schema rebuild is needed.** Addressing the targeted P1 fixes (removing the hardcoded admin seed password, converting the `payment_submissions` unique index to a partial index, fixing `getShopLicense` and `transferShopOwnership`, and adding server-side entitlement middleware) plus extending backups/sync coverage will bring the database architecture to production-hardened maturity.
