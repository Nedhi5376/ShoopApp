import type { PaymentAccountRecord, AppSettingsRecord } from '../repositories/types';

export const DEFAULT_PAYMENT_ACCOUNTS: PaymentAccountRecord[] = [
  {
    id: 'acct-telebirr',
    providerKey: 'Telebirr',
    displayName: 'Telebirr',
    accountType: 'Mobile Money',
    accountNumber: '0924736862',
    accountName: 'Nadhii Jemal Abdulla',
    isActive: true,
    sortOrder: 1,
    updatedAt: new Date(0).toISOString(),
  },
  {
    id: 'acct-cbe',
    providerKey: 'CBE',
    displayName: 'Commercial Bank of Ethiopia (CBE)',
    accountType: 'Bank Transfer',
    accountNumber: '1000397908961',
    accountName: 'Nadhii Jemal Abdulla',
    isActive: true,
    sortOrder: 2,
    updatedAt: new Date(0).toISOString(),
  },
  {
    id: 'acct-ebirr',
    providerKey: 'E-Birr',
    displayName: 'E-Birr',
    accountType: 'Mobile Money',
    accountNumber: '0924736862',
    accountName: 'Nadhii Jemal Abdulla',
    isActive: true,
    sortOrder: 3,
    updatedAt: new Date(0).toISOString(),
  },
  {
    id: 'acct-coopebirr',
    providerKey: 'Coopebirr',
    displayName: 'Coopebirr',
    accountType: 'Mobile Money',
    accountNumber: '0924736862',
    accountName: 'Nadhii Jemal Abdulla',
    isActive: true,
    sortOrder: 4,
    updatedAt: new Date(0).toISOString(),
  },
];

export const DEFAULT_APP_SETTINGS: AppSettingsRecord = {
  subscriptionFee: 200,
  currency: 'ETB',
  trialDays: 30,
  supportPhone: '+251 91 500 2026',
  supportEmail: 'support@digitalshopbook.et',
  announcementText: '',
};
