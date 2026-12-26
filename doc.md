# Digital Shop Book (`ShopAPP`) — Complete System Documentation

**Digital Shop Book** is an offline-first, multi-tenant retail & business management platform (POS, inventory, customer/supplier credit ledger, purchases, expenses, reporting, cloud sync, and SaaS licensing) built for small and medium businesses, supporting **English (`en`)**, **Amharic (`am`)**, and **Afaan Oromo (`om`)**.

The repository consists of three applications:
1. **Mobile & Web Client (`src/`)** — Expo / React Native (`expo-router`, `zustand`, `expo-sqlite`, `expo-secure-store`, `i18next`).
2. **Backend API (`backend/`)** — Express 5 + TypeScript + Prisma ORM (PostgreSQL) + JWT/TOTP/Multer/Nodemailer.
3. **Platform Admin Web Dashboard (`admin-web/`)** — React + Vite dashboard for the app owner / platform administrator.

---

## 1. App Overview & Core Functionality

### 1.1 Supported Business Categories (5-Category Platform)
Shops choose a business category and subcategory during setup, which configures `businessModel` (`product | service | hybrid`) and 10 feature flags (`BusinessFeatureConfig` in `backend/src/constants/businessCategories.ts` & `src/constants/businessCategories.ts`):

| Category Key | Name | Enabled Features by Default |
|---|---|---|
| `general_grocery` | General Store / Grocery | `enableBarcode`, `enableExpiry` |
| `clothing_fashion` | Clothing & Fashion | `enableVariants`, `enableMultipleImages` |
| `electronics_mobile` | Electronics & Mobile | `enableBarcode`, `enableSerialImei`, `enableWarranty`, `enableVariants` |
| `wholesale_bulk` | Wholesale & Bulk Store | `enableBarcode`, `enableWholesalePricing`, `enableCustomerPricing`, `enableUnitConversions` |
| `hardware_building` | Hardware & Building Materials | `enableWholesalePricing`, `enableUnitConversions`, `enableWeightLength` |

### 1.2 Core Functional Modules
- **Offline-First POS & Sales**: Fast cart checkout, discount, partial/credit payments (`cash`, `credit`, `mobile_money`, `bank_transfer`), multi-tier pricing (`retail`, `wholesale`, `customer_specific`), unit conversions, variant selection, and serial/IMEI tracking.
- **Inventory & Stock Control**: Products, categories, low-stock & out-of-stock alerts, manual stock adjustments, full `stock_movements` audit ledger, product variants (size/color/SKU), product units (conversion factors), and serial/IMEI lifecycle (`in_stock`, `sold`, `returned`, `warranty_claim`).
- **Purchases & Suppliers**: Supplier directory, purchase recording with cost updates, partial/credit supplier payments, and expiry dates.
- **Customers & Debt Ledger (Khata)**: Customer directory, receivables/payables calculation, direct debt recording, and inbound/outbound payment settlements.
- **Expenses & Financial Reports**: Categorized business expenses, profit/loss & top-products reporting (`today`, `week`, `month`, `all`), and shareable text summaries.
- **Local Security & Cloud Auth**: 4-digit offline PIN + recovery key (`expo-secure-store`), email OTP PIN reset, cloud account registration/login (JWT access + refresh tokens), and TOTP 2FA with recovery codes for admins.
- **Offline Sync & Backups**: Transactional `sync_outbox` with idempotency keys, batch push/pull sync, local JSON backup export/import with SHA-256 checksums, cloud backup, and Google Drive backup integration.
- **SaaS Licensing & Manual Payments**: 3-tier license (`trial`, `free_basic`, `active`), free-tier quotas, offline/online activation code redemption (`DSB-XXXX-XXXX`), and manual payment verification (`CBE`, `Telebirr`, `E-Birr`, `Coopebirr`) via transaction number or receipt screenshot upload.

---

## 2. Database Schema

The platform maintains two synchronized schemas:
1. **Backend PostgreSQL Schema** (`backend/prisma/schema.prisma`) — 28 Prisma models.
2. **Client Local SQLite Schema** (`src/database/migrations.ts`) — 22 domain tables + `schema_migrations` (migrations v1–v3).

### 2.1 Entity Relationship Overview

