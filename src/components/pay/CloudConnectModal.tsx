import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';

interface CloudConnectModalProps {
  visible: boolean;
  onClose: () => void;
  authMode: 'login' | 'register';
  onChangeAuthMode: (mode: 'login' | 'register') => void;
  authPhone: string;
  onChangeAuthPhone: (val: string) => void;
  authPassword: string;
  onChangeAuthPassword: (val: string) => void;
  authError: string | null;
  authBusy: boolean;
  onSubmit: () => void;
}

export function CloudConnectModal({
  visible,
  onClose,
  authMode,
  onChangeAuthMode,
  authPhone,
  onChangeAuthPhone,
  authPassword,
  onChangeAuthPassword,
  authError,
  authBusy,
  onSubmit,
}: CloudConnectModalProps) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();

  return (
    <ModalSheet visible={visible} title={t('pay.connectModalTitle')} onClose={onClose}>
      <Text style={styles.modalDesc}>{t('pay.connectModalDesc')}</Text>

      <View style={styles.authModeRow}>
        <Pressable
          onPress={() => onChangeAuthMode('register')}
          style={[
            styles.authModeChip,
            authMode === 'register' && styles.authModeChipActive,
          ]}>
          <Text
            style={[
              styles.authModeText,
              authMode === 'register' && styles.authModeTextActive,
            ]}>
            {t('pay.createAccount')}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => onChangeAuthMode('login')}
          style={[styles.authModeChip, authMode === 'login' && styles.authModeChipActive]}>
          <Text
            style={[
              styles.authModeText,
              authMode === 'login' && styles.authModeTextActive,
            ]}>
            {t('pay.signIn')}
          </Text>
        </Pressable>
      </View>

      <AppInput
        label={t('pay.phoneLabel')}
        required
        value={authPhone}
        onChangeText={onChangeAuthPhone}
        placeholder={t('pay.phonePlaceholder')}
        keyboardType="phone-pad"
      />
      <AppInput
        label={t('pay.passwordLabel')}
        required
        value={authPassword}
        onChangeText={onChangeAuthPassword}
        placeholder={t('pay.passwordPlaceholder')}
        secureTextEntry
      />
      {authError ? <Text style={styles.formError}>{authError}</Text> : null}

      <AppButton
        title={
          authMode === 'register'
            ? t('pay.createAccountAndSubmit')
            : t('pay.signInAndSubmit')
        }
        loading={authBusy}
        onPress={onSubmit}
      />
    </ModalSheet>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  modalDesc: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  authModeRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  authModeChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    backgroundColor: Colors.surface,
  },
  authModeChipActive: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primary,
  },
  authModeText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  authModeTextActive: {
    color: Colors.primaryDark,
    fontWeight: '700',
  },
  formError: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.error,
  },
});
