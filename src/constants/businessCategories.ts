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

export interface BusinessSubcategoryDef {
  id: string;
  key: string;
  name: string;
  defaultConfig?: Partial<BusinessFeatureConfig>;
}

export interface BusinessCategoryDef {
  id: string;
  key: string;
  name: string;
  description: string;
  businessModel: BusinessModel;
  isActive: boolean;
  defaultConfig: BusinessFeatureConfig;
  relevantFeatures: Array<keyof BusinessFeatureConfig>;
  defaultUnits: readonly string[];
  defaultProductCategories: readonly string[];
  subcategories: BusinessSubcategoryDef[];
}

export const BUSINESS_CATEGORIES_V1: BusinessCategoryDef[] = [
  {
    id: 'bcat-general-grocery',
    key: 'general_grocery',
    name: 'General Store / Grocery',
    description: 'Neighborhood shops, grocery stores, mini markets, general merchandise, and household goods.',
    businessModel: 'product',
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: true,
      enableExpiry: true,
    },
    relevantFeatures: ['enableBarcode', 'enableExpiry'],
    defaultUnits: ['kg', 'g', 'liter', 'pcs', 'pack', 'box', 'bag', 'dozen'],
    defaultProductCategories: [
      'Grains & Sugar',
      'Cooking Oil & Spices',
      'Beverages & Tea',
      'Soap & Household',
      'Snacks & Essentials',
    ],
    subcategories: [
      { id: 'bsub-small-neighborhood', key: 'small_neighborhood_shop', name: 'Small neighborhood shops' },
      { id: 'bsub-grocery-store', key: 'grocery_store', name: 'Grocery stores' },
      { id: 'bsub-mini-market', key: 'mini_market', name: 'Mini markets' },
      { id: 'bsub-general-merchandise', key: 'general_merchandise', name: 'General merchandise shops' },
      { id: 'bsub-household-products', key: 'household_products', name: 'Household products shops' },
    ],
  },
  {
    id: 'bcat-clothing-fashion',
    key: 'clothing_fashion',
    name: 'Clothing & Fashion',
    description: 'Apparel, shoes, bags, and traditional clothing with size, color, and variant stock.',
    businessModel: 'product',
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: false,
      enableVariants: true,
      enableMultipleImages: true,
    },
    relevantFeatures: ['enableVariants', 'enableMultipleImages'],
    defaultUnits: ['pcs', 'pack', 'dozen'],
    defaultProductCategories: [
      "Men's Clothing",
      "Women's Clothing",
      "Children's Clothing",
      'Shoes',
      'Bags & Traditional',
    ],
    subcategories: [
      { id: 'bsub-mens-clothing', key: 'mens_clothing', name: "Men's clothing" },
      { id: 'bsub-womens-clothing', key: 'womens_clothing', name: "Women's clothing" },
      { id: 'bsub-childrens-clothing', key: 'childrens_clothing', name: "Children's clothing" },
      { id: 'bsub-shoes', key: 'shoes', name: 'Shoes' },
      { id: 'bsub-bags', key: 'bags', name: 'Bags' },
      { id: 'bsub-traditional-clothing', key: 'traditional_clothing', name: 'Traditional clothing' },
    ],
  },
  {
    id: 'bcat-electronics-mobile',
    key: 'electronics_mobile',
    name: 'Electronics & Mobile',
    description: 'Mobile phones, accessories, computers, and electrical devices with IMEI/serial and warranty tracking.',
    businessModel: 'product',
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: true,
      enableSerialImei: true,
      enableWarranty: true,
      enableVariants: true,
    },
    relevantFeatures: ['enableBarcode', 'enableSerialImei', 'enableWarranty', 'enableVariants'],
    defaultUnits: ['pcs', 'box', 'pack'],
    defaultProductCategories: [
      'Mobile Phones',
      'Phone Accessories',
      'Computer Accessories',
      'Electronics',
      'Electrical Devices',
    ],
    subcategories: [
      { id: 'bsub-mobile-phones', key: 'mobile_phones', name: 'Mobile phones' },
      { id: 'bsub-phone-accessories', key: 'phone_accessories', name: 'Phone accessories' },
      { id: 'bsub-computer-accessories', key: 'computer_accessories', name: 'Computer accessories' },
      { id: 'bsub-electronics', key: 'electronics', name: 'Electronics' },
      { id: 'bsub-electrical-devices', key: 'electrical_devices', name: 'Electrical devices' },
    ],
  },
  {
    id: 'bcat-wholesale-bulk',
    key: 'wholesale_bulk',
    name: 'Wholesale & Bulk Store',
    description: 'Wholesale and mixed retail-wholesale shops with unit conversions, bulk pricing, and customer pricing.',
    businessModel: 'product',
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: true,
      enableWholesalePricing: true,
      enableCustomerPricing: true,
      enableUnitConversions: true,
    },
    relevantFeatures: [
      'enableWholesalePricing',
      'enableUnitConversions',
      'enableCustomerPricing',
      'enableBarcode',
    ],
    defaultUnits: ['carton', 'dozen', 'pcs', 'kg', 'bag', 'box', 'pack', 'liter'],
    defaultProductCategories: [
      'Food Wholesale',
      'Beverage Wholesale',
      'Household Goods',
      'General Merchandise',
      'Bulk Packs',
    ],
    subcategories: [
      { id: 'bsub-food-wholesale', key: 'food_wholesale', name: 'Food wholesale' },
      { id: 'bsub-beverage-wholesale', key: 'beverage_wholesale', name: 'Beverage wholesale' },
      { id: 'bsub-household-wholesale', key: 'household_wholesale', name: 'Household goods wholesale' },
      { id: 'bsub-general-wholesale', key: 'general_wholesale', name: 'General merchandise wholesale' },
      { id: 'bsub-mixed-wholesale', key: 'mixed_wholesale_retail', name: 'Mixed wholesale and retail shops' },
    ],
  },
  {
    id: 'bcat-hardware-building',
    key: 'hardware_building',
    name: 'Hardware & Building Materials',
    description: 'Construction materials, steel, paint, plumbing, electrical supplies, and tools.',
    businessModel: 'product',
    isActive: true,
    defaultConfig: {
      ...DEFAULT_FEATURE_CONFIG,
      enableBarcode: false,
      enableWholesalePricing: true,
      enableUnitConversions: true,
      enableWeightLength: true,
    },
    relevantFeatures: ['enableWholesalePricing', 'enableUnitConversions', 'enableWeightLength'],
    defaultUnits: ['pcs', 'bag', 'meter', 'kg', 'box', 'pack', 'liter'],
    defaultProductCategories: [
      'Cement & Construction',
      'Steel & Iron',
      'Paint & Finishes',
      'Electrical Materials',
      'Plumbing & Tools',
    ],
    subcategories: [
      { id: 'bsub-cement-construction', key: 'cement_construction', name: 'Cement and construction materials' },
      { id: 'bsub-steel-iron', key: 'steel_iron', name: 'Steel and iron products' },
      { id: 'bsub-paint', key: 'paint', name: 'Paint' },
      { id: 'bsub-electrical-materials', key: 'electrical_materials', name: 'Electrical materials' },
      { id: 'bsub-plumbing-materials', key: 'plumbing_materials', name: 'Plumbing materials' },
      { id: 'bsub-building-tools', key: 'building_tools', name: 'Building tools' },
    ],
  },
];