```mermaid
erDiagram
  User ||--o{ Shop : owns
  User ||--o{ ShopUser : memberships
  User ||--o{ PaymentSubmission : submits
  BusinessCategory ||--o{ BusinessSubcategory : contains
  BusinessCategory ||--o{ Shop : categorizes
  BusinessSubcategory ||--o{ Shop : subcategorizes
  Shop ||--o{ ShopUser : members
  Shop ||--o{ Category : has
  Shop ||--o{ Product : has
  Shop ||--o{ Customer : has
  Shop ||--o{ Supplier : has
  Shop ||--o{ Sale : has
  Shop ||--o{ Purchase : has
  Shop ||--o{ Payment : has
  Shop ||--o{ Expense : has
  Shop ||--o{ StockMovement : has
  Shop ||--o{ SyncOutbox : queues
  Shop ||--|| SyncMetadata : tracks
  Shop ||--|| License : licensed_by
  Category ||--o{ Product : groups
  Product ||--o{ ProductVariant : has
  Product ||--o{ ProductUnit : has
  Product ||--o{ ProductSerial : tracks
  Product ||--o{ CustomerProductPrice : priced_for
  Customer ||--o{ Sale : buys
  Customer ||--o{ CustomerProductPrice : custom_prices
  Supplier ||--o{ Purchase : supplies
  Sale ||--o{ SaleItem : contains
  Purchase ||--o{ PurchaseItem : contains
  Sale ||--o{ Payment : settled_by
  Purchase ||--o{ Payment : settled_by
```

### 2.2 Backend PostgreSQL Models (`backend/prisma/schema.prisma`)

#### Auth, Platform & Multi-Tenancy
- **`users`** (`User`): `id` (UUID PK), `email` (unique), `phone` (unique), `full_name`, `password_hash`, `role` (`shop_owner` | `platform_admin`), `is_active`, `subscription_status` (`trial` | `free_basic` | `active`), `two_factor_enabled`, `two_factor_secret`, `two_factor_recovery_codes` (Json), `created_at`, `updated_at`.
- **`business_categories`** (`BusinessCategory`): `id` (PK), `key` (unique), `name`, `description`, `business_model`, `default_config` (Json), `is_active`, `sort_order`, `created_at`, `updated_at`.
- **`business_subcategories`** (`BusinessSubcategory`): `id` (PK), `business_category_id` (FK -> `business_categories`, Cascade), `key`, `name`, `default_config` (Json), `is_active`, `sort_order`, `created_at`, `updated_at`. Unique `(business_category_id, key)`.
- **`shops`** (`Shop`): `id` (PK), `owner_id` (FK -> `users`, Restrict), `owner_name`, `name`, `phone`, `address`, `business_type`, `business_category_id` (FK -> `business_categories`, SetNull), `business_subcategory_id` (FK -> `business_subcategories`, SetNull), `business_model`, `feature_config` (Json), `status` (`active` | `suspended`), `currency` (default `ETB`), `default_language` (default `om`), `created_at`, `updated_at`.
- **`shop_users`** (`ShopUser`): `id` (PK), `shop_id` (FK -> `shops`, Cascade), `user_id` (FK -> `users`, Cascade), `role` (default `owner`), `created_at`. Unique `(shop_id, user_id)`.

