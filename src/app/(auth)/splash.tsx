import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function SplashScreenView() {
  const router = useRouter();
  const { t } = useTranslation();
  const hasCompletedOnboarding = usePrototypeStore((s) => s.hasCompletedOnboarding);
  const isAuthenticated = usePrototypeStore((s) => s.isAuthenticated);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (isAuthenticated) {
        router.replace('/(tabs)');
      } else if (hasCompletedOnboarding) {
        router.replace('/(auth)/login');
      } else {
        router.replace('/(auth)/onboarding');
      }
    }, 850);

    return () => clearTimeout(timer);
  }, [hasCompletedOnboarding, isAuthenticated, router]);

  return (
    <View style={styles.container}>
      <View style={styles.logoCard}>
        <Ionicons name="book" size={48} color={Colors.textOnPrimary} />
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xxl,
    gap: Spacing.md,
  },
  logoCard: {
    width: 96,
    height: 96,
    borderRadius: Radius.xl,
    backgroundColor: Colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.textOnPrimary,
    textAlign: 'center',
  },
  tagline: {
    fontSize: 15,
    color: '#D1FAE5',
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
    color: '#ECFDF5',
    fontWeight: '600',
  },
});
