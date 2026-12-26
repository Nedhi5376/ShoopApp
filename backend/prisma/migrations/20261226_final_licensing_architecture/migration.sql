-- Additive migration for the finalized licensing architecture:
-- Account-level 15-day free trial, shop-level LIFETIME Premium license,
-- device tracking, license activations, payment uniqueness, and audit logging.

CREATE TABLE IF NOT EXISTS "account_trials" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "trial_ends_at" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "account_trials_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "account_trials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "account_trials_user_id_key" ON "account_trials"("user_id");

-- Extend existing licenses table to serve as ShopLicense (preserves all existing rows)
ALTER TABLE "licenses" ADD COLUMN IF NOT EXISTS "owner_id" TEXT;
ALTER TABLE "licenses" ADD COLUMN IF NOT EXISTS "license_type" TEXT NOT NULL DEFAULT 'LIFETIME';
ALTER TABLE "licenses" ADD COLUMN IF NOT EXISTS "purchased_at" TIMESTAMP(3);
ALTER TABLE "licenses" ADD COLUMN IF NOT EXISTS "payment_id" TEXT;
ALTER TABLE "licenses" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX IF NOT EXISTS "licenses_payment_id_key" ON "licenses"("payment_id");
CREATE INDEX IF NOT EXISTS "licenses_owner_id_idx" ON "licenses"("owner_id");

-- Extend existing payment_submissions table (preserves all existing rows)
ALTER TABLE "payment_submissions" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'ETB';
CREATE UNIQUE INDEX IF NOT EXISTS "payment_submissions_payment_method_transaction_number_key"
  ON "payment_submissions"("payment_method", "transaction_number");
CREATE INDEX IF NOT EXISTS "payment_submissions_shop_id_status_idx"
  ON "payment_submissions"("shop_id", "status");
CREATE INDEX IF NOT EXISTS "payment_submissions_transaction_number_idx"
  ON "payment_submissions"("transaction_number");

CREATE TABLE IF NOT EXISTS "devices" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "device_fingerprint" TEXT NOT NULL,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "registered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "devices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "devices_user_id_device_fingerprint_key"
  ON "devices"("user_id", "device_fingerprint");
CREATE INDEX IF NOT EXISTS "devices_device_fingerprint_idx" ON "devices"("device_fingerprint");

CREATE TABLE IF NOT EXISTS "license_activations" (
  "id" TEXT NOT NULL,
  "shop_license_id" TEXT NOT NULL,
  "device_id" TEXT NOT NULL,
  "activated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deactivated_at" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',

  CONSTRAINT "license_activations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "license_activations_shop_license_id_fkey" FOREIGN KEY ("shop_license_id") REFERENCES "licenses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "license_activations_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "license_activations_shop_license_id_status_idx"
  ON "license_activations"("shop_license_id", "status");
CREATE INDEX IF NOT EXISTS "license_activations_device_id_status_idx"
  ON "license_activations"("device_id", "status");

CREATE TABLE IF NOT EXISTS "license_audit_logs" (
  "id" TEXT NOT NULL,
  "actor_user_id" TEXT,
  "target_user_id" TEXT,
  "shop_id" TEXT,
  "shop_license_id" TEXT,
  "payment_id" TEXT,
  "device_id" TEXT,
  "action" TEXT NOT NULL,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "license_audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "license_audit_logs_shop_id_created_at_idx"
  ON "license_audit_logs"("shop_id", "created_at");
CREATE INDEX IF NOT EXISTS "license_audit_logs_target_user_id_created_at_idx"
  ON "license_audit_logs"("target_user_id", "created_at");
CREATE INDEX IF NOT EXISTS "license_audit_logs_action_created_at_idx"
  ON "license_audit_logs"("action", "created_at");

-- Backfill owner_id on existing licenses from shops.owner_id
UPDATE "licenses" l
SET "owner_id" = s."owner_id"
FROM "shops" s
WHERE l."shop_id" = s."id" AND l."owner_id" IS NULL;

-- Backfill account_trials from existing users' earliest license trial_ends_at (preserves legacy trial dates)
INSERT INTO "account_trials" ("id", "user_id", "started_at", "trial_ends_at", "status", "created_at", "updated_at")
SELECT
  gen_random_uuid()::text,
  s."owner_id",
  MIN(l."created_at"),
  MIN(l."trial_ends_at"),
  CASE WHEN MIN(l."trial_ends_at") <= NOW() THEN 'EXPIRED' ELSE 'ACTIVE' END,
  NOW(),
  NOW()
FROM "shops" s
JOIN "licenses" l ON l."shop_id" = s."id"
WHERE l."trial_ends_at" IS NOT NULL
GROUP BY s."owner_id"
ON CONFLICT ("user_id") DO NOTHING;