#### Catalog & Category Extensions
- **`categories`** (`Category`): `id` (PK), `shop_id` (FK -> `shops`, Cascade), `name`, `created_at`, `updated_at`.
- **`products`** (`Product`): `id` (PK), `shop_id` (FK -> `shops`, Cascade), `category_id` (FK -> `categories`, Restrict), `name`, `description`, `buying_price` (Decimal 12,2), `selling_price` (Decimal 12,2), `wholesale_price`, `min_wholesale_qty`, `unit`, `current_stock`, `minimum_stock`, `barcode`, `expiry_date`, `warranty_months`, `has_variants`, `track_serials`, `length_unit`, `weight_unit`, `image_uris` (Json), `is_active`, `created_at`, `updated_at`.
- **`product_variants`** (`ProductVariant`): `id` (PK), `shop_id` (FK -> `shops`), `product_id` (FK -> `products`, Cascade), `sku`, `size`, `color`, `variant_name`, `buying_price`, `selling_price`, `wholesale_price`, `current_stock`, `minimum_stock`, `barcode`, `image_uri`, `is_active`, `created_at`, `updated_at`.
- **`product_units`** (`ProductUnit`): `id` (PK), `shop_id` (FK -> `shops`), `product_id` (FK -> `products`, Cascade), `unit_name`, `conversion_factor` (Decimal 12,4), `is_base_unit`, `retail_price`, `wholesale_price`, `barcode`, `created_at`, `updated_at`. Unique `(product_id, unit_name)`.
- **`product_serials`** (`ProductSerial`): `id` (PK), `shop_id` (FK -> `shops`), `product_id` (FK -> `products`, Cascade), `variant_id` (FK -> `product_variants`, SetNull), `serial_number`, `imei`, `status` (`in_stock` | `sold` | `returned` | `warranty_claim`), `purchase_id`, `sale_id`, `warranty_ends_at`, `notes`, `created_at`, `updated_at`. Unique `(shop_id, serial_number)`.
- **`customer_product_prices`** (`CustomerProductPrice`): `id` (PK), `shop_id` (FK -> `shops`), `customer_id` (FK -> `customers`, Cascade), `product_id` (FK -> `products`, Cascade), `unit_name`, `custom_price`, `created_at`, `updated_at`. Unique `(shop_id, customer_id, product_id, unit_name)`.

#### Parties, Transactions & Accounting
- **`customers`** (`Customer`): `id` (PK), `shop_id` (FK -> `shops`), `name`, `phone`, `address`, `notes`, `created_at`, `updated_at`.
- **`suppliers`** (`Supplier`): `id` (PK), `shop_id` (FK -> `shops`), `name`, `phone`, `address`, `notes`, `created_at`, `updated_at`.
- **`purchases`** (`Purchase`): `id` (PK), `shop_id` (FK -> `shops`), `supplier_id` (FK -> `suppliers`, Restrict), `purchase_number`, `subtotal`, `discount`, `total_amount`, `paid_amount`, `created_at`, `updated_at`.
- **`purchase_items`** (`PurchaseItem`): `id` (PK), `purchase_id` (FK -> `purchases`, Cascade), `product_id` (FK -> `products`, Restrict), `product_name`, `unit`, `quantity`, `unit_cost`, `total`, `variant_id`, `variant_label`, `conversion_factor`, `serial_numbers` (Json), `expiry_date`.
- **`sales`** (`Sale`): `id` (PK), `shop_id` (FK -> `shops`), `customer_id` (FK -> `customers`, Restrict, nullable), `invoice_number`, `subtotal`, `discount`, `total_amount`, `paid_amount`, `payment_method`, `created_at`, `updated_at`.
- **`sale_items`** (`SaleItem`): `id` (PK), `sale_id` (FK -> `sales`, Cascade), `product_id` (FK -> `products`, Restrict), `product_name`, `unit`, `quantity`, `unit_price`, `unit_cost_snapshot`, `total`, `variant_id`, `variant_label`, `price_tier`, `conversion_factor`, `serial_numbers` (Json).
- **`payments`** (`Payment`): `id` (PK), `shop_id` (FK -> `shops`), `direction` (`inbound` | `outbound`), `counterparty_type` (`customer` | `supplier`), `counterparty_id`, `sale_id` (FK -> `sales`, SetNull), `purchase_id` (FK -> `purchases`, SetNull), `amount`, `payment_method`, `payment_date`, `notes`, `created_at`.
- **`expenses`** (`Expense`): `id` (PK), `shop_id` (FK -> `shops`), `category`, `title`, `amount`, `expense_date`, `description`, `created_at`, `updated_at`.
- **`stock_movements`** (`StockMovement`): `id` (PK), `shop_id` (FK -> `shops`), `product_id` (FK -> `products`, Restrict), `movement_type`, `quantity`, `reference_type`, `reference_id`, `note`, `created_at`.

