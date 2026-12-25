import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors } from '@/constants/theme';

export function OptionChips(props: {
  options: Array<{ id: string; label: string }>;
  selected?: string;
  onSelect: (id: string) => void;
}) {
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

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 4 },
  chip: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  on: { borderWidth: 2, borderColor: '#2563EB' },
});
