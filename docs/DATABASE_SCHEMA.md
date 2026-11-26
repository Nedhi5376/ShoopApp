# Database Schema Specification — Digital Shop Book

> Note: Database tables and migrations will be implemented in **Phase 2 & Phase 3** using Expo SQLite (local) and Prisma + PostgreSQL (cloud in Phase 5). This document captures the canonical schema from Part 7 of the specification.

## Core Rules
- UUID primary keys on all tables.
- Foreign key constraints enabled (`PRAGMA foreign_keys = ON` in SQLite).
- Monetary values stored with decimal precision (`DECIMAL(12,2)` / integer minor units).
- Timestamps stored in UTC ISO-8601 format; rendered in device local timezone.
- Every tenant table carries `shop_id` for strict shop isolation.

## Tables (17 Core Tables)
1. `users` (`id`, `email`, `phone`, `password_hash`, `created_at`, `updated_at`)
2. `shops` (`id`, `owner_id`, `name`, `phone`, `address`, `business_type`, `currency`, `default_language`, `created_at`, `updated_at`)
3. `shop_users` (`id`, `shop_id`, `user_id`, `role`, `created_at`)
4. `categories` (`id`, `shop_id`, `name`, `created_at`, `updated_at`)
5. `products` (`id`, `shop_id`, `category_id`, `name`, `description`, `buying_price`, `selling_price`, `unit`, `minimum_stock`, `barcode`, `is_active`, `created_at`, `updated_at`)
6. `customers` (`id`, `shop_id`, `name`, `phone`, `address`, `notes`, `created_at`, `updated_at`)
7. `suppliers` (`id`, `shop_id`, `name`, `phone`, `address`, `notes`, `created_at`, `updated_at`)
8. `purchases` (`id`, `shop_id`, `supplier_id`, `purchase_number`, `subtotal`, `discount`, `total_amount`, `created_at`, `updated_at`)
9. `purchase_items` (`id`, `purchase_id`, `product_id`, `quantity`, `unit_cost`, `total`)
10. `sales` (`id`, `shop_id`, `customer_id`, `invoice_number`, `subtotal`, `discount`, `total_amount`, `created_at`, `updated_at`)
11. `sale_items` (`id`, `sale_id`, `product_id`, `quantity`, `unit_price`, `unit_cost_snapshot`, `total`)
12. `payments` (`id`, `shop_id`, `direction`, `counterparty_type`, `counterparty_id`, `sale_id`, `purchase_id`, `amount`, `payment_method`, `payment_date`, `notes`, `created_at`)
13. `expenses` (`id`, `shop_id`, `category`, `title`, `amount`, `expense_date`, `description`, `created_at`, `updated_at`)
14. `stock_movements` (`id`, `shop_id`, `product_id`, `movement_type`, `quantity`, `reference_type`, `reference_id`, `created_at`)
15. `sync_outbox` (`id`, `shop_id`, `entity_type`, `entity_id`, `operation_type`, `payload`, `idempotency_key`, `created_at`, `sync_status`, `retry_count`)
16. `sync_metadata` (`id`, `shop_id`, `last_sync_at`, `last_server_cursor`, `device_id`, `updated_at`)
17. `licenses` (`id`, `shop_id`, `activation_code_hash`, `status`, `activated_at`, `device_id`, `expires_at`, `created_at`)

## Financial Calculation Invariants
- **Customer Debt:** `Credit sales - Allocated customer payments - Valid credit notes`
- **Supplier Payable:** `Credit purchases - Allocated supplier payments - Valid purchase returns`
- **Gross Profit:** `Net sales revenue - Cost of goods sold` (using `unit_cost_snapshot`)
- **Net Profit Estimate:** `Gross profit - Operating expenses`
- **Inventory:** `Opening stock + Stock received - Stock sold + Returns + Adjustments`
