export type BusinessModel = 'product' | 'service' | 'hybrid';

export interface BusinessFeatureConfig {
  enableBarcode: boolean;
  enableExpiry: boolean;
  enableVariants: boolean;
  enableMultipleImages: boolean;
  enableSerialImei: boolean;
  enableWarranty: boolean;
  enableWholesalePricing: boolean;
  enableCustomerPricing: boolean;
  enableUnitConversions: boolean;
  enableWeightLength: boolean;
}

export const DEFAULT_FEATURE_CONFIG: BusinessFeatureConfig = {
  enableBarcode: true,
  enableExpiry: false,
  enableVariants: false,
  enableMultipleImages: false,
  enableSerialImei: false,
  enableWarranty: false,
  enableWholesalePricing: false,
  enableCustomerPricing: false,
  enableUnitConversions: false,
  enableWeightLength: false,
};

export interface SeedBusinessSubcategory {
  id: string;
  key: string;
  name: string;
  sortOrder: number;
  defaultConfig?: Partial<BusinessFeatureConfig>;
}

export interface SeedBusinessCategory {
  id: string;
  key: string;
  name: string;
  description: string;
  businessModel: BusinessModel;
  sortOrder: number;
  isActive: boolean;
  defaultConfig: BusinessFeatureConfig;
  subcategories: SeedBusinessSubcategory[];
}

export const DEFAULT_BUSINESS_CATEGORIES: SeedBusinessCategory[] = [
  {
    id: 'bcat-general-grocery',
    key: 'general_grocery',
    name: 'General Store / Grocery',
    description: 'Neighborhood shops, grocery stores, mini markets, general merchandise, and household goods.',
    businessModel: 'product',
    sortOrder: 1,
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: true,
      enableExpiry: true,
    },
    subcategories: [
      { id: 'bsub-small-neighborhood', key: 'small_neighborhood_shop', name: 'Small neighborhood shops', sortOrder: 1 },
      { id: 'bsub-grocery-store', key: 'grocery_store', name: 'Grocery stores', sortOrder: 2 },
      { id: 'bsub-mini-market', key: 'mini_market', name: 'Mini markets', sortOrder: 3 },
      { id: 'bsub-general-merchandise', key: 'general_merchandise', name: 'General merchandise shops', sortOrder: 4 },
      { id: 'bsub-household-products', key: 'household_products', name: 'Household products shops', sortOrder: 5 },
    ],
  },
  {
    id: 'bcat-clothing-fashion',
    key: 'clothing_fashion',
    name: 'Clothing & Fashion',
    description: 'Apparel, shoes, bags, and traditional clothing with size, color, and variant stock.',
    businessModel: 'product',
    sortOrder: 2,
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: false,
      enableVariants: true,
      enableMultipleImages: true,
    },
    subcategories: [
      { id: 'bsub-mens-clothing', key: 'mens_clothing', name: "Men's clothing", sortOrder: 1 },
      { id: 'bsub-womens-clothing', key: 'womens_clothing', name: "Women's clothing", sortOrder: 2 },
      { id: 'bsub-childrens-clothing', key: 'childrens_clothing', name: "Children's clothing", sortOrder: 3 },
      { id: 'bsub-shoes', key: 'shoes', name: 'Shoes', sortOrder: 4 },
      { id: 'bsub-bags', key: 'bags', name: 'Bags', sortOrder: 5 },
      { id: 'bsub-traditional-clothing', key: 'traditional_clothing', name: 'Traditional clothing', sortOrder: 6 },
    ],
  },
  {
    id: 'bcat-electronics-mobile',
    key: 'electronics_mobile',
    name: 'Electronics & Mobile',
    description: 'Mobile phones, accessories, computers, and electrical devices with IMEI/serial and warranty tracking.',
    businessModel: 'product',
    sortOrder: 3,
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: true,
      enableSerialImei: true,
      enableWarranty: true,
      enableVariants: true,
    },
    subcategories: [
      { id: 'bsub-mobile-phones', key: 'mobile_phones', name: 'Mobile phones', sortOrder: 1 },
      { id: 'bsub-phone-accessories', key: 'phone_accessories', name: 'Phone accessories', sortOrder: 2 },
      { id: 'bsub-computer-accessories', key: 'computer_accessories', name: 'Computer accessories', sortOrder: 3 },
      { id: 'bsub-electronics', key: 'electronics', name: 'Electronics', sortOrder: 4 },
      { id: 'bsub-electrical-devices', key: 'electrical_devices', name: 'Electrical devices', sortOrder: 5 },
    ],
  },
  {
    id: 'bcat-wholesale-bulk',
    key: 'wholesale_bulk',
    name: 'Wholesale & Bulk Store',
    description: 'Wholesale and mixed retail-wholesale shops with unit conversions, bulk pricing, and customer pricing.',
    businessModel: 'product',
    sortOrder: 4,
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: true,
      enableWholesalePricing: true,
      enableCustomerPricing: true,
      enableUnitConversions: true,
    },
    subcategories: [
      { id: 'bsub-food-wholesale', key: 'food_wholesale', name: 'Food wholesale', sortOrder: 1 },
      { id: 'bsub-beverage-wholesale', key: 'beverage_wholesale', name: 'Beverage wholesale', sortOrder: 2 },
      { id: 'bsub-household-wholesale', key: 'household_wholesale', name: 'Household goods wholesale', sortOrder: 3 },
      { id: 'bsub-general-wholesale', key: 'general_wholesale', name: 'General merchandise wholesale', sortOrder: 4 },
      { id: 'bsub-mixed-wholesale', key: 'mixed_wholesale_retail', name: 'Mixed wholesale and retail shops', sortOrder: 5 },
    ],
  },
  {
    id: 'bcat-hardware-building',
    key: 'hardware_building',
    name: 'Hardware & Building Materials',
    description: 'Construction materials, steel, paint, plumbing, electrical supplies, and tools.',
    businessModel: 'product',
    sortOrder: 5,
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: false,
      enableWholesalePricing: true,
      enableUnitConversions: true,
      enableWeightLength: true,
    },
    subcategories: [
      { id: 'bsub-cement-construction', key: 'cement_construction', name: 'Cement and construction materials', sortOrder: 1 },
      { id: 'bsub-steel-iron', key: 'steel_iron', name: 'Steel and iron products', sortOrder: 2 },
      { id: 'bsub-paint', key: 'paint', name: 'Paint', sortOrder: 3 },
      { id: 'bsub-electrical-materials', key: 'electrical_materials', name: 'Electrical materials', sortOrder: 4 },
      { id: 'bsub-plumbing-materials', key: 'plumbing_materials', name: 'Plumbing materials', sortOrder: 5 },
      { id: 'bsub-building-tools', key: 'building_tools', name: 'Building tools', sortOrder: 6 },
    ],
  },
];

