# Digital Shop Book — Quality, Performance, Security & Stress Testing Report

**Date:** 2026-12-26  
**Scope:** Mobile & Web app (`src/`), Backend API (`backend/`), Admin Web Dashboard (`admin-web/`), Prisma/PostgreSQL schema, SQLite engine, Sync, Licensing & Payments.  
**Safety Policy:** Zero load/stress or destructive tests were executed against production (`https://shoopapp.onrender.com`). All benchmarks and race tests ran against isolated local Express (`InMemoryBackendStore`) and temporary in-memory `node:sqlite` databases. No existing customer data, licenses, payments, or trials were modified.

---

## 1. Overall Quality Assessment

**Overall Verdict: READY FOR ~1,000 USERS (after deploying fixes & verifying Render PostgreSQL migrations); REQUIRES ARCHITECTURAL UPGRADES FOR 10,000–100,000 USERS.**

Core business logic, tenant isolation, licensing/trial rules, payment anti-duplication, sync idempotency, and SQLite performance are solid and verified by automated tests and live benchmarks. The audit uncovered and fixed **four real confirmed issues** (deleted local `admin-web/` working tree, hardcoded fallback admin seed password, spoofable `x-forwarded-for` rate limiter without `trust proxy`, and a real React Hooks order error in `GoogleDriveCard.tsx`), and documented remaining high-priority architectural improvements (incomplete v3 backup/restore, unbounded backend queries, Redis rate limiting, and 21 remaining ESLint issues).

---

## 2. Tests Executed & Pass/Fail Results

| Suite / Check | Result | Evidence |
|---|---|---|
| Mobile TypeScript (`npm run typecheck`) | **PASS** | `tsc --noEmit` exited `0` (0 errors) |
| Mobile Jest (`npm test -- --watchAll=false`) | **PASS** | **10/10 suites, 43/43 tests** (`17.09s`; benign SQLite fallback log in `foundation.test.ts`) |
| Mobile ESLint (`npm run lint` / `expo lint`) | **FAIL** | Initial run: **22 errors, 30 warnings** (auto-created `eslint.config.js`). Fixed `GoogleDriveCard.tsx` (`0` errors, `1` warning); 21 errors remain in other screens |
| Backend TypeScript (`npm --prefix backend run typecheck`) | **PASS** | `tsc --noEmit` exited `0` (0 errors) |
| Backend Jest (`npm --prefix backend test`) | **PASS** | **4/4 suites, 9/9 tests** (`45.24s` after fixes; earlier run warned of open-handle force-exit) |
| Backend Build (`npm --prefix backend run build`) | **PASS** | `tsc` exited `0` |
| Admin Web Typecheck (`npm --prefix admin-web run typecheck`) | **PASS** *(after restore)* | Initially **BLOCKED** (`ENOENT` after root merge `9e838ba`); restored from `Nedhi5376/Shopadmin.git`, now `0` errors |
| Admin Web Build (`npm --prefix admin-web run build`) | **PASS** *(after restore)* | `vite build` succeeded in `12.95s` (`dist/assets/index-BoMUqyM4.js` `339.18 kB` / gzip `97.85 kB`) |
| Security Test Harness (isolated local API) | **PASS** | `401` unauth, `403` non-admin, `403` cross-tenant license & sync, `401` SQLi login, `400 PRICE_MISMATCH` spoofed payment, `429` rate limit triggered at attempt **31** |
| Sync Concurrency & Idempotency | **PASS** | `20×100` concurrent push (`2,000` mutations) → `20/20` `200 OK`; replay of 50 keys → `accepted: 0, duplicates: 50, cursor: 50` |
| Licensing & Payment Concurrency | **PASS** | `150` shops created / first `100` approved → `earlyAdopterSlotsUsed: 100`, `499`: `100`, `999`: `50`, post-100 tier `STANDARD` (`999`); dup TX `20×` → `1` accepted; dup approve `10×` → `1` winner; `6` shops → `1` unique `trialEndsAt` |
| Backup Tamper & Corruption Recovery | **PASS** | Valid snapshot `ok: true`, tampered `sellingPrice` rejected, malformed JSON rejected, checksum verified |
| SQLite Bulk & Query Benchmark (`node:sqlite`) | **PASS** | `10,000` rows in `132.2 ms`; `5,000`-row aggregation `3.40 ms`; paginated `50` of `5,000` `2.95 ms` |

---

## 3. API Response-Time, Load & Stress Measurements