#### Sync, Licensing, Billing & Admin Settings
- **`sync_outbox`** (`SyncOutbox`): `id` (PK), `shop_id` (FK -> `shops`), `entity_type`, `entity_id`, `operation_type`, `payload` (Json), `idempotency_key` (unique), `created_at`, `sync_status`, `retry_count`.
- **`sync_metadata`** (`SyncMetadata`): `id` (PK), `shop_id` (unique FK -> `shops`), `last_sync_at`, `last_server_cursor`, `device_id`, `updated_at`.
- **`licenses`** (`License`): `id` (PK), `shop_id` (unique FK -> `shops`), `activation_code_hash`, `status` (`trial` | `free_basic` | `active`), `activated_at`, `trial_ends_at`, `linked_account_phone`, `fee_amount`, `currency`, `device_id`, `expires_at`, `created_at`.
- **`activation_codes`** (`ActivationCode`): `id` (PK), `code_hash` (unique), `code_hint`, `fee_amount`, `currency`, `status` (`unused` | `redeemed` | `revoked`), `redeemed_shop_id`, `redeemed_at`, `issued_by_admin_id`, `notes`, `created_at`.
- **`payment_submissions`** (`PaymentSubmission`): `id` (PK), `user_id` (FK -> `users`, Cascade), `shop_id`, `full_name`, `payment_method` (`CBE` | `Telebirr` | `E-Birr` | `Coopebirr`), `verification_method` (`transaction_info` | `screenshot`), `transaction_number`, `amount_paid`, `receipt_image_url`, `status` (`pending` | `approved` | `rejected`), `admin_note`, `reviewed_by_admin_id`, `reviewed_at`, `created_at`, `updated_at`.
- **`payment_accounts`** (`PaymentAccount`): `id` (PK), `provider_key` (unique), `display_name`, `account_type`, `account_number`, `account_name`, `is_active`, `sort_order`, `updated_at`.
- **`app_settings`** (`AppSetting`): `key` (PK), `value`, `updated_at`.
- **`app_installs`** (`AppInstall`): `id` (PK), `device_id` (unique), `platform`, `app_version`, `created_at`.

### 2.3 Client Local SQLite Schema (`src/database/migrations.ts`)
- **v1 (`initial_17_core_tables`)**: Creates `users`, `shops`, `shop_users`, `categories`, `products`, `customers`, `suppliers`, `purchases`, `purchase_items`, `sales`, `sale_items`, `payments`, `expenses`, `stock_movements`, `sync_outbox`, `sync_metadata`, `licenses` + 8 performance indexes.
- **v2 (`app_settings_and_hybrid_license_fields`)**: Creates `app_settings`; adds `activation_code_hint`, `trial_ends_at`, `linked_account_phone`, `fee_amount`, `currency` to `licenses`.
- **v3 (`five_category_multi_business_extensions`)**: Extends `shops` (`business_category_id`, `business_subcategory_id`, `business_subcategory_key`, `business_model`, `feature_config`, `status`), `products` (`wholesale_price`, `min_wholesale_qty`, `expiry_date`, `warranty_months`, `has_variants`, `track_serials`, `length_unit`, `weight_unit`, `image_uris`), `purchase_items`, and `sale_items`; creates `product_variants`, `product_units`, `product_serials`, and `customer_product_prices`.
- **Migration tracking**: `schema_migrations (version, name, applied_at)`.

---

## 3. Modules & Functions

### 3.1 Mobile / Web Client (`src/`)

#### Database Layer (`src/database/`)
- **`client.ts`**: `enqueueDatabaseTask()`, `flushDatabaseQueue()`, `getDatabase()`, `isDatabaseInitialized()`, `setDatabaseForTests()`, `resetDatabaseForTests()`. Serializes SQLite operations to prevent lock contention.
- **`migrations.ts`**: `runMigrations(db)`, `getCurrentSchemaVersion(db)`.
- **`seed.ts`**: `ensureInitialFoundationData(db)`.
- **`repositories/sqliteRepositories.ts`**:
  - `SqliteSettingsRepository`, `SqliteShopRepository`, `SqliteCategoryRepository`, `SqliteLicenseRepository`.
- **`repositories/businessRepositories.ts`**:
  - `SqliteProductRepository`, `SqliteCustomerRepository`, `SqliteSupplierRepository`, `SqliteSaleRepository`, `SqlitePurchaseRepository`, `SqlitePaymentRepository`, `SqliteExpenseRepository`, `SqliteStockMovementRepository`, `SqliteSyncOutboxRepository`, `SqliteProductExtensionRepository`, and `replaceShopBusinessDataInTransaction()`.
