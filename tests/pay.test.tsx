import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PayTabScreen from '@/app/pay';
import i18n, { changeAppLanguage } from '@/i18n';
import { cloudAuthService, resetCloudSessionMemoryForTests } from '@/services/cloudAuthService';
import { usePrototypeStore } from '@/store/usePrototypeStore';

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  }),
}));

jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name }: { name: string }) => <Text>{name}</Text>,
  };
});

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///mock-receipt.jpg', mimeType: 'image/jpeg', fileName: 'mock-receipt.jpg' }],
  })),
  launchCameraAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///mock-camera.jpg', mimeType: 'image/jpeg', fileName: 'mock-camera.jpg' }],
  })),
}));

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

jest.setTimeout(15000);

function renderPayScreen() {
  return render(
    <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
      <I18nextProvider i18n={i18n}>
        <PayTabScreen />
      </I18nextProvider>
    </SafeAreaProvider>
  );
}

describe('Mobile App Pay & Verification Tab', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    resetCloudSessionMemoryForTests();
    usePrototypeStore.setState((s) => ({
      ...s,
      shop: { ...s.shop, ownerName: 'Ahmed Hassan' },
      license: { ...s.license, status: 'trial', feeAmount: 200, currency: 'ETB' },
    }));
  });

  it('switches payment methods, shows official account details, copies values, and toggles Method A / B', async () => {
    globalThis.fetch = jest.fn(async (url: string) => {
      if (String(url).includes('/api/payment-accounts')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            subscriptionFee: 200,
            currency: 'ETB',
            accounts: [
              {
                id: '1',
                providerKey: 'Telebirr',
                displayName: 'Telebirr',
                accountType: 'Mobile Money',
                accountNumber: '0924736862',
                accountName: 'Nadhii Jemal Abdulla',
                isActive: true,
                sortOrder: 1,
              },
              {
                id: '2',
                providerKey: 'CBE',
                displayName: 'Commercial Bank of Ethiopia (CBE)',
                accountType: 'Bank Transfer',
                accountNumber: '1000397908961',
                accountName: 'Nadhii Jemal Abdulla',
                isActive: true,
                sortOrder: 2,
              },
              {
                id: '3',
                providerKey: 'E-Birr',
                displayName: 'E-Birr',
                accountType: 'Mobile Money',
                accountNumber: '0924736862',
                accountName: 'Nadhii Jemal Abdulla',
                isActive: true,
                sortOrder: 3,
              },
              {
                id: '4',
                providerKey: 'Coopebirr',
                displayName: 'Coopebirr',
                accountType: 'Mobile Money',
                accountNumber: '0924736862',
                accountName: 'Nadhii Jemal Abdulla',
                isActive: true,
                sortOrder: 4,
              },
            ],
          }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
    }) as typeof fetch;

    await renderPayScreen();

    // Default Telebirr details
    expect(screen.getByText('0924736862')).toBeTruthy();
    expect(screen.getByText('Nadhii Jemal Abdulla')).toBeTruthy();
    expect(screen.getByText('499 ETB')).toBeTruthy();

    // Switch to CBE Bank
    await fireEvent.press(screen.getByTestId('method-card-CBE'));
    expect(screen.getByText('Commercial Bank of Ethiopia (CBE)')).toBeTruthy();
    expect(screen.getByText('1000397908961')).toBeTruthy();
    expect(screen.getByText('Bank Transfer')).toBeTruthy();

    // Copy Account Number
    await fireEvent.press(screen.getByTestId('copy-account-number'));
    await waitFor(() => {
      expect(screen.getByTestId('copy-toast')).toBeTruthy();
    });

    // Method A is active by default
    expect(screen.getByTestId('input-transaction-number')).toBeTruthy();

    // Toggle to Method B (Receipt Screenshot)
    await fireEvent.press(screen.getByTestId('tab-method-b'));
    expect(screen.getByText('Browse from Device')).toBeTruthy();
    expect(screen.getByText('Take Photo')).toBeTruthy();
  });

  it('submits Method A evidence and renders Pending Verification card preventing duplicates', async () => {
    await cloudAuthService.saveSession({
      accessToken: 'tok-123',
      refreshToken: 'ref-123',
      userId: 'u-1',
      cloudShopId: 's-1',
      fullName: 'Ahmed Hassan',
      phone: '+251911000001',
    });

    globalThis.fetch = jest.fn(async (url: string) => {
      if (String(url).includes('/api/payment-accounts')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ subscriptionFee: 200, currency: 'ETB', accounts: [] }),
        } as unknown as Response;
      }
      if (String(url).includes('/api/payments/my-status')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            subscriptionStatus: 'trial',
            isActive: true,
            latestSubmission: null,
            submissions: [],
            subscriptionFee: 200,
            currency: 'ETB',
          }),
        } as unknown as Response;
      }
      if (String(url).includes('/api/payments/submit')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            submission: {
              id: 'sub-1',
              userId: 'u-1',
              fullName: 'Ahmed Hassan',
              paymentMethod: 'CBE',
              verificationMethod: 'transaction_info',
              transactionNumber: 'FT23458796',
              amountPaid: 200,
              status: 'pending',
              createdAt: '2026-11-30T10:00:00.000Z',
              updatedAt: '2026-11-30T10:00:00.000Z',
            },
          }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
    }) as typeof fetch;

    await renderPayScreen();

    await fireEvent.press(screen.getByTestId('method-card-CBE'));
    await fireEvent.changeText(screen.getByTestId('input-transaction-number'), 'FT23458796');
    await fireEvent.press(screen.getByTestId('btn-submit-verification'));

    await waitFor(() => {
      expect(screen.getByTestId('pending-verification-card')).toBeTruthy();
    });
    expect(screen.getByText('Pending Verification')).toBeTruthy();
    expect(screen.getByText('FT23458796')).toBeTruthy();
    expect(screen.queryByTestId('btn-submit-verification')).toBeNull();
  });
});
