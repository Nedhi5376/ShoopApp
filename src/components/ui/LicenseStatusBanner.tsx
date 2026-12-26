import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppCard } from '@/components/ui/AppCard';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

export interface LicenseStatusBannerProps {
  isActive: boolean;
  isExpired: boolean;
  title: string;
  description: string;
  badgeLabel?: string;
  badgeTone?: BadgeTone;
  progressPct?: number;
  progressLabel?: string;
  extra?: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * Shared brand-consistent status banner for Trial / Expired / Lifetime Premium screens.
 */
export function LicenseStatusBanner({
  isActive,
  isExpired,
  title,
  description,
  badgeLabel,
  badgeTone,
  progressPct,
  progressLabel,
  extra,
  children,
}: LicenseStatusBannerProps) {
  const { colors } = useAppTheme();
  const iconName: keyof typeof Ionicons.glyphMap = isActive
    ? 'infinite-outline'
    : isExpired
      ? 'lock-closed-outline'
      : 'flash-outline';

  const iconColor = isActive
    ? colors.primaryDark
    : isExpired
      ? colors.error
      : colors.warning;

  const iconBg = isActive
    ? colors.onPrimaryMuted
    : isExpired
      ? colors.errorSoft
      : colors.warningSoft;

  const cardBg = isActive
    ? colors.primarySoft
    : isExpired
      ? colors.errorSoftAlt
      : colors.warningSoftAlt;

  const cardBorder = isActive
    ? colors.primaryBorder
    : isExpired
      ? colors.errorBorder
      : colors.warningBorder;

  const barColor = isExpired ? colors.error : colors.warning;

  return (
    <AppCard style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      <View style={styles.headerRow}>
        <View style={[styles.iconCircle, { backgroundColor: iconBg }]}>
          <Ionicons name={iconName} size={20} color={iconColor} />
        </View>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          {description ? (
            <Text style={[styles.description, { color: colors.textSecondary }]}>{description}</Text>
          ) : null}
        </View>
        {badgeLabel ? <Badge label={badgeLabel} tone={badgeTone ?? 'neutral'} /> : null}
      </View>

      {progressPct !== undefined ? (
        <View style={styles.progressWrap}>
          <View style={[styles.progressTrack, { backgroundColor: colors.surfaceMuted }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, Math.max(0, progressPct))}%`,
                  backgroundColor: barColor,
                },
              ]}
            />
          </View>
          {progressLabel ? (
            <Text style={[styles.progressLabel, { color: colors.textMuted }]}>{progressLabel}</Text>
          ) : null}
        </View>
      ) : null}

      {extra}
      {children}
    </AppCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    gap: 2,
    minWidth: 160,
  },
  title: {
    ...Typography.h3,
    fontSize: 15,
  },
  description: {
    ...Typography.caption,
  },
  progressWrap: {
    gap: 4,
    marginTop: 2,
  },
  progressTrack: {
    height: 8,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: Radius.full,
  },
  progressLabel: {
    ...Typography.caption,
    fontSize: 12,
  },
});
