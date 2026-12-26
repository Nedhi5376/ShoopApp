-- Targeted additive DB fix from deb.md audit:
-- Replaces the rigid unique index on payment_submissions(payment_method, transaction_number)
-- with a partial unique index excluding rejected rows so rejected submissions can be corrected
-- and resubmitted while still preventing duplicate active/verified transaction references.
-- NOTE: Does NOT modify any historical fee_amount, amount_paid, trial_ends_at, or license rows.

DROP INDEX IF EXISTS "payment_submissions_payment_method_transaction_number_key";

CREATE UNIQUE INDEX IF NOT EXISTS "payment_submissions_active_tx_ref_key"
  ON "payment_submissions"("payment_method", "transaction_number")
  WHERE "status" <> 'rejected' AND "transaction_number" IS NOT NULL;
