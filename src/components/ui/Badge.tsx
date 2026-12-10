import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';

export type BadgeTone = 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'primary';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  style?: ViewStyle;
}

export function Badge({ label, tone = 'neutral', style }: BadgeProps) {
  const palette = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }, style]}>
      <Text style={[styles.text, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const TONES: Record<BadgeTone, { bg: string; fg: string }> = {
  primary: { bg: Colors.primarySoft, fg: Colors.primaryDark },
  success: { bg: Colors.successSoft, fg: Colors.success },
  warning: { bg: Colors.warningSoft, fg: Colors.warning },
  error: { bg: Colors.errorSoft, fg: Colors.error },
  info: { bg: Colors.infoSoft, fg: Colors.info },
  neutral: { bg: Colors.surfaceMuted, fg: Colors.textSecondary },
};

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    flexShrink: 1,
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
  },
});
