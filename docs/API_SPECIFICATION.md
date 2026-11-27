# API Specification — Digital Shop Book

> Implemented in `backend/` (Express + TypeScript + Prisma/PostgreSQL). Base path: `/api/v1`.

## 1. Shop Owner Endpoints (`/api/v1/...`)
- **Auth (`POST /auth/...`):**
  - `POST /auth/register` — Register shop owner (`phone` or `email` + `password`)
  - `POST /auth/login` — Authenticate and issue access/refresh JWTs
  - `POST /auth/refresh` — Rotate refresh token
  - `POST /auth/logout` — Revoke refresh token
- **Shops (`GET/POST/PATCH /shops...`):**
  - `GET /shops`, `POST /shops`, `GET /shops/:id`, `PATCH /shops/:id`
- **Tenant-Isolated Business Resources:**
  - `GET /shops/:shopId/products`, `POST /shops/:shopId/products`, `DELETE /shops/:shopId/products/:productId` (archive)
  - `GET /shops/:shopId/customers`, `POST /shops/:shopId/customers`
  - `GET /shops/:shopId/suppliers`, `POST /shops/:shopId/suppliers`
  - `GET /shops/:shopId/sales`, `GET /shops/:shopId/purchases`, `GET /shops/:shopId/payments`, `GET /shops/:shopId/expenses`
- **Licensing:**
  - `GET /shops/:shopId/license` — Inspect current shop license status (`trial`, `free_basic`, `active`)
  - `POST /shops/:shopId/licenses/redeem` — Redeem a single-use App Owner activation code to unlock Premium
- **Offline Sync:**
  - `POST /shops/:shopId/sync/push` — Idempotent outbox batch push (`idempotencyKey` deduplication)
  - `GET /shops/:shopId/sync/pull?since=0` — Cursor-based delta pull
  - `GET /shops/:shopId/sync/status` — Last sync timestamp, cursor, and event count

## 2. App Owner / Platform Admin Endpoints (`/api/v1/admin/...`)
Protected by `platform_admin` JWT role or `x-admin-key`:
- `GET /admin/overview` — Total shops, trial vs. free_basic vs. active counts, code counts, and total license revenue (`ETB`)
- `POST /admin/licenses/generate` — Generate single-use activation codes (`DSB-XXXX-XXXX`, stored hashed via SHA-256)
- `GET /admin/licenses` — List issued codes (`unused`, `redeemed`, `revoked`)
- `POST /admin/shops/:shopId/license` — Manually activate, downgrade to `free_basic`, or extend `trial` for a shop

## Security Rules
- Every endpoint (except public `/health`, `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`) requires a valid Bearer JWT (or `x-admin-key` for `/admin/*`).
- `requireShopMember` verifies authenticated user membership for `:shopId` before any read/write.
- `requirePlatformAdmin` prevents shop owners from accessing `/api/v1/admin/*` (`403 FORBIDDEN`).
- All sync writes enforce `idempotencyKey` deduplication to prevent duplicate financial records.
