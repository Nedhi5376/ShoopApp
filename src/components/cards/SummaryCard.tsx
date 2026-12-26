import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { AppCard } from '@/components/ui/AppCard';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';

interface SummaryCardProps {
  title: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone?: 'primary' | 'success' | 'warning' | 'error' | 'info';
  onPress?: () => void;
  style?: ViewStyle;
}

export function SummaryCard({
  title,
  value,
  icon,
  tone = 'primary',
  onPress,
  style,
}: SummaryCardProps) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const toneMap = {
    primary: { bg: Colors.primarySoft, fg: Colors.primaryDark },
    success: { bg: Colors.successSoft, fg: Colors.success },
    warning: { bg: Colors.warningSoft, fg: Colors.warning },
    error: { bg: Colors.errorSoft, fg: Colors.error },
    info: { bg: Colors.infoSoft, fg: Colors.info },
  };
  const palette = toneMap[tone];

  return (
    <AppCard onPress={onPress} style={[styles.card, style]}>
      <View style={styles.topRow}>
        <View style={[styles.iconBox, { backgroundColor: palette.bg }]}>
          <Ionicons name={icon} size={17} color={palette.fg} />
        </View>
        {onPress ? (
          <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} />
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </AppCard>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  card: {
    flex: 1,
    minWidth: '46%',
    gap: Spacing.xs + 2,
    padding: Spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.small,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  value: {
    ...Typography.h3,
    ...Typography.numeric,
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
  },
});
