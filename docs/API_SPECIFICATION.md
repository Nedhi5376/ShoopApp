# API Specification — Digital Shop Book

> Note: Backend APIs will be implemented in **Phase 5** after local mobile workflows are stable. Base path: `/api/v1`.

## Endpoints Summary
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
- **Shops:** `GET /shops`, `POST /shops`, `GET /shops/:id`, `PATCH /shops/:id`
- **Products:** `GET /shops/:shopId/products`, `POST /shops/:shopId/products`, `GET /products/:id`, `PATCH /products/:id`, `DELETE /products/:id` (archive)
- **Customers:** `GET /shops/:shopId/customers`, `POST /shops/:shopId/customers`, `PATCH /customers/:id`
- **Suppliers:** `GET /shops/:shopId/suppliers`, `POST /shops/:shopId/suppliers`, `PATCH /suppliers/:id`
- **Sales:** `GET /shops/:shopId/sales`, `POST /shops/:shopId/sales`, `GET /sales/:id`
- **Purchases:** `GET /shops/:shopId/purchases`, `POST /shops/:shopId/purchases`, `GET /purchases/:id`
- **Payments:** `POST /payments`, `GET /shops/:shopId/payments`
- **Expenses:** `GET /shops/:shopId/expenses`, `POST /shops/:shopId/expenses`
- **Sync:** `POST /sync/push`, `GET /sync/pull`, `GET /sync/status`

## Security Rules
- Every endpoint (except public auth registration/login) requires valid JWT.
- Server must verify authenticated user membership for `:shopId` before any read/write.
- All sync writes require idempotency keys to prevent duplicate financial records.