*(Executed against isolated local Express + `InMemoryBackendStore` on `127.0.0.1`, Node.js `v22.16.0`.)*

| Endpoint | Concurrency | Total Reqs | Status | Throughput | p50 | p95 | p99 | Max |
|---|---:|---:|---|---:|---:|---:|---:|---:|
| `GET /health` | 10 | 100 | 100× `200` | `197.0 req/s` | `27.48 ms` | `178.12 ms` | `186.97 ms` | `225.73 ms` |
| `GET /health` | 50 | 500 | 500× `200` | `475.0 req/s` | `93.52 ms` | `161.45 ms` | `183.64 ms` | `212.54 ms` |
| `GET /health` | 200 | 1,000 | 1000× `200` | `449.7 req/s` | `399.82 ms` | `789.82 ms` | `905.53 ms` | `912.08 ms` |
| `GET /api/payment-accounts` | 25 | 250 | 250× `200` | `459.3 req/s` | `55.79 ms` | `63.24 ms` | `64.29 ms` | `64.36 ms` |
| `GET /api/payment-accounts` | 100 | 500 | 500× `200` | `571.2 req/s` | `176.28 ms` | `203.89 ms` | `204.61 ms` | `204.87 ms` |
| `POST /api/auth/register` *(bcrypt)* | 1 | 10 | 10× `201` | `~5 req/s` | `190.14 ms` | `256.43 ms` | — | `256.43 ms` |
| `POST /api/shops/:id/sync/push` *(20×100)* | 20 | 2,000 muts | 20× `200` | `7,020 muts/s` | — | — | — | `284.9 ms` total |
| `GET /api/shops/:id/sync/pull?since=0` | 1 | 2,000 events | `200` | — | — | — | — | `30.61 ms` |

- **Maximum tested concurrency:** **`200` simultaneous HTTP clients** (`0` dropped requests, `0` HTTP 5xx errors).
- **Throughput ceiling (single Node event loop, in-memory):** `~450–571 req/s` for lightweight JSON reads; p95 latency climbs **~4.9×** (`161 ms → 790 ms`) moving from `c=50` to `c=200`. Real PostgreSQL network/query latency will reduce these numbers proportionally.
- **CPU / Memory:**
  - `bcrypt` password hashing dominates CPU (~`190 ms` p50 per registration/login).
  - Process memory delta across the full HTTP + 150-shop licensing race benchmark: **RSS `90.4 → 169.1 MB`**, **HeapUsed `19.0 → 72.0 MB`**.

---

## 4. Database, Financial & Data Integrity Findings

- **SQLite Engine Performance (`node:sqlite` in-memory):**
  - Transactional bulk insert (`5,000` products + `5,000` sales = `10,000` rows): **`132.2 ms` (`75,643 rows/sec`)**.
  - Aggregate query (`COUNT`, `SUM(total)`, `SUM(total - paid)` over `5,000` sales): **`3.40 ms`**.
  - Paginated read (`ORDER BY name LIMIT 50` over `5,000` products): **`2.95 ms`**.
- **Floating-Point Risk:** Aggregate sum of `5,000 × 250.3` produced `1,251,500` (`drift = 0`), but IEEE-754 binary math (`0.1 + 0.2 = 0.30000000000000004`) means `REAL` columns remain susceptible to minor rounding drift unless rounded consistently or migrated to integer minor units (`cents`/`santim`).
- **PostgreSQL / Prisma Audit:**
  - `40` transactional operations and `1` `Decimal` reference found.
  - `33` `findMany(` calls vs only `10` `take:` and `1` `skip:` — multiple listing endpoints are unbounded.
  - `sync/push` enforces idempotency keys (`accepted: 0, duplicates: 50` on exact replay).
