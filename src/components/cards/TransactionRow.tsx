import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppCard } from '@/components/ui/AppCard';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';

interface TransactionRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  iconBg?: string;
  iconColor?: string;
  title: string;
  subtitle: string;
  amount: string;
  badgeLabel?: string;
  badgeTone?: BadgeTone;
  onPress?: () => void;
}

export function TransactionRow({
  icon,
  iconBg,
  iconColor,
  title,
  subtitle,
  amount,
  badgeLabel,
  badgeTone = 'neutral',
  onPress,
}: TransactionRowProps) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const resolvedIconBg = iconBg ?? Colors.primarySoft;
  const resolvedIconColor = iconColor ?? Colors.primaryDark;
  return (
    <AppCard onPress={onPress} style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.iconWrap, { backgroundColor: resolvedIconBg }]}>
          <Ionicons name={icon} size={18} color={resolvedIconColor} />
        </View>
        <View style={styles.mid}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.amount}>{amount}</Text>
          {badgeLabel ? <Badge label={badgeLabel} tone={badgeTone} /> : null}
        </View>
      </View>
    </AppCard>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  card: {
    padding: Spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mid: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...Typography.bodyMedium,
    fontSize: 14,
  },
  subtitle: {
    ...Typography.caption,
    fontSize: 12,
    color: Colors.textMuted,
  },
  right: {
    alignItems: 'flex-end',
    gap: 4,
    maxWidth: '48%',
    flexShrink: 1,
  },
  amount: {
    ...Typography.numeric,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
});
