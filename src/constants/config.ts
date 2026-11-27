import type { LanguageCode } from '@/types/domain';

export const APP_CONFIG = {
  appName: 'Digital Shop Book',
  version: '1.0.0',
  api: {
    baseUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1',
  },
  defaultCurrency: 'ETB',
  supportedCurrencies: ['ETB', 'USD'] as const,
  license: {
    defaultActivationFee: 200,
    currency: 'ETB',
    billingModel: 'one_time_activation' as const,
    trialDays: 30,
    freeLimits: {
      maxProducts: 50,
      maxCustomers: 25,
    },
    supportPhone: '+251 91 500 2026',
    supportEmail: 'support@digitalshopbook.et',
  },
  languages: [
    { code: 'om' as LanguageCode, label: 'Afaan Oromoo', nativeLabel: 'Afaan Oromoo', region: 'Oromia / Harargee' },
    { code: 'am' as LanguageCode, label: 'Afaan Amaaraa', nativeLabel: 'አማርኛ', region: 'Ethiopia' },
    { code: 'en' as LanguageCode, label: 'English', nativeLabel: 'English', region: 'International' },
  ],
  businessCategories: [
    'grocery',
    'clothing',
    'electronics',
    'building_materials',
    'cosmetics',
    'stationery',
    'general_merchandise',
  ] as const,
  productUnits: ['pcs', 'kg', 'g', 'liter', 'pack', 'box', 'bag', 'meter', 'dozen'] as const,
  defaultExpenseCategories: [
    'rent',
    'transportation',
    'electricity',
    'water',
    'salary',
    'maintenance',
    'other',
  ] as const,
} as const;
