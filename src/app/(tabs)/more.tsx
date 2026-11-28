import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppCard } from '@/components/ui/AppCard';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function MoreTabScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const lockApp = usePrototypeStore((s) => s.lockApp);

  const modules: Array<{
    title: string;
    icon: keyof typeof Ionicons.glyphMap;
    route: string;
    color: string;
    bg: string;
  }> = [
    {
      title: t('purchases.title'),
      icon: 'bag-handle-outline',
      route: '/purchases',
      color: Colors.info,
      bg: Colors.infoSoft,
    },
    {
      title: t('suppliers.title'),
      icon: 'business-outline',
      route: '/suppliers',
      color: Colors.primaryDark,
      bg: Colors.primarySoft,
    },
    {
      title: t('debts.title'),
      icon: 'swap-horizontal-outline',
      route: '/debts',
      color: Colors.warning,
      bg: Colors.warningSoft,
    },
    {
      title: t('expenses.title'),
      icon: 'wallet-outline',
      route: '/expenses',
      color: Colors.error,
      bg: Colors.errorSoft,
    },
    {
      title: t('inventory.title'),
      icon: 'layers-outline',
      route: '/inventory',
      color: Colors.primaryDark,
      bg: Colors.primarySoft,
    },
    {
      title: t('reports.title'),
      icon: 'bar-chart-outline',
      route: '/reports',
      color: Colors.success,
      bg: Colors.successSoft,
    },
    {
      title: t('backup.title'),
      icon: 'cloud-upload-outline',
      route: '/backup',
      color: Colors.info,
      bg: Colors.infoSoft,
    },
    {
      title: t('more.upgradeTitle'),
      icon: 'sparkles-outline',
      route: '/upgrade',
      color: Colors.primary,
      bg: Colors.primarySoft,
    },
    {
      title: t('settings.title'),
      icon: 'settings-outline',
      route: '/settings',
      color: Colors.textSecondary,
      bg: Colors.surfaceMuted,
    },
  ];

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('more.title')} subtitle={t('more.subtitle')} showBack />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.grid}>
          {modules.map((mod) => (
            <AppCard
              key={mod.route}
              onPress={() => router.push(mod.route as never)}
              style={styles.card}>
              <View style={[styles.iconCircle, { backgroundColor: mod.bg }]}>
                <Ionicons name={mod.icon} size={24} color={mod.color} />
              </View>
              <Text style={styles.cardTitle}>{mod.title}</Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
            </AppCard>
          ))}
          <AppCard
            onPress={() => {
              lockApp();
              router.replace('/(auth)/login');
            }}
            style={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: Colors.errorSoft }]}>
              <Ionicons name="log-out-outline" size={24} color={Colors.error} />
            </View>
            <Text style={[styles.cardTitle, { color: Colors.error }]}>{t('more.logoutTitle')}</Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
          </AppCard>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.lg,
  },
  grid: {
    gap: Spacing.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    ...Typography.h3,
    fontSize: 16,
    flex: 1,
  },
});