- **`repositories/syncRepositories.ts`**:
  - `SqliteSyncRepository` (reads pending outbox rows, marks synced, manages sync metadata & pulled events).

#### State Store (`src/store/usePrototypeStore.ts`)
- `usePrototypeStore` (Zustand): Manages active shop, multi-business switching, onboarding/PIN lock state, catalog, variants/units/serials/customer-prices, sales/purchases/payments/expenses, sync status, backup import/export, and license state.
  - Key actions: `hydrateFromSqlite`, `applySyncSnapshot`, `setLanguage`, `completeOnboarding`, `setPinAndUnlock`, `unlockWithPin`, `lockApp`, `completeShopSetup`, `updateShop`, `createBusiness`, `switchShop`, `addCategory`, `deleteCategory`, `upsertProduct`, `toggleArchiveProduct`, `adjustStock`, `upsertProductVariant`, `deleteProductVariant`, `upsertProductUnit`, `deleteProductUnit`, `upsertProductSerial`, `deleteProductSerial`, `upsertCustomerPrice`, `deleteCustomerPrice`, `addCustomer`, `updateCustomer`, `addSupplier`, `updateSupplier`, `recordSale`, `recordCustomerDebt`, `recordPurchase`, `recordPayment`, `addExpense`, `addCustomExpenseCategory`, `exportBackupJson`, `importBackupJson`, `importBackupJsonAsync`, `activateLicense`, `setLicensePreviewStatus`, `syncRemoteLicenseStatus`, `linkAccountPhone`.

#### Services (`src/services/`)
- **`appBootstrap.ts`**: `bootstrapApp()`, `resetBootstrapForTests()`. Initializes SQLite, runs migrations, seeds data, hydrates Zustand store.
- **`authService.ts`**: `authService` (PIN setup/verification, recovery key verification, local session management via `expo-secure-store`), `setSecureStorageForTests()`.
- **`cloudAuthService.ts`**: `cloudAuthService` (`getSession`, `saveSession`, `clearSession`, `connectAccount`), `resetCloudSessionMemoryForTests()`.
- **`syncService.ts`**: `syncNow(options)`. Pushes `sync_outbox` mutations and pulls server events.
- **`pricingService.ts`**: `resolveEffectiveLinePrice(params)`. Resolves customer-specific price, wholesale tier, unit conversion price, or retail price.
- **`licensePolicy.ts`**: `getEffectiveNowMs()`, `resolveSharedTrialEndsAt()`, `pickEarliestTrialEndsAt()`, `getRemainingTrialDays()`, `isTrialExpired()`, `isPremiumOrTrial()`, `getEffectiveLicenseStatus()`, `canPerformFreeAction()`, `canCreateProduct()`, `canCreateCustomer()`. Enforces the 15-day shared free trial (preserving legacy `trialEndsAt` values) with offline clock-rollback protection (`last_seen_timestamp` + server time sync) and Strict Read-Only mode after expiry.
- **`manualPaymentService.ts`**: `resolveBackendOrigin()`, `fetchPaymentAccounts()`, `fetchMyPaymentStatus()`, `submitManualPayment()`, `redeemActivationCodeRemote()`, `syncRemotePaymentStatusInBackground()`.
- **`reportService.ts`**: `generateFinancialReport(input)`, `formatReportShareText()`.
- **`backupService.ts`**: `computeBackupChecksum()`, `countBackupRecords()`, `createBackupSnapshot()`, `validateBackupJson()`.
- **`backupFileService.ts`**: `buildBackupFilename()`, `saveAndShareBackupFile()`, `pickAndReadBackupFile()`.
- **`cloudBackupService.ts`**: `uploadCloudBackup()`, `downloadLatestCloudBackup()`.
- **`googleDriveBackupService.ts`**: `isGoogleDriveConfigured()`, `googleDriveBackupService`, `resetGoogleDriveSessionForTests()`.
- **`foundationPersistence.ts`** & **`businessPersistence.ts`**: Persist store mutations to SQLite repositories asynchronously.

