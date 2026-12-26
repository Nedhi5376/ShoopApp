import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChipSelectorProps<T extends string> {
  options: Array<ChipOption<T>>;
  selected: T;
  onSelect: (value: T) => void;
  onLongPress?: (value: T) => void;
  onDeleteOption?: (value: T) => void;
  wrap?: boolean;
}

export function ChipSelector<T extends string>({
  options,
  selected,
  onSelect,
  onLongPress,
  onDeleteOption,
  wrap = false,
}: ChipSelectorProps<T>) {
  const { colors: Colors } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const chips = options.map((opt) => {
    const active = opt.value === selected;
    return (
      <View key={opt.value} style={[styles.chip, active && styles.chipActive]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          onPress={() => onSelect(opt.value)}
          onLongPress={onLongPress ? () => onLongPress(opt.value) : undefined}
          style={styles.chipMain}>
          <Text style={[styles.label, active && styles.labelActive]}>{opt.label}</Text>
        </Pressable>
        {onDeleteOption ? (
          <Pressable
            onPress={() => onDeleteOption(opt.value)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${opt.label}`}
            style={styles.deleteBtn}>
            <Text style={[styles.deleteText, active && styles.deleteTextActive]}>×</Text>
          </Pressable>
        ) : null}
      </View>
    );
  });

  if (wrap) {
    return <View style={styles.wrapRow}>{chips}</View>;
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

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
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
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  chipMain: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  deleteBtn: {
    paddingRight: Spacing.sm,
    paddingVertical: Spacing.xs,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteText: {
    fontSize: 16,
    lineHeight: 16,
    fontWeight: '700',
    color: Colors.textMuted,
  },
  deleteTextActive: {
    color: Colors.textOnPrimary,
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
