import { APP_CONFIG } from '@/constants/config';
import type { LicenseInfo } from '@/types/domain';
import { type Result, err, ok } from '@/utils/errors';

/**
 * Usage-based offline licensing policy:
 * - 'active' = One-time 200 ETB payment -> Unlimited Lifetime Offline use.
 * - 'trial' / 'free_basic' = Free Starter with 15 free uses (not based on days);
 *   reading existing records and exporting backups remain unrestricted, while creating
 *   new records after 15 uses prompts the user to unlock Unlimited Lifetime Premium.
 */
export function isPremiumOrTrial(license: LicenseInfo): boolean {
  return license.status === 'active' || license.status === 'trial';
}

export function getRemainingFreeUses(
  license: LicenseInfo,
  freeUsesUsed: number,
  freeUseLimit: number = APP_CONFIG.license.freeUseLimit
): number {
  if (license.status === 'active') {
    return Infinity;
  }
  return Math.max(0, freeUseLimit - Math.max(0, freeUsesUsed));
}

export function canPerformFreeAction(
  license: LicenseInfo,
  freeUsesUsed: number,
  freeUseLimit: number = APP_CONFIG.license.freeUseLimit
): Result<void> {
  if (license.status === 'active') {
    return ok(undefined);
  }
  if (freeUsesUsed >= freeUseLimit) {
    return err(
      'LICENSE_LIMIT',
      `You have used all ${freeUseLimit} free uses. Pay ${license.feeAmount} ${license.currency} once to unlock Unlimited Lifetime Offline Premium.`
    );
  }
  return ok(undefined);
}

export function canCreateProduct(
  license: LicenseInfo,
  activeProductCount: number,
  freeUsesUsed?: number,
  freeUseLimit: number = APP_CONFIG.license.freeUseLimit
): Result<void> {
  if (typeof freeUsesUsed === 'number') {
    const usageCheck = canPerformFreeAction(license, freeUsesUsed, freeUseLimit);
    if (!usageCheck.ok) return usageCheck;
  }
  if (isPremiumOrTrial(license)) {
    return ok(undefined);
  }
  const max = APP_CONFIG.license.freeLimits.maxProducts;
  if (activeProductCount >= max) {
    return err(
      'LICENSE_LIMIT',
      `Free Basic plan supports up to ${max} active products. Upgrade to Premium for unlimited products.`
    );
  }
  return ok(undefined);
}

export function canCreateCustomer(
  license: LicenseInfo,
  customerCount: number,
  freeUsesUsed?: number,
  freeUseLimit: number = APP_CONFIG.license.freeUseLimit
): Result<void> {
  if (typeof freeUsesUsed === 'number') {
    const usageCheck = canPerformFreeAction(license, freeUsesUsed, freeUseLimit);
    if (!usageCheck.ok) return usageCheck;
  }
  if (isPremiumOrTrial(license)) {
    return ok(undefined);
  }
  const max = APP_CONFIG.license.freeLimits.maxCustomers;
  if (customerCount >= max) {
    return err(
      'LICENSE_LIMIT',
      `Free Basic plan supports up to ${max} customers. Upgrade to Premium for unlimited customers.`
    );
  }
  return ok(undefined);
}
