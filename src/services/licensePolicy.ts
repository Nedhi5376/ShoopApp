import { APP_CONFIG } from '@/constants/config';
import type { LicenseInfo } from '@/types/domain';
import { type Result, err, ok } from '@/utils/errors';

/**
 * Option C hybrid licensing policy helpers:
 * - 'trial' and 'active' unlock all limits and features.
 * - 'free_basic' keeps core daily sales, reads, and local backup export unrestricted,
 *   while enforcing free-tier item caps on new product/customer creation.
 */
export function isPremiumOrTrial(license: LicenseInfo): boolean {
  return license.status === 'active' || license.status === 'trial';
}

export function canCreateProduct(license: LicenseInfo, activeProductCount: number): Result<void> {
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

export function canCreateCustomer(license: LicenseInfo, customerCount: number): Result<void> {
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
