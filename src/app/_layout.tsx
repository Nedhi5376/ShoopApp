import '@/i18n';

import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { AppState, Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DrawerProvider } from '@/components/navigation/AppDrawer';
import { Spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import i18n from '@/i18n';
import {
  setRemoteLicenseConfigListener,
  syncRemoteAppConfigInBackground,
} from '@/services/manualPaymentService';
import { usePrototypeStore } from '@/store/usePrototypeStore';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const saveError = usePrototypeStore((s) => s.saveError);
  const { colors, isDark } = useAppTheme();
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    setRemoteLicenseConfigListener((cfg, serverTimeMs) => {
      usePrototypeStore.getState().updateRemoteLicenseConfig(cfg, serverTimeMs);
    });
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        usePrototypeStore.getState().recordClockTimestamp();
        void syncRemoteAppConfigInBackground();
      }
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') {
        usePrototypeStore.getState().recordClockTimestamp();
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
          <StatusBar style={isDark ? 'light' : 'dark'} />
          {saveError ? (
            <Pressable
              accessibilityRole="alert"
              onPress={() => usePrototypeStore.setState({ saveError: false })}
              style={{ backgroundColor: colors.error, padding: Spacing.md, paddingTop: 40 }}>
              <Text style={{ color: colors.textOnPrimary }}>{i18n.t('fix.saveFailed')}</Text>
            </Pressable>
          ) : null}
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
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