#### Utilities (`src/utils/`)
- **`crypto.ts`**: `generateId()`, `generateSalt()`, `hashSecret()`, `verifySecretHash()`.
- **`errors.ts`**: `AppError`, `ok()`, `err()`, `toAppError()`.
- **`format.ts`**: `roundMoney()`, `formatCurrency()`, `formatDateTime()`, `formatShortDate()`, `isSameLocalDay()`, `isWithinDays()`, `calculateCustomerDebt()`, `calculateSupplierPayable()`, `calculateTotalCustomerReceivables()`, `calculateTotalSupplierPayables()`, `calculateSalesFinancials()`, `getStockStatus()`.

#### Screens (`src/app/`)
- **Auth Flow (`(auth)/`)**: `splash.tsx`, `language.tsx`, `onboarding.tsx`, `login.tsx`, `shop-setup.tsx`.
- **Main Tabs (`(tabs)/`)**: `index.tsx` (Dashboard), `sales.tsx` (POS), `products.tsx` (Catalog), `customers.tsx` (Customers), `pay.tsx` (Upgrade / Manual Payment), `more.tsx` (Menu).
- **Feature Screens**: `inventory/index.tsx`, `purchases/index.tsx`, `expenses/index.tsx`, `debts/index.tsx`, `reports/index.tsx`, `suppliers/index.tsx`, `suppliers/[id].tsx`, `customers/[id].tsx`, `products/form.tsx`, `products/[id].tsx`, `backup/index.tsx`, `sync/index.tsx`, `settings/index.tsx`, `upgrade/index.tsx`.

---

### 3.2 Backend API (`backend/src/`)

- **`app.ts`**: `createApp(store)` — Configures `helmet`, `cors`, JSON parser (10MB), static `/uploads`, health/telemetry/public category routes, and mounts `/api/v1/*` and `/api/*` routers.
- **`config.ts`**: `backendConfig` — Reads `PORT`, JWT secrets, `ADMIN_API_KEY`, `DEFAULT_LICENSE_FEE`, `DEFAULT_CURRENCY`, SMTP & Resend API settings.
- **`middleware/auth.ts`**:
  - `requireAuth` — Validates Bearer JWT access token.
  - `requirePlatformAdmin` — Accepts `x-admin-key` header or `platform_admin` Bearer JWT.
  - `requireShopMember(store, paramName)` — Enforces multi-tenant shop membership (or `platform_admin` bypass).
- **`repositories/`**:
  - `types.ts`: `BackendStore` interface & domain record types.
  - `prismaStore.ts`: `PrismaBackendStore` (PostgreSQL via `@prisma/client`).
  - `inMemoryStore.ts`: `InMemoryBackendStore` (used for automated tests / fallback).
- **`services/otpService.ts`**: `issuePinResetOtp(email)`, `verifyPinResetOtp(email, otp)` (Resend API, Nodemailer SMTP, or dev log fallback).
- **`utils/auth.ts`**: `hashPassword`, `verifyPassword`, `hashCode`, `generateActivationCode`, `signAccessToken`, `signRefreshToken`, `verifyAccessToken`, `verifyRefreshToken`, `signTwoFactorPendingToken`, `verifyTwoFactorPendingToken`, `signTwoFactorSetupToken`, `verifyTwoFactorSetupToken`.
- **`utils/totp.ts`**: `encodeBase32`, `decodeBase32`, `generateTotpSecret`, `buildOtpAuthUri`, `generateTotpCode`, `verifyTotpCode`, `generateRecoveryCodes` (RFC 6238 TOTP + 8 SHA-256 hashed recovery codes).
- **`utils/uploads.ts`**: `ensureUploadsDir`, `receiptUploadMiddleware` (Multer 10MB image filter), `saveBase64Receipt`.

---

### 3.3 Admin Web Dashboard (`admin-web/src/`)