const LEGACY_MAP: Record<string, { categoryKey: string; subcategoryKey: string }> = {
  grocery: { categoryKey: 'general_grocery', subcategoryKey: 'grocery_store' },
  general_merchandise: { categoryKey: 'general_grocery', subcategoryKey: 'general_merchandise' },
  cosmetics: { categoryKey: 'general_grocery', subcategoryKey: 'household_products' },
  stationery: { categoryKey: 'general_grocery', subcategoryKey: 'general_merchandise' },
  clothing: { categoryKey: 'clothing_fashion', subcategoryKey: 'mens_clothing' },
  electronics: { categoryKey: 'electronics_mobile', subcategoryKey: 'electronics' },
  building_materials: { categoryKey: 'hardware_building', subcategoryKey: 'cement_construction' },
};

export function resolveCategoryDef(businessType?: string): BusinessCategoryDef {
  if (!businessType) return BUSINESS_CATEGORIES_V1[0];
  const direct = BUSINESS_CATEGORIES_V1.find((c) => c.key === businessType);
  if (direct) return direct;
  const mappedKey = LEGACY_MAP[businessType]?.categoryKey ?? 'general_grocery';
  return BUSINESS_CATEGORIES_V1.find((c) => c.key === mappedKey) ?? BUSINESS_CATEGORIES_V1[0];
}

export function resolveLegacySubcategoryKey(businessType?: string): string {
  if (!businessType) return BUSINESS_CATEGORIES_V1[0].subcategories[0].key;
  const direct = BUSINESS_CATEGORIES_V1.find((c) => c.key === businessType);
  if (direct) return direct.subcategories[0].key;
  return LEGACY_MAP[businessType]?.subcategoryKey ?? BUSINESS_CATEGORIES_V1[0].subcategories[0].key;
}

export function resolveFeatureConfig(
  businessType?: string,
  overrides?: Partial<BusinessFeatureConfig> | null
): BusinessFeatureConfig {
  const def = resolveCategoryDef(businessType);
  return {
    ...def.defaultConfig,
    ...(overrides ?? {}),
  };
}

export const FEATURE_FLAG_KEYS: Array<keyof BusinessFeatureConfig> = [
  'enableBarcode',
  'enableExpiry',
  'enableVariants',
  'enableMultipleImages',
  'enableSerialImei',
  'enableWarranty',
  'enableWholesalePricing',
  'enableCustomerPricing',
  'enableUnitConversions',
  'enableWeightLength',
];
