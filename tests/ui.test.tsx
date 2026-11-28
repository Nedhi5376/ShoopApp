import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LanguageSelectionScreen from '@/app/(auth)/language';
import OnboardingScreen from '@/app/(auth)/onboarding';
import TabsLayout from '@/app/(tabs)/_layout';
import DashboardScreen from '@/app/(tabs)/index';
import ProductsTabScreen from '@/app/(tabs)/products';
import SalesScreen from '@/app/(tabs)/sales';
import UpgradeScreen from '@/app/upgrade/index';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StateViews';
import i18n, { changeAppLanguage } from '@/i18n';

jest.mock('expo-router', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Tabs = ({ screenOptions, children }: any) => (
    <View
      testID="tabs-navigator"
      accessibilityState={{ busy: Boolean(screenOptions?.tabBarHideOnKeyboard) }}
      style={screenOptions?.tabBarStyle}>
      {children}
    </View>
  );
  Tabs.Screen = () => null;

  return {
    Tabs,
    useRouter: () => ({
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
    }),
    useLocalSearchParams: () => ({}),
  };
});

jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name }: { name: string }) => <Text>{name}</Text>,
  };
});

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderWithI18n(ui: React.ReactElement) {
  return render(
    <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
      <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>
    </SafeAreaProvider>
  );
}

jest.setTimeout(15000);

describe('Phase 1 UI/UX prototype screens & states', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
  });

  it('renders OnboardingScreen with benefits and Get Started button', async () => {
    await renderWithI18n(<OnboardingScreen />);
    expect(screen.getByText('Welcome to Digital Shop Book')).toBeTruthy();
    expect(screen.getByText('Works 100% Offline')).toBeTruthy();
    expect(screen.getByTestId('onboarding-start')).toBeTruthy();
  });

  it('switches UI language live on LanguageSelectionScreen', async () => {
    await renderWithI18n(<LanguageSelectionScreen />);
    expect(screen.getByText('Choose Your Language')).toBeTruthy();
    await fireEvent.press(screen.getByText('Afaan Oromoo'));
    expect(screen.getByText('Afaan Keessan Filadhaa')).toBeTruthy();
    await fireEvent.press(screen.getByText('Afaan Amaaraa'));
    expect(screen.getByText('ቋንቋዎን ይምረጡ')).toBeTruthy();
  });

  it('renders Dashboard with realistic shop data and 6 KPI cards', async () => {
    await renderWithI18n(<DashboardScreen />);
    expect(screen.getByText('Baraka General Store')).toBeTruthy();
    expect(screen.getByText("Today's Sales")).toBeTruthy();
    expect(screen.getByText('Customer Debts')).toBeTruthy();
    expect(screen.getByText('Low Stock Alerts')).toBeTruthy();
  });

  it('toggles Loading, Empty, and Error states on Products screen', async () => {
    await renderWithI18n(<ProductsTabScreen />);
    expect(screen.getByText('arrow-back')).toBeTruthy();
    expect(screen.getByText('White Sugar (1kg)')).toBeTruthy();

    await fireEvent.press(screen.getByText('Loading'));
    expect(screen.getByText('Loading your shop ledger...')).toBeTruthy();

    await fireEvent.press(screen.getByText('Empty'));
    expect(screen.getByText('No products found')).toBeTruthy();

    await fireEvent.press(screen.getByText('Error'));
    expect(screen.getByText('Something went wrong')).toBeTruthy();
  });

  it('adds product to cart and validates credit sale customer requirement on Sales screen', async () => {
    await renderWithI18n(<SalesScreen />);
    await fireEvent.press(screen.getAllByText('White Sugar (1kg)')[0]);
    await fireEvent.press(screen.getByText('Credit (Debt)'));
    await fireEvent.press(screen.getByText('Complete Sale'));
    expect(
      screen.getByText('Please select a customer when recording a credit or partial payment sale.')
    ).toBeTruthy();
  });

  it('renders standalone state views properly', async () => {
    await renderWithI18n(
      <>
        <LoadingState message="Loading..." />
        <EmptyState title="Empty box" />
        <ErrorState title="Failed" />
      </>
    );
    expect(screen.getByText('Loading...')).toBeTruthy();
    expect(screen.getByText('Empty box')).toBeTruthy();
    expect(screen.getByText('Failed')).toBeTruthy();
  });

  it('renders UpgradeScreen with Free Basic vs Premium comparison and activates demo code', async () => {
    await renderWithI18n(<UpgradeScreen />);
    expect(screen.getByText('Plan & Upgrade')).toBeTruthy();
    expect(screen.getByText('Free Basic (Forever)')).toBeTruthy();
    expect(screen.getByText('Premium Shop Book')).toBeTruthy();

    await fireEvent.press(screen.getByText('Try Demo Activation'));
    expect(
      screen.getByText('Premium unlocked! Thank you for supporting Digital Shop Book.')
    ).toBeTruthy();
  });

  it('adds bottom safe area inset to tabBarStyle and hides tab bar on keyboard', async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 24, left: 0, right: 0, bottom: 48 },
        }}>
        <I18nextProvider i18n={i18n}>
          <TabsLayout />
        </I18nextProvider>
      </SafeAreaProvider>
    );

    const tabs = screen.getByTestId('tabs-navigator');
    expect(tabs.props.accessibilityState).toMatchObject({ busy: true });
    expect(tabs.props.style).toMatchObject({
      height: 102,
      paddingBottom: 48,
      paddingTop: 6,
    });

    await render(
      <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
        <I18nextProvider i18n={i18n}>
          <TabsLayout />
        </I18nextProvider>
      </SafeAreaProvider>
    );

    const fallbackTabs = screen.getByTestId('tabs-navigator');
    expect(fallbackTabs.props.style).toMatchObject({
      height: 62,
      paddingBottom: 8,
      paddingTop: 6,
    });
  });
});