- **`api/adminApi.ts`**: `loginWithAdminCredentials`, `verifyAdminTwoFactorLogin`, `fetchTwoFactorStatus`, `setupTwoFactor`, `enableTwoFactor`, `disableTwoFactor`, `regenerateRecoveryCodes`, `registerAdminAccount`, `loginWithAdminKey`, `fetchAdminStats`, `fetchAdminPayments`, `approvePayment`, `rejectPayment`, `fetchAdminUsers`, `updateAdminUser`, `fetchAdminPaymentAccounts`, `updateAdminPaymentAccount`, `fetchAppSettings`, `updateAppSettings`, `fetchActivationCodes`, `generateActivationCodes`, `fetchBusinessCategories`, `saveBusinessCategory`, `saveBusinessSubcategory`, `fetchAdminBusinesses`, `updateBusinessStatus`.
- **UI Components (`components/`)**: `LoginView.tsx`, `OverviewTab.tsx`, `PaymentsQueueTab.tsx`, `UsersTab.tsx`, `BusinessesTab.tsx`, `CategoriesTab.tsx`, `SettingsTab.tsx`, `TwoFactorSettingsCard.tsx`.

---

## 4. API Endpoints Reference

All API routes are mounted at both **`/api/...`** and **`/api/v1/...`** (e.g., `/api/v1/auth/login` and `/api/auth/login`).

### 4.1 Health, Public Catalog & Telemetry
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Service health check (`{ status: "ok", service: "digital-shop-book-api" }`) |
| `GET` | `/api/v1/business-categories` | Public | List active business categories & subcategories |
| `POST` | `/api/v1/telemetry/install` | Public | Record app install (`deviceId`, `platform`, `appVersion`) |
| `GET` | `/api/v1/payment-accounts` | Public | List active manual payment accounts, fee, and currency |

