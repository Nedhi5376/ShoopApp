import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { LicenseStatusBanner } from '@/components/ui/LicenseStatusBanner';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { cloudAuthService } from '@/services/cloudAuthService';
import { getEffectiveNowMs, getRemainingTrialDays } from '@/services/licensePolicy';
import {
  fetchPaymentAccounts,
  redeemActivationCodeRemote,
  syncRemotePaymentStatusInBackground,
} from '@/services/manualPaymentService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatCurrency } from '@/utils/format';

export default function UpgradeScreen() {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();

  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const shop = usePrototypeStore((s) => s.shop);
  const activateLicense = usePrototypeStore((s) => s.activateLicense);
  const linkAccountPhone = usePrototypeStore((s) => s.linkAccountPhone);

  const [phoneInput, setPhoneInput] = useState(
    license.linkedAccountPhone ?? shop.phone ?? ''
  );
  const [phoneSavedMsg, setPhoneSavedMsg] = useState<string | undefined>();

  const [codeInput, setCodeInput] = useState(license.activationCode ?? '');
  const [codeError, setCodeError] = useState<string | undefined>();
  const [activatedMsg, setActivatedMsg] = useState<string | undefined>();
  const [redeeming, setRedeeming] = useState(false);
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const syncRemoteLicenseStatus = usePrototypeStore((s) => s.syncRemoteLicenseStatus);

  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const liveFee = usePrototypeStore((s) => s.remoteLicenseConfig.subscriptionFee);
  const liveCurrency = usePrototypeStore((s) => s.remoteLicenseConfig.currency);
  const liveSupportPhone =
    usePrototypeStore((s) => s.remoteLicenseConfig.supportPhone) ??
    APP_CONFIG.license.supportPhone;
  const announcementText = (
    usePrototypeStore((s) => s.remoteLicenseConfig.announcementText) ?? ''
  ).trim();
  const remainingTrialDays = getRemainingTrialDays(license, getEffectiveNowMs(lastSeenTimestamp));
  const usedDisplay =
    license.status === 'active'
      ? 0
      : Math.min(trialDays, Math.max(0, trialDays - remainingTrialDays));
  const progressPct = trialDays > 0 ? Math.min(100, Math.round((usedDisplay / trialDays) * 100)) : 100;

  useEffect(() => {
    void fetchPaymentAccounts();
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchPaymentAccounts();
      await syncRemotePaymentStatusInBackground(
        (remote) => {
          syncRemoteLicenseStatus(
            remote.subscriptionStatus,
            remote.subscriptionFee,
            remote.currency,
            remote.trialEndsAt,
            remote.serverTime ? Date.parse(remote.serverTime) : undefined
          );
        },
        undefined,
        shop.id
      );
    } finally {
      setRefreshing(false);
    }
  }, [shop.id, syncRemoteLicenseStatus]);

  const priceLabel = formatCurrency(liveFee, liveCurrency);

  const isLimitReached = license.status !== 'active' && remainingTrialDays <= 0;

  const badgeTone =
    license.status === 'active'
      ? 'success'
      : isLimitReached || license.status === 'free_basic'
        ? 'neutral'
        : 'warning';

  const statusLabel =
    license.status === 'active'
      ? t('settings.licenseActive')
      : isLimitReached || license.status === 'free_basic'
        ? t('settings.licenseFreeBasic')
        : t('settings.licenseTrial', { limit: trialDays });

  const statusDesc =
    license.status === 'active'
      ? t('upgrade.premiumActiveDesc')
      : isLimitReached || license.status === 'free_basic'
        ? t('upgrade.freeBasicDesc', { limit: trialDays })
        : t('upgrade.trialDaysLeft', { remaining: remainingTrialDays, limit: trialDays });

  const freeFeatures = [
    t('upgrade.freeFeature1', { limit: trialDays }),
    t('upgrade.freeFeature2'),
    t('upgrade.freeFeature3'),
    t('upgrade.freeFeature4', { limit: trialDays }),
  ];

  const premiumFeatures = [
    t('upgrade.premiumFeature1', { price: priceLabel }),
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

  const handleActivate = async (code: string) => {
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length < 6) {
      setCodeError(t('upgrade.invalidCode'));
      setActivatedMsg(undefined);
      return;
    }

    const session = await cloudAuthService.getSession();
    if (!session) {
      setCodeError(t('upgrade.connectAccountBeforeRedeem'));
      setActivatedMsg(undefined);
      return;
    }

    setRedeeming(true);
    setCodeError(undefined);
    const res = await redeemActivationCodeRemote(session, {
      activationCode: cleaned,
      deviceId: license.deviceId,
      linkedAccountPhone: phoneInput,
    });
    setRedeeming(false);

    if (!res.ok) {
      setCodeError(res.error.message);
      setActivatedMsg(undefined);
      return;
    }

    activateLicense(cleaned, phoneInput);
    setCodeInput(cleaned);
    setActivatedMsg(t('upgrade.activatedToast'));
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t('upgrade.title')}
        subtitle={t('upgrade.subtitle', { limit: trialDays })}
        showBack
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }>
        {announcementText ? (
          <View style={styles.announcementBanner}>
            <Ionicons name="megaphone-outline" size={18} color={Colors.info} />
            <Text style={styles.announcementText}>{announcementText}</Text>
          </View>
        ) : null}
        <LicenseStatusBanner
          isActive={license.status === 'active'}
          isExpired={isLimitReached || license.status === 'free_basic'}
          title={t('upgrade.currentPlan')}
          description={statusDesc}
          badgeLabel={statusLabel}
          badgeTone={badgeTone}
          progressPct={license.status !== 'active' ? progressPct : undefined}
          progressLabel={
            license.status !== 'active'
              ? t('upgrade.usesUsed', { used: usedDisplay, limit: trialDays })
              : undefined
          }
          extra={
            <>
              {license.linkedAccountPhone ? (
                <Text style={styles.metaText}>
                  {t('upgrade.accountSaved', { phone: license.linkedAccountPhone })}
                </Text>
              ) : null}
              {license.activationCode ? (
                <Text style={styles.metaText}>
                  {t('settings.codeLabel', { code: license.activationCode })}
                </Text>
              ) : null}
            </>
          }>
          {license.status !== 'active' ? (
            <AppButton
              title={t('settings.payAndVerifyBtn')}
              onPress={() => router.push('/pay' as never)}
            />
          ) : null}
        </LicenseStatusBanner>

        <AppCard style={styles.tierCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>{t('upgrade.freeTierTitle', { limit: trialDays })}</Text>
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
            {t('settings.support')}: {liveSupportPhone}
          </Text>

          <Pressable
            onPress={() => setShowCodeBox((v) => !v)}
            style={styles.codeToggle}
            testID="btn-toggle-upgrade-code">
            <Text style={styles.codeToggleText}>{t('settings.haveActivationCode')}</Text>
            <Ionicons
              name={showCodeBox ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={Colors.textSecondary}
            />
          </Pressable>

          {showCodeBox ? (
            <View style={styles.btnStack}>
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
              <AppButton
                title={t('upgrade.activateBtn')}
                variant="secondary"
                loading={redeeming}
                onPress={() => void handleActivate(codeInput)}
              />
            </View>
          ) : null}
        </AppCard>
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function FeatureRow({ label, color }: { label: string; color: string }) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  return (
    <View style={styles.featureRow}>
      <Ionicons name="checkmark-circle" size={18} color={color} />
      <Text style={styles.featureText}>{label}</Text>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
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
  announcementBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderRadius: Radius.md,
    backgroundColor: Colors.infoSoft,
    borderWidth: 1,
    borderColor: Colors.info,
  },
  announcementText: { ...Typography.captionMedium, color: Colors.info, flex: 1 },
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
  usageWrap: { gap: 4 },
  usageBarTrack: {
    height: 8,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceMuted,
    overflow: 'hidden',
  },
  usageBarFill: {
    height: '100%',
    borderRadius: Radius.full,
  },
  codeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  codeToggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
    flex: 1,
  },
});
