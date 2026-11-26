import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChipSelectorProps<T extends string> {
  options: Array<ChipOption<T>>;
  selected: T;
  onSelect: (value: T) => void;
  wrap?: boolean;
}

export function ChipSelector<T extends string>({
  options,
  selected,
  onSelect,
  wrap = false,
}: ChipSelectorProps<T>) {
  const chips = options.map((opt) => {
    const active = opt.value === selected;
    return (
      <Pressable
        key={opt.value}
        onPress={() => onSelect(opt.value)}
        style={[styles.chip, active && styles.chipActive]}>
        <Text style={[styles.label, active && styles.labelActive]}>{opt.label}</Text>
      </Pressable>
    );
  });

  if (wrap) {
    return <ScrollView contentContainerStyle={styles.wrapRow}>{chips}</ScrollView>;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scrollRow}>
      {chips}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingVertical: 2,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  labelActive: {
    color: Colors.textOnPrimary,
  },
});