const LEGACY_BUSINESS_TYPE_MAP: Record<string, { categoryKey: string; subcategoryKey?: string }> = {
  grocery: { categoryKey: 'general_grocery', subcategoryKey: 'grocery_store' },
  general_merchandise: { categoryKey: 'general_grocery', subcategoryKey: 'general_merchandise' },
  cosmetics: { categoryKey: 'general_grocery', subcategoryKey: 'household_products' },
  stationery: { categoryKey: 'general_grocery', subcategoryKey: 'general_merchandise' },
  clothing: { categoryKey: 'clothing_fashion', subcategoryKey: 'mens_clothing' },
  electronics: { categoryKey: 'electronics_mobile', subcategoryKey: 'electronics' },
  building_materials: { categoryKey: 'hardware_building', subcategoryKey: 'cement_construction' },
};

export function resolveLegacyBusinessType(businessType?: string): {
  categoryKey: string;
  subcategoryKey?: string;
} {
  if (!businessType) {
    return { categoryKey: 'general_grocery', subcategoryKey: 'general_merchandise' };
  }
  const direct = DEFAULT_BUSINESS_CATEGORIES.find((c) => c.key === businessType);
  if (direct) {
    return { categoryKey: direct.key, subcategoryKey: direct.subcategories[0]?.key };
  }
  return LEGACY_BUSINESS_TYPE_MAP[businessType] ?? { categoryKey: 'general_grocery', subcategoryKey: 'general_merchandise' };
}

export function resolveFeatureConfig(
  categoryKey?: string,
  overrides?: Partial<BusinessFeatureConfig> | null
): BusinessFeatureConfig {
  const resolvedKey = resolveLegacyBusinessType(categoryKey).categoryKey;
  const category = DEFAULT_BUSINESS_CATEGORIES.find((c) => c.key === resolvedKey);
  return {
    ...(category?.defaultConfig ?? DEFAULT_FEATURE_CONFIG),
    ...(overrides ?? {}),
  };
}
