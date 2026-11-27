import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG } from '@/constants/config';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { LicenseStatus } from '@/types/domain';
import { formatCurrency } from '@/utils/format';

export default function UpgradeScreen() {
  const { t } = useTranslation();

  const license = usePrototypeStore((s) => s.license);
  const shop = usePrototypeStore((s) => s.shop);
  const activateLicense = usePrototypeStore((s) => s.activateLicense);
  const setLicensePreviewStatus = usePrototypeStore((s) => s.setLicensePreviewStatus);
  const linkAccountPhone = usePrototypeStore((s) => s.linkAccountPhone);

  const [phoneInput, setPhoneInput] = useState(
    license.linkedAccountPhone ?? shop.phone ?? ''
  );
  const [phoneSavedMsg, setPhoneSavedMsg] = useState<string | undefined>();

  const [codeInput, setCodeInput] = useState(license.activationCode ?? '');
  const [codeError, setCodeError] = useState<string | undefined>();
  const [activatedMsg, setActivatedMsg] = useState<string | undefined>();

  const trialDaysLeft = useMemo(() => {
    if (!license.trialEndsAt) return APP_CONFIG.license.trialDays;
    const diffMs = new Date(license.trialEndsAt).getTime() - Date.now();
    return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  }, [license.trialEndsAt]);

  const priceLabel = formatCurrency(license.feeAmount, license.currency);

  const badgeTone =
    license.status === 'active'
      ? 'success'
      : license.status === 'trial'
        ? 'warning'
        : 'neutral';

  const statusLabel =
    license.status === 'active'
      ? t('settings.licenseActive')
      : license.status === 'trial'
        ? t('settings.licenseTrial')
        : t('settings.licenseFreeBasic');

  const statusDesc =
    license.status === 'active'
      ? t('upgrade.premiumActiveDesc')
      : license.status === 'trial'
        ? t('upgrade.trialDaysLeft', { days: trialDaysLeft })
        : t('upgrade.freeBasicDesc');

  const freeFeatures = [
    t('upgrade.freeFeature1'),
    t('upgrade.freeFeature2', {
      products: APP_CONFIG.license.freeLimits.maxProducts,
      customers: APP_CONFIG.license.freeLimits.maxCustomers,
    }),
    t('upgrade.freeFeature3'),
    t('upgrade.freeFeature4'),
  ];

  const premiumFeatures = [
    t('upgrade.premiumFeature1'),
    t('upgrade.premiumFeature2'),
    t('upgrade.premiumFeature3'),
    t('upgrade.premiumFeature4'),
  ];

  const handleLinkPhone = () => {
    linkAccountPhone(phoneInput);
    if (phoneInput.trim()) {
      setPhoneSavedMsg(t('upgrade.accountSaved', { phone: phoneInput.trim() }));
    } else {
      setPhoneSavedMsg(undefined);
    }
  };

  const handleActivate = (code: string) => {
    const ok = activateLicense(code, phoneInput);
    if (!ok) {
      setCodeError(t('upgrade.invalidCode'));
      setActivatedMsg(undefined);
      return;
    }
    setCodeError(undefined);
    setCodeInput(code.trim().toUpperCase());
    setActivatedMsg(t('upgrade.activatedToast'));
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t('upgrade.title')}
        subtitle={t('upgrade.subtitle')}
        showBack
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AppCard style={styles.statusCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>{t('upgrade.currentPlan')}</Text>
            <Badge label={statusLabel} tone={badgeTone} />
          </View>
          <Text style={styles.bodyText}>{statusDesc}</Text>
          {license.linkedAccountPhone ? (
            <Text style={styles.metaText}>
              {t('upgrade.accountSaved', { phone: license.linkedAccountPhone })}
            </Text>
          ) : null}
          {license.activationCode ? (
            <Text style={styles.metaText}>Code: {license.activationCode}</Text>
          ) : null}
        </AppCard>

        <View style={styles.previewWrap}>
          <Text style={styles.sectionLabel}>{t('upgrade.previewState')}</Text>
          <ChipSelector<LicenseStatus>
            selected={license.status}
            onSelect={(next) => {
              setActivatedMsg(undefined);
              setLicensePreviewStatus(next);
            }}
            options={[
              { value: 'trial', label: t('upgrade.tierTrial') },
              { value: 'free_basic', label: t('upgrade.tierFree') },
              { value: 'active', label: t('upgrade.tierPremium') },
            ]}
          />
        </View>

        <AppCard style={styles.tierCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>{t('upgrade.freeTierTitle')}</Text>
            <Badge label={t('upgrade.freeTierPrice')} tone="neutral" />
          </View>
          {freeFeatures.map((feat) => (
            <FeatureRow key={feat} label={feat} color={Colors.textSecondary} />
          ))}
        </AppCard>

        <AppCard style={styles.premiumCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>{t('upgrade.premiumTierTitle')}</Text>
            <Badge
              label={t('upgrade.premiumTierPrice', { price: priceLabel })}
              tone="success"
            />
          </View>
          {premiumFeatures.map((feat) => (
            <FeatureRow key={feat} label={feat} color={Colors.primaryDark} />
          ))}
        </AppCard>

        <AppCard style={styles.sectionCard}>
          <Text style={styles.cardHeading}>{t('upgrade.accountTitle')}</Text>
          <Text style={styles.bodyText}>{t('upgrade.accountDesc')}</Text>
          <AppInput
            label={t('upgrade.accountPhoneLabel')}
            value={phoneInput}
            onChangeText={(val) => {
              setPhoneSavedMsg(undefined);
              setPhoneInput(val);
            }}
            placeholder={t('upgrade.accountPhonePlaceholder')}
            keyboardType="phone-pad"
          />
          {phoneSavedMsg ? <Text style={styles.successText}>{phoneSavedMsg}</Text> : null}
          <AppButton
            title={t('upgrade.accountSave')}
            variant="secondary"
            compact
            onPress={handleLinkPhone}
          />
        </AppCard>

        <AppCard style={styles.sectionCard}>
          <Text style={styles.cardHeading}>{t('upgrade.paymentTitle')}</Text>
          <Text style={styles.bodyText}>
            {t('upgrade.paymentDesc', { price: priceLabel })}
          </Text>
          <Text style={styles.metaText}>
            {t('settings.support')}: {APP_CONFIG.license.supportPhone}
          </Text>
          <AppInput
            label={t('settings.activateLicense')}
            value={codeInput}
            onChangeText={(val) => {
              setCodeError(undefined);
              setCodeInput(val);
            }}
            placeholder={t('upgrade.codePlaceholder')}
            error={codeError}
          />
          {activatedMsg ? <Text style={styles.successText}>{activatedMsg}</Text> : null}
          <View style={styles.btnStack}>
            <AppButton
              title={t('upgrade.activateBtn')}
              onPress={() => handleActivate(codeInput)}
            />
            {license.status !== 'active' ? (
              <AppButton
                title={t('upgrade.demoActivateBtn')}
                variant="outline"
                onPress={() => handleActivate('DSB-HARAR-2026-001')}
              />
            ) : null}
          </View>
        </AppCard>
      </ScrollView>
    </View>
  );
}

function FeatureRow({ label, color }: { label: string; color: string }) {
  return (
    <View style={styles.featureRow}>
      <Ionicons name="checkmark-circle" size={18} color={color} />
      <Text style={styles.featureText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  statusCard: { gap: Spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  cardHeading: { ...Typography.h3 },
  bodyText: { ...Typography.body, fontSize: 14, color: Colors.textSecondary },
  metaText: { ...Typography.caption, color: Colors.textMuted },
  previewWrap: { gap: Spacing.xs },
  sectionLabel: { ...Typography.captionMedium, color: Colors.textSecondary },
  tierCard: { gap: Spacing.sm },
  premiumCard: {
    gap: Spacing.sm,
    borderColor: Colors.primaryBorder,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.lg,
  },
  sectionCard: { gap: Spacing.sm },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  featureText: { ...Typography.body, fontSize: 14, flex: 1 },
  successText: { fontSize: 13, fontWeight: '600', color: Colors.success },
  btnStack: { gap: Spacing.sm },
});