- **Backup/Restore Integrity Gap (HIGH — NOT YET FIXED):**
  - [backupService.ts](file:///C:/Users/hp/Desktop/ShopAPP/src/services/backupService.ts#L18-L29) omits **v3 product extension tables** (`productVariants`, `productUnits`, `productSerials`, `productImages`, `customerPrices`) and `customExpenseCategories`. Restoring a backup for clothing/electronics/wholesale/hardware shops will silently drop those records.

---

## 5. Security Testing Results

| Test | Result | Evidence |
|---|---|---|
| Unauthenticated `GET /api/payments/my-status` | **PASS (`401`)** | Blocked without valid JWT |
| Non-admin `GET /api/admin/settings` | **PASS (`403`)** | Blocked by `requirePlatformAdmin` |
| Cross-tenant `GET /api/shops/:shopAId/license` (User B token) | **PASS (`403`)** | Blocked by `requireShopMember` |
| Cross-tenant `GET /api/shops/:shopAId/sync/pull` (User B token) | **PASS (`403`)** | Blocked by `requireShopMember` |
| SQL Injection in login (`' OR '1'='1`) | **PASS (`401`)** | Rejected safely (Prisma uses parameterized queries) |
| Frontend price manipulation (`amountPaid: 1` vs `499`) | **PASS (`400 PRICE_MISMATCH`)** | Backend enforces authoritative pricing |
| Rate limiting on `/api/auth/login` (`NODE_ENV=production`) | **PASS (`429`)** | First `429` triggered on attempt **31** (`maxRequests: 30` / 15 min); attempts 31–35 all blocked |
| Hardcoded admin seed password (`'Nadhii@12'`) | **FIXED (CRITICAL)** | Removed from `backend/src/server.ts`; now skips seeding if env vars are unset |
| Spoofable `x-forwarded-for` in rate limiter | **FIXED (HIGH)** | Enabled `app.set('trust proxy', 1)` in `backend/src/app.ts` and switched `rateLimit.ts` to `req.ip` |
| Payment & Admin route rate limiting | **GAP (MEDIUM)** | `/api/payments/submit` and `/api/admin/*` do not yet have dedicated rate limiters |

---

## 6. Compatibility & Recovery Findings

- **Android / Screen / Platform Compatibility:**
  - `app.json` targets `armeabi-v7a` and `arm64-v8a` Android ABIs (`newArchEnabled`/Expo SDK 58, portrait orientation, light UI style).
  - Safe-area handling is used across screens (`SafeAreaView` ×21, `useSafeAreaInsets` ×8, `KeyboardAvoidingView` ×27).
  - Tab bar label legibility updated (`10.5 → 11.5`, base height `54 → 58`) to better accommodate Amharic/Afaan Oromo glyphs.
  - StatusBar contrast fixed (`light` on dark emerald Home/Splash; `dark` reset on `ScreenHeader`).
  - Trilingual support (`en`, `om`, `am`) validated across JSON locales.
  - Custom `Plus Jakarta Sans` font loaded safely with fallback (`fontsLoaded || fontError`) so offline startup never blocks.
- **Recovery & Graceful Error Handling:**
  - Checksummed backup envelope rejects both tampered JSON payloads and malformed JSON.
  - Graceful `SIGTERM`/`SIGINT` shutdown (`server.close` + `prisma.$disconnect()`) and `unhandledRejection` logging added to `backend/src/server.ts`.
  - Mobile `hydrateFoundationState` merges persisted SQLite `remoteLicenseConfig` safely so older cached configs do not erase newly added fields (`supportPhone`, `supportEmail`, `announcementText`).

---

## 7. Bugs Found & Fixes Implemented in This Pass

### Fixed & Verified
1. **CRITICAL — Local `admin-web/` wiped by root merge (`9e838ba`):** Restored tracked files via `git -C admin-web checkout -- .` (preserving `.env`); verified `typecheck` (`0` errors) and `vite build` (`339.18 kB`).
2. **CRITICAL — Hardcoded fallback admin password in [server.ts](file:///C:/Users/hp/Desktop/ShopAPP/backend/src/server.ts#L15-L21):** Removed `'Nadhii@12'` and `'nadhiijemal503@gmail.com'` defaults; seeding now runs only when both `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD` are set.
3. **HIGH — React Hooks order violation in [GoogleDriveCard.tsx](file:///C:/Users/hp/Desktop/ShopAPP/src/components/backup/GoogleDriveCard.tsx#L28-L35):** Moved `useTranslation()` above the early `return null`. Verified `npx eslint src/components/backup/GoogleDriveCard.tsx` → `0` errors (`1` warning).
4. **HIGH — Spoofable `x-forwarded-for` in [rateLimit.ts](file:///C:/Users/hp/Desktop/ShopAPP/backend/src/middleware/rateLimit.ts#L35):** Added `app.set('trust proxy', 1)` in [app.ts](file:///C:/Users/hp/Desktop/ShopAPP/backend/src/app.ts#L17) and switched limiter keying to `req.ip || req.socket.remoteAddress || 'unknown'`.
5. **MEDIUM — Missing graceful shutdown in [server.ts](file:///C:/Users/hp/Desktop/ShopAPP/backend/src/server.ts#L39-L59):** Added `SIGTERM`/`SIGINT` shutdown (`server.close` + `prisma.$disconnect()`) and `unhandledRejection` logging.

### Open Issues (Documented — Not Modified)
| Severity | Issue | Location / Evidence | Recommended Fix |
|---|---|---|---|
| **HIGH** | Backup omits v3 product extensions & custom expense categories | `src/services/backupService.ts` | Add `productVariants`, `productUnits`, `productSerials`, `productImages`, `customerPrices`, `customExpenseCategories` with `schemaVersion: 3` |
| **HIGH** | Unbounded Prisma queries | `33` `findMany(` vs `10` `take:` / `1` `skip:` in `backend/src/` | Add mandatory cursor/limit pagination to all listing endpoints |
| **HIGH** | Single-process in-memory rate limiter | `backend/src/middleware/rateLimit.ts` | Back rate limiting with Redis before scaling beyond 1 API instance |
| **HIGH** | 21 remaining ESLint errors | `customers.tsx`, `sales.tsx`, `debts/index.tsx`, `inventory/index.tsx`, `pay/index.tsx`, `purchases/index.tsx`, `AppDrawer.tsx` (`set-state-in-effect` & `react-hooks/refs`) | Refactor synchronous effect `setState` and ref reads during render |
| **MEDIUM** | Missing rate limiters on `/api/payments/submit` & `/api/admin/*` | `backend/src/routes/paymentRoutes.ts`, `adminRoutes.ts` | Apply route-appropriate rate limits |
| **MEDIUM** | Auto-generated `eslint.config.js` left untracked by `expo lint` | Root directory | Review and commit or remove intentionally |
| **LOW** | `REAL` floating-point representation for currency | SQLite & domain types | Consider rounding helper or integer minor units (`santim`) |

---

## 8. Scalability Limitations & Capacity Estimate

| Target Users | Readiness | Key Bottlenecks & Required Upgrades |
|---|---|---|
| **1,000 users** | **Ready** *(with Render PG migrations verified)* | Single Node instance + managed PostgreSQL can serve normal shop traffic comfortably. Monitor `bcrypt` auth spikes. |
| **10,000 users** | **Needs upgrades** | Enforce pagination across all `33` `findMany()` calls, add Redis rate limiting/caching, tune PgBouncer/Prisma connection pooling, verify indexes with PostgreSQL `EXPLAIN ANALYZE`, add rate limits to payment/admin routes. |
| **100,000 users** | **Not ready as-is** | Requires horizontal API replicas + load balancer, managed Redis, object storage (S3/R2) instead of local `backend/uploads/`, read replicas + table partitioning for `sync_events`/`license_audit_logs`, and full observability (APM, Sentry, slow-query alerts). |

---

## 9. Explicitly Not Verified in This Environment

- Live PostgreSQL query plans (`EXPLAIN ANALYZE`), real PG row-lock contention, and connection-pool saturation (`DATABASE_URL` not configured locally).
- Physical Android device startup time, frame-rate/jank, Hermes memory profile, and crash/power-loss recovery mid-SQLite-transaction.
- Multi-instance horizontal scaling and real network packet-loss / captive-portal interruption tests.
- Staging verification of the two new Prisma migrations against a copy of production Render PostgreSQL.

---

## 10. Files Changed During This QA Pass

- [backend/src/server.ts](file:///C:/Users/hp/Desktop/ShopAPP/backend/src/server.ts) — removed hardcoded admin seed password, added graceful shutdown & `unhandledRejection` handler.
- [backend/src/app.ts](file:///C:/Users/hp/Desktop/ShopAPP/backend/src/app.ts) — added `app.set('trust proxy', 1)`.
- [backend/src/middleware/rateLimit.ts](file:///C:/Users/hp/Desktop/ShopAPP/backend/src/middleware/rateLimit.ts) — switched to `req.ip || req.socket.remoteAddress || 'unknown'`.
- [src/components/backup/GoogleDriveCard.tsx](file:///C:/Users/hp/Desktop/ShopAPP/src/components/backup/GoogleDriveCard.tsx) — moved `useTranslation()` above early return.
- `admin-web/` — restored 25 tracked working-tree files from `Nedhi5376/Shopadmin.git` (`git -C admin-web checkout -- .`, `.env` preserved).
- [QUALITY-PERFORMANCE-REPORT.md](file:///C:/Users/hp/Desktop/ShopAPP/QUALITY-PERFORMANCE-REPORT.md) — this report.
