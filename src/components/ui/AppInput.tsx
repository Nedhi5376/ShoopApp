import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type ReturnKeyTypeOptions,
  type ViewStyle,
} from 'react-native';

import { Colors, Radius, Spacing, Typography } from '@/constants/theme';

interface AppInputProps {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  secureTextEntry?: boolean;
  allowPasswordToggle?: boolean;
  editable?: boolean;
  returnKeyType?: ReturnKeyTypeOptions;
  onSubmitEditing?: () => void;
  containerStyle?: ViewStyle;
  testID?: string;
}

export function AppInput({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  helperText,
  required = false,
  multiline = false,
  keyboardType = 'default',
  secureTextEntry = false,
  allowPasswordToggle = false,
  editable = true,
  returnKeyType,
  onSubmitEditing,
  containerStyle,
  testID,
}: AppInputProps) {
  const [revealed, setRevealed] = useState(false);
  const showToggle = secureTextEntry && allowPasswordToggle;
  const isSecure = secureTextEntry && !revealed;

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <View style={styles.labelRow}>
          <Text style={styles.label}>{label}</Text>
          {required ? <Text style={styles.requiredMark}>*</Text> : null}
        </View>
      ) : null}
      <View style={styles.inputWrapper}>
        <TextInput
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={Colors.textMuted}
          keyboardType={keyboardType}
          secureTextEntry={isSecure}
          multiline={multiline}
          editable={editable}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          accessibilityLabel={label ? `${label}${required ? ' (required)' : ''}` : placeholder}
          accessibilityState={{ disabled: !editable }}
          style={[
            styles.input,
            showToggle && styles.inputWithToggle,
            multiline && styles.multiline,
            Boolean(error) && styles.inputError,
            !editable && styles.inputDisabled,
          ]}
        />
        {showToggle ? (
          <Pressable
            onPress={() => setRevealed((v) => !v)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            style={styles.toggleBtn}>
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={Colors.textMuted}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.xs,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  label: {
    ...Typography.captionMedium,
    color: Colors.text,
  },
  requiredMark: {
    color: Colors.error,
    fontWeight: '700',
  },
  input: {
    minHeight: 48,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: 15,
    color: Colors.text,
  },
  inputWrapper: {
    position: 'relative',
    justifyContent: 'center',
  },
  inputWithToggle: {
    paddingRight: 44,
  },
  toggleBtn: {
    position: 'absolute',
    right: Spacing.md,
    padding: 4,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: 'top',
    paddingTop: Spacing.md,
  },
  inputError: {
    borderColor: Colors.error,
    backgroundColor: Colors.errorSoftAlt,
  },
  inputDisabled: {
    backgroundColor: Colors.surfaceMuted,
    color: Colors.textMuted,
  },
  errorText: {
    fontSize: 12,
    color: Colors.error,
    fontWeight: '600',
  },
  helperText: {
    fontSize: 12,
    color: Colors.textMuted,
  },
});
