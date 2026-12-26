import { APP_CONFIG } from '@/constants/config';
import type { LicenseInfo, LicenseStatus } from '@/types/domain';
import { type Result, err, ok } from '@/utils/errors';

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Time-based offline licensing policy (15-day free trial, strict read-only after expiry):
 * - 'active' = One-time payment -> Unlimited Lifetime Offline use.
 * - 'trial' = Full access during the shared device/account trial window (default 15 days).
 * - Expired 'trial' / 'free_basic' = Strict Read-Only mode: reading existing records and
 *   exporting backups remain unrestricted, while creating new products, sales, purchases,
 *   customers, suppliers, or expenses requires unlocking Lifetime Offline Premium.
 * - Offline clock-rollback protection uses `Math.max(Date.now(), lastSeenTimestamp)`.
 */
export function getEffectiveNowMs(lastSeenTimestamp?: number, nowMs: number = Date.now()): number {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeLastSeen =
    typeof lastSeenTimestamp === 'number' && Number.isFinite(lastSeenTimestamp)
      ? lastSeenTimestamp
      : 0;
  return Math.max(safeNow, safeLastSeen);
}

/**
 * Resolves the shared trial expiration timestamp without retroactively shortening
 * existing users' saved `trialEndsAt`. Uses the earliest valid existing timestamp
 * when present; only assigns `nowMs + trialDays * DAY_MS` for brand-new users.
 */
export function resolveSharedTrialEndsAt(
  candidates: Array<string | undefined>,
  trialDays: number = APP_CONFIG.license.trialDays,
  nowMs: number = Date.now()
): string {
  const earliest = pickEarliestTrialEndsAt(candidates);
  if (earliest) {
    return earliest;
  }
  const safeDays = Math.max(0, Number.isFinite(trialDays) ? trialDays : APP_CONFIG.license.trialDays);
  return new Date(nowMs + safeDays * DAY_MS).toISOString();
}

export function pickEarliestTrialEndsAt(candidates: Array<string | undefined>): string | undefined {
  let earliestMs = Infinity;
  let earliestIso: string | undefined;
  for (const iso of candidates) {
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms < earliestMs) {
      earliestMs = ms;
      earliestIso = new Date(ms).toISOString();
    }
  }
  return earliestIso;
}

export function getRemainingTrialDays(license: LicenseInfo, nowMs: number = Date.now()): number {
  if (license.status === 'active') {
    return Infinity;
  }
  if (license.status === 'free_basic' || !license.trialEndsAt) {
    return 0;
  }
  const endsMs = Date.parse(license.trialEndsAt);
  if (!Number.isFinite(endsMs)) {
    return 0;
  }
  const diff = endsMs - nowMs;
  if (diff <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(diff / DAY_MS));
}

export function isTrialExpired(license: LicenseInfo, nowMs: number = Date.now()): boolean {
  if (license.status === 'active') {
    return false;
  }
  return getRemainingTrialDays(license, nowMs) <= 0;
}

export function isPremiumOrTrial(license: LicenseInfo, nowMs: number = Date.now()): boolean {
  return license.status === 'active' || (license.status === 'trial' && !isTrialExpired(license, nowMs));
}

export function getEffectiveLicenseStatus(
  license: LicenseInfo,
  nowMs: number = Date.now()
): LicenseStatus {
  if (license.status === 'active') {
    return 'active';
  }
  if (license.status === 'free_basic' || isTrialExpired(license, nowMs)) {
    return 'free_basic';
  }
  return 'trial';
}

export function canPerformFreeAction(
  license: LicenseInfo,
  nowMs: number = Date.now(),
  trialDays: number = APP_CONFIG.license.trialDays
): Result<void> {
  if (isPremiumOrTrial(license, nowMs)) {
    return ok(undefined);
  }
  return err(
    'LICENSE_LIMIT',
    `Your ${trialDays}-day free trial has ended. Pay ${license.feeAmount} ${license.currency} once to unlock Unlimited Lifetime Offline Premium.`
  );
}

export function canCreateProduct(
  license: LicenseInfo,
  _activeProductCount?: number,
  nowMs: number = Date.now(),
  trialDays: number = APP_CONFIG.license.trialDays
): Result<void> {
  return canPerformFreeAction(license, nowMs, trialDays);
}

export function canCreateCustomer(
  license: LicenseInfo,
  _customerCount?: number,
  nowMs: number = Date.now(),
  trialDays: number = APP_CONFIG.license.trialDays
): Result<void> {
  return canPerformFreeAction(license, nowMs, trialDays);
}
