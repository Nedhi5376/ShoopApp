import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppCard } from '@/components/ui/AppCard';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

interface ModuleItem {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string;
  color: string;
  bg: string;
}

export default function MoreTabScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { t } = useTranslation();
  const lockApp = usePrototypeStore((s) => s.lockApp);

  const operationsGroup: ModuleItem[] = [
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
  ];

  const insightsGroup: ModuleItem[] = [
    {
      title: t('reports.title'),
      icon: 'bar-chart-outline',
      route: '/reports',
      color: Colors.success,
      bg: Colors.successSoft,
    },
  ];

  const accountGroup: ModuleItem[] = [
    {
      title: t('backup.title'),
      icon: 'cloud-upload-outline',
      route: '/backup',
      color: Colors.info,
      bg: Colors.infoSoft,
    },
    {
      title: t('sync.title'),
      icon: 'sync-outline',
      route: '/sync',
      color: Colors.primaryDark,
      bg: Colors.primarySoft,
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

  const renderGroup = (items: ModuleItem[]) => (
    <AppCard padded={false} style={styles.groupCard}>
      {items.map((mod, idx) => (
        <React.Fragment key={mod.route}>
          {idx > 0 ? <View style={styles.divider} /> : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(mod.route as never)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
            <View style={[styles.iconBox, { backgroundColor: mod.bg }]}>
              <Ionicons name={mod.icon} size={20} color={mod.color} />
            </View>
            <Text style={styles.rowTitle}>{mod.title}</Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
          </Pressable>
        </React.Fragment>
      ))}
    </AppCard>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('more.title')} subtitle={t('more.subtitle')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {renderGroup(operationsGroup)}
        {renderGroup(insightsGroup)}
        {renderGroup(accountGroup)}

        <AppCard padded={false} style={styles.groupCard}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              lockApp();
              router.replace('/(auth)/login');
            }}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
            <View style={[styles.iconBox, { backgroundColor: Colors.errorSoft }]}>
              <Ionicons name="log-out-outline" size={20} color={Colors.error} />
            </View>
            <Text style={[styles.rowTitle, { color: Colors.error }]}>
              {t('more.logoutTitle')}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
          </Pressable>
        </AppCard>
      </ScrollView>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxl,
  },
  groupCard: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    minHeight: 56,
  },
  rowPressed: {
    backgroundColor: Colors.background,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginLeft: 62,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    ...Typography.bodyMedium,
    fontSize: 15,
    flex: 1,
  },
});