### 4.2 Authentication, 2FA & PIN Reset (`/api/v1/auth/*`)
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/auth/register` | Public (or `x-admin-key` for admin) | Register user (`email`/`phone`, `fullName`, `password`) |
| `POST` | `/auth/login` | Public | Login; returns tokens or `{ requiresTwoFactor: true, twoFactorToken }` |
| `POST` | `/auth/2fa/verify-login` | Public (`twoFactorToken`) | Complete 2FA login using TOTP or recovery code |
| `GET` | `/auth/2fa/status` | Bearer | Check 2FA status & remaining recovery codes |
| `POST` | `/auth/2fa/setup` | Bearer | Generate TOTP secret, `otpauthUri`, and `setupToken` |
| `POST` | `/auth/2fa/enable` | Bearer | Verify 6-digit TOTP code & enable 2FA (returns 8 recovery codes) |
| `POST` | `/auth/2fa/disable` | Bearer | Disable 2FA (requires password + TOTP/recovery code) |
| `POST` | `/auth/2fa/recovery-codes` | Bearer | Regenerate 8 recovery codes (requires 6-digit TOTP code) |
| `GET` | `/auth/me` | Bearer | Get current authenticated user profile |
| `POST` | `/auth/refresh` | Public (`refreshToken`) | Rotate refresh token and issue new access/refresh tokens |
| `POST` | `/auth/logout` | Public (`refreshToken`) | Revoke refresh token |
| `POST` | `/auth/pin-otp/request` | Public | Issue 6-digit PIN reset OTP to email |
| `POST` | `/auth/pin-otp/verify` | Public | Verify 6-digit PIN reset OTP |

### 4.3 Shops, Catalog, Transactions & Licensing (`/api/v1/shops/*`)
All routes require **Bearer JWT**; `:id` / `:shopId` routes enforce **`requireShopMember`**.

| Method | Path | Description |
|---|---|---|
| `GET` | `/shops` | List shops owned by or shared with current user |
| `POST` | `/shops` | Create a new shop and initialize its trial license |
| `GET` | `/shops/:id` | Get shop details and license |
| `PATCH` | `/shops/:id` | Update shop profile or `featureConfig` |
| `GET` | `/shops/:shopId/products` | List shop products |
| `POST` | `/shops/:shopId/products` | Create or update (upsert) a product |
| `DELETE` | `/shops/:shopId/products/:productId` | Soft-archive a product |
| `GET` | `/shops/:shopId/variants` | List product variants (optional `?productId=`) |
| `POST` | `/shops/:shopId/variants` | Upsert a product variant |
| `GET` | `/shops/:shopId/units` | List product unit conversions (optional `?productId=`) |
| `POST` | `/shops/:shopId/units` | Upsert a product unit conversion |
| `GET` | `/shops/:shopId/serials` | List product serials/IMEIs (optional `?productId=&status=`) |
| `POST` | `/shops/:shopId/serials` | Upsert a product serial/IMEI |
| `GET` | `/shops/:shopId/customer-prices` | List custom customer prices (optional `?customerId=`) |
| `POST` | `/shops/:shopId/customer-prices` | Upsert a custom customer product price |
| `GET` | `/shops/:shopId/customers` | List customers |
| `POST` | `/shops/:shopId/customers` | Upsert a customer |
| `GET` | `/shops/:shopId/suppliers` | List suppliers |
| `POST` | `/shops/:shopId/suppliers` | Upsert a supplier |
| `GET` | `/shops/:shopId/sales` | List sales |
| `GET` | `/shops/:shopId/purchases` | List purchases |
| `GET` | `/shops/:shopId/payments` | List customer/supplier payments |
| `GET` | `/shops/:shopId/expenses` | List expenses |
| `GET` | `/shops/:shopId/license` | Get shop license status |
| `POST` | `/shops/:shopId/licenses/redeem` | Redeem an activation code (`activationCode`, `deviceId`) |

### 4.4 Offline Sync (`/api/v1/shops/:shopId/sync/*`)
Requires **Bearer JWT** + **`requireShopMember`**.

| Method | Path | Description |
|---|---|---|
| `POST` | `/shops/:shopId/sync/push` | Push up to 500 idempotent mutations (`entityType`, `entityId`, `operationType`, `payload`, `idempotencyKey`) |
| `GET` | `/shops/:shopId/sync/pull` | Pull sync events since cursor (`?since=0`) |
| `GET` | `/shops/:shopId/sync/status` | Get shop sync metadata & cursor |

### 4.5 Manual Subscription Payments (`/api/v1/payments/*`)
Requires **Bearer JWT**.

| Method | Path | Description |
|---|---|---|
| `POST` | `/payments/submit` | Submit manual payment (`multipart/form-data` with `receiptImage` or JSON with `receiptImageBase64` / `transactionNumber`) |
| `GET` | `/payments/my-status` | Get user's subscription status, license, and payment submissions |

### 4.6 Platform Admin (`/api/v1/admin/*`)
Requires **`requirePlatformAdmin`** (`platform_admin` Bearer JWT or `x-admin-key` header).

| Method | Path | Description |
|---|---|---|
| `GET` | `/admin/overview` | Platform overview metrics |
| `GET` | `/admin/stats` | Detailed dashboard stats + overview |
| `GET` | `/admin/payments` | List manual payment submissions (`?status=&paymentMethod=&search=`) |
| `PATCH` | `/admin/payments/:id/approve` | Approve payment submission & activate user/shop license |
| `PATCH` | `/admin/payments/:id/reject` | Reject payment submission with `adminNote` / `reason` |
| `GET` | `/admin/users` | List users (`?search=&status=`) |
| `PATCH` | `/admin/users/:id` | Activate/deactivate user or update `subscriptionStatus` |
| `GET` | `/admin/payment-accounts` | List all configured payment accounts |
| `PATCH` | `/admin/payment-accounts/:providerKey` | Update `CBE`, `Telebirr`, `E-Birr`, or `Coopebirr` account details |
| `GET` | `/admin/settings` | Get global app settings (`subscriptionFee`, `currency`, `trialDays`, support info) |
| `PUT` | `/admin/settings` | Update global app settings |
| `POST` | `/admin/licenses/generate` | Generate 1–100 activation codes (plaintext returned once) |
| `GET` | `/admin/licenses` | List activation codes (`?status=unused\|redeemed\|revoked`) |
| `POST` | `/admin/shops/:shopId/license` | Override a shop's license (`trial`, `free_basic`, `active`) |
| `GET` | `/admin/business-categories` | List all business categories (`?includeInactive=true\|false`) |
| `POST` | `/admin/business-categories` | Create a business category |
| `PATCH` | `/admin/business-categories/:id` | Update a business category |
| `POST` | `/admin/business-subcategories` | Create a business subcategory |
| `PATCH` | `/admin/business-subcategories/:id` | Update a business subcategory |
| `GET` | `/admin/businesses` | List all registered shops (`?categoryKey=&status=&search=`) |
| `PATCH` | `/admin/businesses/:shopId/status` | Set shop status (`active` \| `suspended`) |
