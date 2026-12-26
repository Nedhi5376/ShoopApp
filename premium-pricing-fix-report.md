# Premium Pricing Configuration & Database Fix Report

## 1. Summary
Implemented the configurable **Early Adopter (`499` ETB, first `100` qualifying paid lifetime shop licenses) → Standard (`999` ETB)** pricing policy on the backend, mobile default config, and Admin Web Settings tab, along with the high-priority database/repository fixes identified in `deb.md` — **without modifying any historical `200` ETB records, existing licenses, trials, or unrelated features.**

---

## 2. Files Inspected
- `backend/prisma/schema.prisma`, `backend/prisma/migrations/*`
- `backend/src/config.ts`, `backend/src/constants/defaults.ts`
- `backend/src/repositories/types.ts`, `prismaStore.ts`, `inMemoryStore.ts`
- `backend/src/routes/paymentRoutes.ts`, `adminRoutes.ts`, `shopRoutes.ts`
- `backend/tests/api.test.ts`, `backend/tests/licensing.test.ts`
- `src/constants/config.ts`, `src/services/manualPaymentService.ts`, `src/app/pay/index.tsx`
- `admin-web/src/types.ts`, `admin-web/src/components/SettingsTab.tsx`
- `tests/pay.test.tsx`

## 3. Files Created
- `backend/src/services/pricingPolicy.ts` — centralized authoritative pricing resolver (`resolvePremiumPricing`).
- `backend/prisma/migrations/20261226_pricing_and_partial_tx_index/migration.sql` — replaces rigid unique constraint on `payment_submissions(payment_method, transaction_number)` with a partial unique index `WHERE status <> 'rejected' AND transaction_number IS NOT NULL`.
- `premium-pricing-fix-report.md` — this report.

## 4. Files Modified
- `backend/prisma/schema.prisma` — removed rigid `@@unique([paymentMethod, transactionNumber])` in favor of the partial unique index in SQL migration.
- `backend/src/constants/defaults.ts` & `backend/src/config.ts` — added `earlyAdopterPrice: 499`, `earlyAdopterLimit: 100`, `earlyAdopterEnabled: true`, `standardPrice: 999`; updated fallback `subscriptionFee` / `defaultLicenseFee` to `499`.
- `backend/src/repositories/types.ts` — added pricing fields to `AppSettingsRecord` and `getQualifyingPaidLicenseCount()` to `BackendStore`.
- `backend/src/repositories/inMemoryStore.ts` — added `getQualifyingPaidLicenseCount()`, updated `transferShopOwnership` to sync `licenses.ownerId`, logged `pricingTier` & `qualifyingCountAtApproval` in `approvePaymentSubmission`.
- `backend/src/repositories/prismaStore.ts` — added `getQualifyingPaidLicenseCount()`, loaded pricing fields in `getAppSettings()`, fixed `getShopLicense` to use `this.mapLicense(l)`, updated `transferShopOwnership` to sync `licenses.ownerId`, computed authoritative `pricingTier` & `qualifyingCountAtApproval` inside `approvePaymentSubmission` transaction.
- `backend/src/routes/paymentRoutes.ts` — computes authoritative `pricing` on `GET /api/payment-accounts` and `GET /api/payments/my-status`; rejects spoofed frontend `amountPaid` with `400 PRICE_MISMATCH` on `POST /api/payments/submit` and snapshots authoritative `pricing.currentPrice`.
- `backend/src/routes/adminRoutes.ts` — accepts `earlyAdopterPrice`, `earlyAdopterLimit`, `earlyAdopterEnabled`, `standardPrice` on `PUT /api/admin/settings` and returns live `pricing` snapshot on `GET`/`PUT /api/admin/settings`.
- `admin-web/src/types.ts` & `admin-web/src/components/SettingsTab.tsx` — added editable inputs for Early Adopter Price (`499`), Early Adopter License Limit (`100`), Standard Price (`999`), and campaign enable/disable checkbox.
- `src/constants/config.ts` — updated offline fallback `defaultActivationFee` to `499` (live price always comes from backend `pricing.currentPrice`).
- `backend/tests/api.test.ts`, `backend/tests/licensing.test.ts`, `tests/pay.test.tsx` — updated/added pricing policy, price-spoofing, rejected-tx resubmission, and historical-record preservation tests.

