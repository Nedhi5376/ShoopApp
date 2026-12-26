import type { AppSettingsRecord } from '../repositories/types';

export type PremiumPricingTier = 'EARLY_ADOPTER' | 'STANDARD';

export interface PremiumPricingSnapshot {
  currentPrice: number;
  currentTier: PremiumPricingTier;
  earlyAdopterPrice: number;
  earlyAdopterLimit: number;
  earlyAdopterEnabled: boolean;
  standardPrice: number;
  qualifyingCount: number;
  earlyAdopterRemaining: number;
  currency: string;
}

/**
 * Authoritative backend pricing resolver.
 * - Counts ONLY successfully activated, non-revoked, non-refunded LIFETIME shop licenses
 *   with a verified payment (pending/rejected/cancelled/refunded/trial rows are excluded).
 * - Never mutates historical purchase amounts on existing licenses, activation codes, or payments.
 */
export function resolvePremiumPricing(
  settings: Pick<
    AppSettingsRecord,
    | 'earlyAdopterPrice'
    | 'earlyAdopterLimit'
    | 'earlyAdopterEnabled'
    | 'standardPrice'
    | 'currency'
  >,
  qualifyingCount: number
): PremiumPricingSnapshot {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(qualifyingCount) ? qualifyingCount : 0));
  const safeLimit = Math.max(
    0,
    Math.floor(Number.isFinite(settings.earlyAdopterLimit) ? settings.earlyAdopterLimit : 0)
  );
  const earlyPrice = Math.max(0, settings.earlyAdopterPrice);
  const stdPrice = Math.max(0, settings.standardPrice);
  const enabled = settings.earlyAdopterEnabled !== false;
  const isEarlyAdopter = enabled && safeLimit > 0 && safeCount < safeLimit;

  return {
    currentPrice: isEarlyAdopter ? earlyPrice : stdPrice,
    currentTier: isEarlyAdopter ? 'EARLY_ADOPTER' : 'STANDARD',
    earlyAdopterPrice: earlyPrice,
    earlyAdopterLimit: safeLimit,
    earlyAdopterEnabled: enabled,
    standardPrice: stdPrice,
    qualifyingCount: safeCount,
    earlyAdopterRemaining: enabled ? Math.max(0, safeLimit - safeCount) : 0,
    currency: settings.currency,
  };
}
