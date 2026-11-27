import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG } from '@/constants/config';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatCurrency } from '@/utils/format';

export default function SettingsScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  const language = usePrototypeStore((s) => s.language);
  const shop = usePrototypeStore((s) => s.shop);
  const license = usePrototypeStore((s) => s.license);
  const pendingSyncCount = usePrototypeStore((s) => s.pendingSyncCount);
  const activateLicense = usePrototypeStore((s) => s.activateLicense);
  const setPinAndUnlock = usePrototypeStore((s) => s.setPinAndUnlock);
  const lockApp = usePrototypeStore((s) => s.lockApp);

  const [pinModal, setPinModal] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [pinError, setPinError] = useState<string | undefined>();

  const [licenseModal, setLicenseModal] = useState(false);
  const [activationInput, setActivationInput] = useState(license.activationCode ?? '');

  const currentLangLabel =
    APP_CONFIG.languages.find((l) => l.code === language)?.label ?? language;

  const handleSavePin = () => {
    if (!/^\d{4}$/.test(newPin)) {
      setPinError(t('validation.pinFourDigits'));
      return;
    }
    setPinAndUnlock(newPin);
    setNewPin('');
    setPinError(undefined);
    setPinModal(false);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('settings.title')} showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <AppCard style={styles.sectionCard}>
          <SettingRow
            icon="language-outline"
            title={t('settings.language')}
            value={currentLangLabel}
            onPress={() =>
              router.push({ pathname: '/(auth)/language', params: { fromSettings: '1' } })
            }
          />
          <View style={styles.divider} />
          <SettingRow
            icon="storefront-outline"
            title={t('settings.shopProfile')}
            value={shop.name}
            onPress={() =>
              router.push({ pathname: '/(auth)/shop-setup', params: { fromSettings: '1' } })
            }
          />
          <View style={styles.divider} />
          <SettingRow
            icon="cash-outline"
            title={t('settings.currency')}
            value={shop.currency}
          />
          <View style={styles.divider} />
          <SettingRow
            icon="lock-closed-outline"
            title={t('settings.changePin')}
            onPress={() => setPinModal(true)}
          />
          <View style={styles.divider} />
          <SettingRow
            icon="cloud-upload-outline"
            title={t('backup.title')}
            onPress={() => router.push('/backup')}
          />
          <View style={styles.divider} />
          <SettingRow
            icon="sync-outline"
            title={t('settings.syncSettings')}
            value={t('app.syncPending', { count: pendingSyncCount })}
            onPress={() => router.push('/sync' as never)}
          />
        </AppCard>

        <AppCard style={styles.licenseCard}>
          <View style={styles.licenseTop}>
            <Text style={styles.cardHeading}>{t('settings.licenseInfo')}</Text>
            <Badge
              label={
                license.status === 'active'
                  ? t('settings.licenseActive')
                  : license.status === 'trial'
                    ? t('settings.licenseTrial')
                    : t('settings.licenseFreeBasic')
              }
              tone={
                license.status === 'active'
                  ? 'success'
                  : license.status === 'trial'
                    ? 'warning'
                    : 'neutral'
              }
            />
          </View>
          <Text style={styles.metaText}>
            {t('settings.licenseFee')}: {formatCurrency(license.feeAmount, license.currency)}
          </Text>
          {license.linkedAccountPhone ? (
            <Text style={styles.metaText}>
              {t('settings.linkedAccount')}: {license.linkedAccountPhone}
            </Text>
          ) : null}
          {license.activationCode ? (
            <Text style={styles.metaText}>Code: {license.activationCode}</Text>
          ) : null}
          <AppButton
            title={t('settings.upgradeToPremium')}
            variant="secondary"
            compact
            onPress={() => router.push('/upgrade' as never)}
          />
          <AppButton
            title={t('settings.activateLicense')}
            variant="outline"
            compact
            onPress={() => setLicenseModal(true)}
          />
        </AppCard>

        <AppCard style={styles.licenseCard}>
          <Text style={styles.cardHeading}>{t('settings.about')}</Text>
          <Text style={styles.metaText}>
            {APP_CONFIG.appName} v{APP_CONFIG.version}
          </Text>
          <Text style={styles.metaText}>
            {t('settings.privacy')}: Offline-first local ledger; financial data stays under shop owner control.
          </Text>
          <Text style={styles.metaText}>
            {t('settings.support')}: {APP_CONFIG.license.supportPhone} • {APP_CONFIG.license.supportEmail}
          </Text>
        </AppCard>

        <AppButton
          title={t('settings.lockApp')}
          variant="outline"
          onPress={() => {
            lockApp();
            router.replace('/(auth)/login');
          }}
        />
      </ScrollView>

      <ModalSheet
        visible={pinModal}
        title={t('settings.changePin')}
        onClose={() => setPinModal(false)}>
        <AppInput
          label={t('auth.createPinTitle')}
          value={newPin}
          onChangeText={setNewPin}
          keyboardType="numeric"
          secureTextEntry
          error={pinError}
        />
        <AppButton title={t('common.save')} onPress={handleSavePin} />
      </ModalSheet>

      <ModalSheet
        visible={licenseModal}
        title={t('settings.activateLicense')}
        onClose={() => setLicenseModal(false)}>
        <AppInput
          label={t('settings.licenseInfo')}
          value={activationInput}
          onChangeText={setActivationInput}
          placeholder="DSB-HARAR-2026-001"
        />
        <AppButton
          title={t('common.confirm')}
          onPress={() => {
            if (activationInput.trim()) activateLicense(activationInput);
            setLicenseModal(false);
          }}
        />
      </ModalSheet>
    </View>
  );
}

function SettingRow({
  icon,
  title,
  value,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  value?: string;
  onPress?: () => void;
}) {
  return (
    <AppCard padded={false} onPress={onPress} style={styles.rowCard}>
      <View style={styles.rowInner}>
        <Ionicons name={icon} size={20} color={Colors.primaryDark} />
        <Text style={styles.rowTitle}>{title}</Text>
        {value ? <Text style={styles.rowValue}>{value}</Text> : null}
        {onPress ? <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} /> : null}
      </View>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  sectionCard: { padding: 0, overflow: 'hidden' },
  rowCard: { borderWidth: 0, borderRadius: 0, elevation: 0, shadowOpacity: 0 },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md + 2,
  },
  rowTitle: { ...Typography.bodyMedium, flex: 1 },
  rowValue: { ...Typography.caption },
  divider: { height: 1, backgroundColor: Colors.border },
  licenseCard: { gap: Spacing.sm },
  licenseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardHeading: { ...Typography.h3 },
  metaText: { ...Typography.caption },
});
