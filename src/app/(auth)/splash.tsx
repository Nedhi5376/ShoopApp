import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { bootstrapApp } from '@/services/appBootstrap';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function SplashScreenView() {
  const { colors: Colors } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const router = useRouter();
  const { t } = useTranslation();

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      const minDelay = new Promise((resolve) => setTimeout(resolve, 650));
      try {
        const [snapshot] = await Promise.all([bootstrapApp(), minDelay]);
        if (cancelled) return;
        if (snapshot.isAuthenticated) {
          router.replace('/(tabs)');
        } else if (
          snapshot.hasCompletedOnboarding &&
          (snapshot.hasPinConfigured || snapshot.hasCompletedShopSetup)
        ) {
          router.replace('/(auth)/login');
        } else if (snapshot.hasCompletedOnboarding) {
          router.replace('/(auth)/onboarding');
        } else {
          router.replace('/(auth)/language');
        }
      } catch {
        await minDelay;
        if (cancelled) return;
        const state = usePrototypeStore.getState();
        if (state.isAuthenticated) {
          router.replace('/(tabs)');
        } else if (state.hasCompletedOnboarding) {
          router.replace('/(auth)/login');
        } else {
          router.replace('/(auth)/language');
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.logoCard}>
        <Image
          source={require('../../../assets/images/icon.png')}
          style={styles.logoImage}
          resizeMode="cover"
        />
      </View>
      <Text style={styles.title}>{t('app.name')}</Text>
      <Text style={styles.tagline}>{t('app.tagline')}</Text>

      <View style={styles.loaderWrap}>
        <ActivityIndicator size="large" color={Colors.textOnPrimary} />
        <Text style={styles.loadingText}>{t('app.loading')}</Text>
      </View>
    </View>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xxl,
    gap: Spacing.md,
  },
  logoCard: {
    width: 112,
    height: 112,
    borderRadius: Radius.xl,
    overflow: 'hidden',
    backgroundColor: Colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  logoImage: {
    width: 112,
    height: 112,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.textOnPrimary,
    textAlign: 'center',
  },
  tagline: {
    fontSize: 15,
    color: Colors.onPrimaryMuted,
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 22,
  },
  loaderWrap: {
    marginTop: Spacing.xxxl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  loadingText: {
    fontSize: 13,
    color: Colors.primarySoft,
    fontWeight: '600',
  },
});
