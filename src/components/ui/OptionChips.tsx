import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

export function OptionChips(props: {
  options: Array<{ id: string; label: string }>;
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const { colors: Colors } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  return (
    <View style={styles.row}>
      {props.options.map((o) => (
        <Pressable
          key={o.id}
          accessibilityRole="button"
          accessibilityState={{ selected: props.selected === o.id }}
          onPress={() => props.onSelect(o.id)}
          style={[styles.chip, props.selected === o.id && styles.on]}>
          <Text style={{ color: Colors.text }}>{props.selected === o.id ? '✓ ' : ''}{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginVertical: Spacing.xs },
  chip: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surface,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
  },
  on: {
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
});
