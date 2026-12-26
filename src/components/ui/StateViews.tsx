import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';

export function LoadingState({ message }: { message?: string }) {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  return (
    <View style={styles.centerBox}>
      <ActivityIndicator size="large" color={Colors.primary} />
      <Text style={styles.subtitle}>{message ?? t('app.loading')}</Text>
    </View>
  );
}

export function EmptyState({
  icon = 'document-text-outline',
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  return (
    <View style={styles.centerBox}>
      <View style={styles.iconCircle}>
        <Ionicons name={icon} size={30} color={Colors.primary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.subtitle}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <AppButton title={actionLabel} onPress={onAction} compact style={styles.actionBtn} />
      ) : null}
    </View>
  );
}

export function ErrorState({
  title,
  description,
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  return (
    <View style={styles.centerBox}>
      <View style={[styles.iconCircle, styles.errorCircle]}>
        <Ionicons name="alert-circle-outline" size={32} color={Colors.error} />
      </View>
      <Text style={styles.title}>{title ?? t('common.errorTitle')}</Text>
      <Text style={styles.subtitle}>{description ?? t('common.errorSubtitle')}</Text>
      {onRetry ? (
        <AppButton title={t('common.retry')} onPress={onRetry} compact variant="outline" />
      ) : null}
    </View>
  );
}

export type ViewStateMode = 'normal' | 'loading' | 'empty' | 'error';

/**
 * Prototype-only state switcher bar allowing UI/UX reviewers to inspect
 * Normal, Loading, Empty, and Error states interactively.
 */
export function StatePreviewBar({
  mode,
  onChange,
}: {
  mode: ViewStateMode;
  onChange: (next: ViewStateMode) => void;
}) {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const options: Array<{ key: ViewStateMode; label: string }> = [
    { key: 'normal', label: t('common.simulateNormal') },
    { key: 'loading', label: t('common.simulateLoading') },
    { key: 'empty', label: t('common.simulateEmpty') },
    { key: 'error', label: t('common.simulateError') },
  ];

  return (
    <View style={styles.previewRow}>
      {options.map((opt) => {
        const active = opt.key === mode;
        return (
          <Pressable
            key={opt.key}
            onPress={() => onChange(opt.key)}
            style={[styles.previewChip, active && styles.previewChipActive]}>
            <Text style={[styles.previewLabel, active && styles.previewLabelActive]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xxl,
    gap: Spacing.sm,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  errorCircle: {
    backgroundColor: Colors.errorSoft,
  },
  title: {
    ...Typography.h3,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.caption,
    textAlign: 'center',
    maxWidth: 280,
  },
  actionBtn: {
    marginTop: Spacing.sm,
  },
  previewRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    flexWrap: 'wrap',
  },
  previewChip: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  previewChipActive: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primary,
  },
  previewLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  previewLabelActive: {
    color: Colors.primaryDark,
  },
});
