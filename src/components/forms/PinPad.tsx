import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

interface PinPadProps {
  value: string;
  maxLength?: number;
  onChange: (next: string) => void;
  error?: string;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'] as const;

export function PinPad({ value, maxLength = 4, onChange, error }: PinPadProps) {
  const { colors: Colors } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const handleKey = (key: string) => {
    if (key === '') return;
    if (key === 'back') {
      onChange(value.slice(0, -1));
      return;
    }
    if (value.length < maxLength) {
      onChange(`${value}${key}`);
    }
  };

  return (
    <View style={styles.container}>
      <View
        style={styles.dotsRow}
        accessible
        accessibilityLabel={`${value.length} of ${maxLength} digits entered`}>
        {Array.from({ length: maxLength }).map((_, idx) => {
          const filled = idx < value.length;
          return (
            <View
              key={idx}
              style={[
                styles.dot,
                filled && styles.dotFilled,
                Boolean(error) && styles.dotError,
              ]}
            />
          );
        })}
      </View>

      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.errorText}>
          {error}
        </Text>
      ) : null}

      <View style={styles.grid}>
        {KEYS.map((key, idx) => {
          if (key === '') {
            return <View key={`empty-${idx}`} style={styles.keySpacer} />;
          }
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={key === 'back' ? 'Delete' : key}
              onPress={() => handleKey(key)}
              style={({ pressed }) => [styles.keyBtn, pressed && styles.keyPressed]}>
              {key === 'back' ? (
                <Ionicons name="backspace-outline" size={24} color={Colors.text} />
              ) : (
                <Text style={styles.keyLabel}>{key}</Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: Spacing.lg,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: Spacing.lg,
    marginVertical: Spacing.sm,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: Radius.full,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surface,
  },
  dotFilled: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  dotError: {
    borderColor: Colors.error,
  },
  errorText: {
    color: Colors.error,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  grid: {
    width: '100%',
    maxWidth: 288,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: Spacing.md,
  },
  keySpacer: {
    width: '30%',
    minHeight: 56,
    maxHeight: 68,
  },
  keyBtn: {
    width: '30%',
    minHeight: 56,
    maxHeight: 68,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primary,
  },
  keyLabel: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.text,
  },
});
