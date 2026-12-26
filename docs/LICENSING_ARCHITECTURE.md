# Final Premium Licensing Architecture

## 1. Business Model

| Concept | Scope | Duration / Billing | Notes |
|---|---|---|---|
| **Free Trial** | **Account-level** (`AccountTrial.userId` unique) | **15 days** (configurable via `app_settings.trialDays`) | One trial per account (with device-level abuse protection). Shared across all shops under the account. Creating or switching shops never resets or extends the trial. |
| **Premium License** | **Shop-level** (`licenses.shop_id` unique) | **One-time payment, LIFETIME** (`expiresAt = NULL`) | One verified payment activates **one specific shop**. No recurring subscription or auto-renewal. Remains `ACTIVE` indefinitely unless revoked or refunded by an authorized admin. |
| **Expired Unlicensed Shop** | **Shop-level** | Read-Only (`READ_ONLY` / `free_basic`) | Viewing records, reports, and exporting backups remain unrestricted. Creating or modifying products, sales, purchases, customers, suppliers, or expenses is blocked. Existing data is never deleted. |

**Existing users:** Existing saved `trialEndsAt` dates are preserved and are **never retroactively shortened**.

---

## 2. Database Entities

### PostgreSQL / Prisma ([schema.prisma](../backend/prisma/schema.prisma))
Migration: `backend/prisma/migrations/20261226_final_licensing_architecture/migration.sql` (additive & backfill-safe):
- **`account_trials`** (`AccountTrial`): `id`, `user_id` (`UNIQUE`), `started_at`, `trial_ends_at`, `status` (`ACTIVE | EXPIRED`), `created_at`, `updated_at`.
- **`licenses`** (reused as `ShopLicense`): existing columns preserved + `owner_id`, `license_type` (`LIFETIME`), `purchased_at`, `payment_id` (`UNIQUE`), `updated_at`. Lifetime licenses always have `expires_at = NULL`.
- **`payment_submissions`** (reused as `Payment`): existing columns preserved + `currency` (`ETB`), unique `(payment_method, transaction_number)` constraint, indexes on `(shop_id, status)` and `transaction_number`.
- **`devices`** (`Device`): `id`, `user_id`, `device_fingerprint`, `last_seen_at`, `status` (`ACTIVE | REVOKED`), `registered_at`. Unique `(user_id, device_fingerprint)`.
- **`license_activations`** (`LicenseActivation`): `id`, `shop_license_id`, `device_id`, `activated_at`, `deactivated_at`, `status` (`ACTIVE | DEACTIVATED | REVOKED`).
- **`license_audit_logs`** (`LicenseAuditLog`): records `TRIAL_STARTED`, `TRIAL_ABUSE_FLAGGED`, `LICENSE_CREATED`, `PAYMENT_VERIFIED`, `PAYMENT_REJECTED`, `PAYMENT_REFUNDED`, `LICENSE_ACTIVATED`, `LICENSE_RESTORED`, `DEVICE_TRANSFERRED`, `LICENSE_REVOKED`, `LICENSE_REFUNDED`, `ADMIN_UPDATED`.

### Local SQLite ([migrations.ts](../src/database/migrations.ts))
- **v4 (`final_licensing_architecture`)**: additive columns on `licenses` + `account_trials`, `devices`, `license_activations`, and `license_audit_logs` tables.
- **`app_settings`**: stores `last_seen_timestamp` (offline clock-rollback protection) and `shared_trial_ends_at`.

---

## 3. Access Control Priority

1. Verify authenticated user.
2. Verify shop ownership / membership (`requireShopMember`).
3. Check the selected shop's active `LIFETIME` Premium license (`status === 'active'`, `expiresAt === null`).
4. Check the account-level `AccountTrial` (`status === 'ACTIVE'` and `trialEndsAt > effectiveNow`).
5. Otherwise enforce **Strict Read-Only**.

---

## 4. API Endpoints

### Shop Owner / Public
- `GET /api/v1/payment-accounts` — live payment accounts, pricing, `trialDays`, `serverTime`.
- `POST /api/v1/payments/submit` — shop-specific manual payment submission (`CBE`, `Telebirr`, `E-Birr`, `Coopebirr`). Rejects invalid shop ownership (`400 INVALID_SHOP`), duplicate transaction references (`409 DUPLICATE_TRANSACTION`), and duplicate pending submissions for the same shop (`409 PENDING_PAYMENT_EXISTS`).
- `GET /api/v1/payments/my-status?shopId=...` — returns shop-specific `license`, account-wide `accountTrial`, `subscriptionStatus`, and `serverTime`.
- `GET /api/v1/shops/:shopId/license` — returns shop-specific `license`, `accountTrial`, and `serverTime`.
- `POST /api/v1/shops/:shopId/licenses/redeem` — single-use activation code redemption inside a transaction, creating `Device`, `LicenseActivation`, and `LicenseAuditLog` entries.

### Platform Admin (`requirePlatformAdmin`)
- `PATCH /api/v1/admin/payments/:id/approve` — transactional verification & activation of **only** the targeted shop (`409` on already processed, reused payment, or missing `shopId` for multi-shop owners).
- `PATCH /api/v1/admin/payments/:id/reject` — marks rejected with audit log.
- `POST /api/v1/admin/shops/:shopId/license/revoke` — requires reason (`notes`), deactivates active device bindings, records `LICENSE_REVOKED`.
- `POST /api/v1/admin/shops/:shopId/license/refund` — requires reason (`notes`), marks license & linked payment refunded, records `PAYMENT_REFUNDED` + `LICENSE_REFUNDED`.
- `POST /api/v1/admin/shops/:shopId/license/restore` — restores revoked shop license as `LIFETIME` (`expiresAt = NULL`), records `LICENSE_RESTORED`.
- `POST /api/v1/admin/shops/:shopId/license/transfer-device` — replaces active device binding without charging again, records `DEVICE_TRANSFERRED`.
- `GET /api/v1/admin/users/:userId/trial` — inspects account trial and registered devices.
- `GET /api/v1/admin/audit-logs` — filterable by `shopId`, `userId`, `action`, `limit`.

---

## 5. Offline-First Security & Limitations

- Verified `trialEndsAt` and `license` status are cached locally in SQLite so offline operation and verified Premium access continue without connectivity.
- `last_seen_timestamp` prevents extending the trial by moving the device clock backward, and server time (`serverTime` / HTTP `Date` header) advances it whenever online.
- **Unavoidable client-side limitations:** On rooted/jailbroken devices, a determined user can tamper with local storage, system clocks before first server contact, or device identifiers. Therefore, authoritative enforcement always happens on the backend during authentication, sync, payment verification, and license restoration.

---

## 6. Migration & Deployment Instructions

1. **Back up the production PostgreSQL database** before applying migrations.
2. Run against a staging copy first:
   ```bash
   cd backend
   npx prisma generate
   npx prisma migrate deploy
   ```
   The migration backfills `licenses.owner_id` from `shops.owner_id` and creates `account_trials` from each owner's earliest existing `licenses.trial_ends_at` (preserving legacy trial dates).
3. On mobile clients, SQLite migration **v4** runs automatically inside a transaction on app startup without deleting any existing business records or paid licenses.
4. Confirm/update `trialDays` (`15`) and pricing in the Admin Dashboard Settings tab.
