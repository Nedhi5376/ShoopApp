import type { CustomerProductPrice, Product, ProductUnit, ProductVariant } from '@/types/domain';
import { roundMoney } from '@/utils/format';

export type PriceTier = 'retail' | 'wholesale' | 'customer_specific';

export interface ResolvedPriceResult {
  unitPrice: number;
  priceTier: PriceTier;
  conversionFactor: number;
  unitName: string;
}

/**
 * Resolves the effective unit price for a sale line based on:
 * 1. Customer-specific price (if enabled and configured for this customer + product + unit)
 * 2. Wholesale price (if wholesale mode or quantity >= minWholesaleQty)
 * 3. Unit-specific retail/wholesale price (if selling in a pack/carton unit)
 * 4. Variant or base product retail selling price
 */
export function resolveEffectiveLinePrice(params: {
  product: Product;
  quantity: number;
  unitName?: string;
  variant?: ProductVariant;
  productUnits?: ProductUnit[];
  customerId?: string;
  customerPrices?: CustomerProductPrice[];
  preferWholesale?: boolean;
}): ResolvedPriceResult {
  const {
    product,
    quantity,
    unitName = product.unit,
    variant,
    productUnits = [],
    customerId,
    customerPrices = [],
    preferWholesale = false,
  } = params;

  const matchedUnit = productUnits.find(
    (u) => u.productId === product.id && u.unitName === unitName
  );
  const conversionFactor = matchedUnit?.conversionFactor && matchedUnit.conversionFactor > 0
    ? matchedUnit.conversionFactor
    : 1;

  if (customerId) {
    const custom = customerPrices.find(
      (cp) =>
        cp.customerId === customerId &&
        cp.productId === product.id &&
        cp.unitName === unitName
    );
    if (custom) {
      return {
        unitPrice: roundMoney(custom.customPrice),
        priceTier: 'customer_specific',
        conversionFactor,
        unitName,
      };
    }
  }

  const meetsWholesaleThreshold =
    preferWholesale ||
    (product.minWholesaleQty !== undefined &&
      product.minWholesaleQty > 0 &&
      quantity * conversionFactor >= product.minWholesaleQty);

  if (meetsWholesaleThreshold) {
    if (matchedUnit?.wholesalePrice !== undefined) {
      return {
        unitPrice: roundMoney(matchedUnit.wholesalePrice),
        priceTier: 'wholesale',
        conversionFactor,
        unitName,
      };
    }
    if (variant?.wholesalePrice !== undefined) {
      return {
        unitPrice: roundMoney(variant.wholesalePrice * conversionFactor),
        priceTier: 'wholesale',
        conversionFactor,
        unitName,
      };
    }
    if (product.wholesalePrice !== undefined) {
      return {
        unitPrice: roundMoney(product.wholesalePrice * conversionFactor),
        priceTier: 'wholesale',
        conversionFactor,
        unitName,
      };
    }
  }

  if (matchedUnit) {
    return {
      unitPrice: roundMoney(matchedUnit.retailPrice),
      priceTier: 'retail',
      conversionFactor,
      unitName,
    };
  }

  const baseRetail = variant ? variant.sellingPrice : product.sellingPrice;
  return {
    unitPrice: roundMoney(baseRetail * conversionFactor),
    priceTier: 'retail',
    conversionFactor,
    unitName,
  };
}