---

## 5. How the Pricing Policy Works
- **Authoritative source:** `app_settings` (`earlyAdopterPrice`, `earlyAdopterLimit`, `earlyAdopterEnabled`, `standardPrice`, `currency`) resolved exclusively by `backend/src/services/pricingPolicy.ts`.
- **Qualifying count (`getQualifyingPaidLicenseCount`):** Counts **only** `licenses` rows where `status = 'active'`, `license_type = 'LIFETIME'`, `expires_at IS NULL`, and `payment_id IS NOT NULL` pointing to an `approved` (`VERIFIED`) payment submission. Pending, rejected, revoked, refunded, and trial rows are **excluded**.
- **Campaign toggle & cap:** When `earlyAdopterEnabled === true` and `qualifyingCount < earlyAdopterLimit`, authoritative price is `earlyAdopterPrice` (`499 ETB`, tier `EARLY_ADOPTER`). Otherwise it automatically switches to `standardPrice` (`999 ETB`, tier `STANDARD`).
- **Historical price snapshots:** `payment_submissions.amount_paid` and `licenses.fee_amount` store the exact price at the time of purchase. Later config changes never modify existing rows.
- **Anti-tampering:** `POST /api/payments/submit` rejects any client-supplied `amountPaid` that does not match the backend-computed `pricing.currentPrice` (`400 PRICE_MISMATCH`).
- **Duplicate / rejected tx handling:** Partial unique index prevents duplicate active/verified `(payment_method, transaction_number)` pairs while allowing corrected resubmissions after a prior `'rejected'` submission.

## 6. Historical `200` ETB Data Protection
- **No bulk `UPDATE` statements** were created or executed against `licenses.fee_amount`, `activation_codes.fee_amount`, or `payment_submissions.amount_paid`.
- Existing `200` ETB rows, activated `LIFETIME` licenses (`expires_at = NULL`), and legacy `trial_ends_at` values remain completely untouched.
- Verified in `backend/tests/api.test.ts` (historical `200` ETB activation codes continue issuing and redeeming cleanly) and `backend/tests/licensing.test.ts` (early-adopter `499` ETB licenses remain `499` ETB after price transitions to `999` ETB).

## 7. Verification Status (Implemented / Tested / Not Verified)
- **Implemented & Verified via Automated Tests:**
  - Centralized `resolvePremiumPricing` & `earlyAdopterEnabled` toggle.
  - Authoritative price enforcement & `400 PRICE_MISMATCH` rejection on spoofed amounts.
  - Qualifying count excluding pending, rejected, revoked, refunded, and trial records.
  - Rejected transaction reference resubmission.
  - Per-shop `LIFETIME` isolation (`expiresAt = NULL`) & historical fee immutability.
  - Admin `PUT /api/admin/settings` dynamic configuration & `admin-web` build.
- **Not Verified in This Environment:**
  - Live PostgreSQL `SERIALIZABLE` concurrency load test & `prisma migrate deploy` against a staging copy of production DB (no `DATABASE_URL` connected in this session).
  - Admin Dashboard live qualifying-count progress card UI (backend already returns live `pricing` on `GET /api/admin/settings`; adding a read-only banner displaying `qualifyingCount / earlyAdopterLimit` in `admin-web` is a small optional UI follow-up).
  - `schema.prisma` default annotations (`@default(200)`) on `License.feeAmount` and `ActivationCode.feeAmount` were intentionally left unchanged to avoid altering existing PostgreSQL column defaults unnecessarily; backend code always supplies explicit fee values.

*(Final test command outputs from the current run are reported directly in the assistant response.)*
