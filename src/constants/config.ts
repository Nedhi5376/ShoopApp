import type { LanguageCode } from '@/types/domain';
import { BUSINESS_CATEGORIES_V1, resolveCategoryDef } from '@/constants/businessCategories';

export const APP_CONFIG = {
  appName: 'Digital Shop Book',
  version: '1.0.0',
  api: {
    baseUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1',
  },
  googleDrive: {
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? '',
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '',
    scopes: ['https://www.googleapis.com/auth/drive.appdata', 'openid', 'email', 'profile'],
    backupFileName: 'digital-shop-book-backup.json',
  },
  defaultCurrency: 'ETB',
  supportedCurrencies: ['ETB', 'USD'] as const,
  license: {
    defaultActivationFee: 200,
    currency: 'ETB',
    billingModel: 'one_time_activation' as const,
    trialDays: 30,
    freeUseLimit: 15,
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
  businessCategories: BUSINESS_CATEGORIES_V1.map((c) => c.key) as readonly string[],
  productUnits: ['pcs', 'kg', 'g', 'liter', 'pack', 'box', 'bag', 'meter', 'dozen', 'carton'] as const,
  unitsByBusinessType: {
    grocery: ['kg', 'g', 'liter', 'pcs', 'pack', 'box', 'bag', 'dozen'],
    clothing: ['pcs', 'pack', 'dozen'],
    electronics: ['pcs', 'box', 'pack'],
    building_materials: ['pcs', 'bag', 'meter', 'kg', 'box', 'pack'],
    cosmetics: ['pcs', 'pack', 'box', 'dozen', 'liter'],
    stationery: ['pcs', 'pack', 'box', 'dozen'],
    general_merchandise: ['pcs', 'kg', 'g', 'liter', 'pack', 'box', 'bag', 'meter', 'dozen'],
  } as Record<string, readonly string[]>,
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

export function getUnitsForBusinessType(businessType: string): readonly string[] {
  const resolved = resolveCategoryDef(businessType);
  return resolved.defaultUnits ?? APP_CONFIG.productUnits;
}
