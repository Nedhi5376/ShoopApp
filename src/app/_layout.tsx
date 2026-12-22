import '@/i18n';

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DrawerProvider } from '@/components/navigation/AppDrawer';
import { Colors } from '@/constants/theme';
import i18n from '@/i18n';
import {
  setRemoteLicenseConfigListener,
  syncRemoteAppConfigInBackground,
} from '@/services/manualPaymentService';
import { usePrototypeStore } from '@/store/usePrototypeStore';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync();
    setRemoteLicenseConfigListener((cfg) => {
      usePrototypeStore.getState().updateRemoteLicenseConfig(cfg);
    });
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncRemoteAppConfigInBackground();
      }
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') {
        void syncRemoteAppConfigInBackground();
      }
    }, 60_000);
    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, []);

  return (
    <SafeAreaProvider>
      <I18nextProvider i18n={i18n}>
        <DrawerProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: Colors.background },
            }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="products/form" />
            <Stack.Screen name="products/[id]" />
            <Stack.Screen name="purchases/index" />
            <Stack.Screen name="customers/index" />
            <Stack.Screen name="customers/[id]" />
            <Stack.Screen name="suppliers/index" />
            <Stack.Screen name="suppliers/[id]" />
            <Stack.Screen name="debts/index" />
            <Stack.Screen name="expenses/index" />
            <Stack.Screen name="inventory/index" />
            <Stack.Screen name="reports/index" />
            <Stack.Screen name="backup/index" />
            <Stack.Screen name="settings/index" />
            <Stack.Screen name="upgrade/index" />
            <Stack.Screen name="pay/index" />
            <Stack.Screen name="sync/index" />
          </Stack>
        </DrawerProvider>
      </I18nextProvider>
    </SafeAreaProvider>
  );
}
