import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { AppCard } from '@/components/ui/AppCard';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';

interface SummaryCardProps {
  title: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone?: 'primary' | 'success' | 'warning' | 'error' | 'info';
  onPress?: () => void;
  style?: ViewStyle;
}

const TONE_MAP = {
  primary: { bg: Colors.primarySoft, fg: Colors.primaryDark },
  success: { bg: Colors.successSoft, fg: Colors.success },
  warning: { bg: Colors.warningSoft, fg: Colors.warning },
  error: { bg: Colors.errorSoft, fg: Colors.error },
  info: { bg: Colors.infoSoft, fg: Colors.info },
};

export function SummaryCard({
  title,
  value,
  icon,
  tone = 'primary',
  onPress,
  style,
}: SummaryCardProps) {
  const palette = TONE_MAP[tone];

  return (
    <AppCard onPress={onPress} style={[styles.card, style]}>
      <View style={styles.topRow}>
        <View style={[styles.iconBox, { backgroundColor: palette.bg }]}>
          <Ionicons name={icon} size={18} color={palette.fg} />
        </View>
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

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: '46%',
    gap: Spacing.xs,
    padding: Spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.caption,
    fontSize: 12,
  },
  value: {
    ...Typography.h3,
    fontSize: 17,
    fontWeight: '700',
  },
});
