import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: string;
  testID?: string;
}

interface SegmentedTabsProps<T extends string> {
  options: Array<SegmentedTabOption<T>>;
  selected: T;
  onSelect: (value: T) => void;
  style?: ViewStyle;
}

export function SegmentedTabs<T extends string>({
  options,
  selected,
  onSelect,
  style,
}: SegmentedTabsProps<T>) {
  const { colors: Colors } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  return (
    <View style={[styles.wrap, style]}>
      {options.map((opt) => {
        const active = opt.value === selected;
        return (
          <Pressable
            key={opt.value}
            testID={opt.testID}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(opt.value)}
            style={({ pressed }) => [
              styles.btn,
              active && styles.btnActive,
              pressed && !active && styles.btnPressed,
            ]}>
            <Text
              style={[styles.text, active && styles.textActive]}
              numberOfLines={1}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    padding: 4,
    borderRadius: Radius.md,
    gap: 4,
  },
  btn: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnActive: {
    backgroundColor: Colors.primary,
  },
  btnPressed: {
    backgroundColor: Colors.border,
  },
  text: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  textActive: {
    color: Colors.textOnPrimary,
  },
});
