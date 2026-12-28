import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors, type ThemeMode } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { cloudAuthService } from '@/services/cloudAuthService';
import { getEffectiveNowMs, getRemainingTrialDays } from '@/services/licensePolicy';
import { fetchPaymentAccounts, redeemActivationCodeRemote } from '@/services/manualPaymentService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatCurrency } from '@/utils/format';

export default function SettingsScreen({ isTab = false }: { isTab?: boolean }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors, typography: Typography, themeMode, setThemeMode } = useAppTheme();
  const Colors = colors;
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);

  const language = usePrototypeStore((s) => s.language);
  const shop = usePrototypeStore((s) => s.shop);
  const shops = usePrototypeStore((s) => s.shops);
  const switchShop = usePrototypeStore((s) => s.switchShop);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const pendingSyncCount = usePrototypeStore((s) => s.pendingSyncCount);
  const activateLicense = usePrototypeStore((s) => s.activateLicense);
  const setPinAndUnlock = usePrototypeStore((s) => s.setPinAndUnlock);
  const lockApp = usePrototypeStore((s) => s.lockApp);

  const [pinModal, setPinModal] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [pinError, setPinError] = useState<string | undefined>();
  const [businessModal, setBusinessModal] = useState(false);
  const [themeModal, setThemeModal] = useState(false);

  const [licenseModal, setLicenseModal] = useState(false);
  const [activationInput, setActivationInput] = useState(license.activationCode ?? '');
  const [activationError, setActivationError] = useState<string | undefined>();
  const [redeeming, setRedeeming] = useState(false);
  const [showCodeInput, setShowCodeInput] = useState(false);
  const liveFee = usePrototypeStore((s) => s.remoteLicenseConfig.subscriptionFee);
  const liveCurrency = usePrototypeStore((s) => s.remoteLicenseConfig.currency);
  const liveSupportPhone =
    usePrototypeStore((s) => s.remoteLicenseConfig.supportPhone) ??
    APP_CONFIG.license.supportPhone;
  const liveSupportEmail =
    usePrototypeStore((s) => s.remoteLicenseConfig.supportEmail) ??
    APP_CONFIG.license.supportEmail;
  const announcementText = (
    usePrototypeStore((s) => s.remoteLicenseConfig.announcementText) ?? ''
  ).trim();

  useEffect(() => {
    void fetchPaymentAccounts();
  }, []);

  const currentLangLabel =
    APP_CONFIG.languages.find((l) => l.code === language)?.label ?? language;
  const currentThemeLabel =
    themeMode === 'dark'
      ? t('settings.themeDark')
      : themeMode === 'light'
        ? t('settings.themeLight')
        : t('settings.themeSystem');
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const remainingTrialDays = getRemainingTrialDays(license, getEffectiveNowMs(lastSeenTimestamp));
  const isLimitReached = license.status !== 'active' && remainingTrialDays <= 0;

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
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title={t('settings.title')} showBack={!isTab} showMenu={isTab} />
      <ScrollView contentContainerStyle={styles.content}>
        {announcementText ? (
          <View
            style={[
              styles.announcementBanner,
              { backgroundColor: colors.infoSoft, borderColor: colors.info },
            ]}>
            <Ionicons name="megaphone-outline" size={18} color={colors.info} />
            <Text style={[styles.announcementText, { color: colors.info }]}>
              {announcementText}
            </Text>
          </View>
        ) : null}
        <AppCard style={styles.sectionCard}>
          <SettingRow
            icon="language-outline"
            title={t('settings.language')}
            value={currentLangLabel}
            onPress={() =>
              router.push({ pathname: '/(auth)/language', params: { fromSettings: '1' } })
            }
          />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <SettingRow
            icon="contrast-outline"
            title={t('settings.theme')}
            value={currentThemeLabel}
            onPress={() => setThemeModal(true)}
          />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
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
            icon="business-outline"
            title={t('settings.switchAddBusiness')}
            value={
              shops.length === 1
                ? t('settings.businessCountOne', { count: shops.length })
                : t('settings.businessCountMany', { count: shops.length })
            }
            onPress={() => setBusinessModal(true)}
          />
          <View style={styles.divider} />
          <SettingRow
            icon="cash-outline"
            title={t('settings.currency')}
            value={shop.currency}
            onPress={() =>
              router.push({ pathname: '/(auth)/shop-setup', params: { fromSettings: '1' } })
            }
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
                  : isLimitReached || license.status === 'free_basic'
                    ? t('settings.licenseFreeBasic')
                    : t('settings.licenseTrial', { limit: trialDays })
              }
              tone={
                license.status === 'active'
                  ? 'success'
                  : isLimitReached || license.status === 'free_basic'
                    ? 'neutral'
                    : 'warning'
              }
            />
          </View>
          {license.status !== 'active' ? (
            <Text style={styles.metaText}>
              {t('settings.freeUsesRemaining', {
                remaining: remainingTrialDays,
                limit: trialDays,
              })}
            </Text>
          ) : null}
          <Text style={styles.metaText}>
            {t('settings.licenseFee')}: {formatCurrency(liveFee, liveCurrency)}
          </Text>
          {license.linkedAccountPhone ? (
            <Text style={styles.metaText}>
              {t('settings.linkedAccount')}: {license.linkedAccountPhone}
            </Text>
          ) : null}
          {license.activationCode ? (
            <Text style={styles.metaText}>
              {t('settings.codeLabel', { code: license.activationCode })}
            </Text>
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
          <Text style={[styles.cardHeading, { color: colors.text }]}>{t('settings.about')}</Text>
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>
            {APP_CONFIG.appName} v{APP_CONFIG.version}
          </Text>
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>
            {t('settings.privacy')}: {t('settings.privacyDesc')}
          </Text>
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>
            {t('settings.support')}: {liveSupportPhone} • {liveSupportEmail}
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
        visible={themeModal}
        onClose={() => setThemeModal(false)}
        title={t('settings.themeTitle')}>
        {(
          [
            { mode: 'system' as ThemeMode, label: t('settings.themeSystem'), icon: 'phone-portrait-outline' as const },
            { mode: 'light' as ThemeMode, label: t('settings.themeLight'), icon: 'sunny-outline' as const },
            { mode: 'dark' as ThemeMode, label: t('settings.themeDark'), icon: 'moon-outline' as const },
          ]
        ).map((opt) => {
          const active = themeMode === opt.mode;
          return (
            <Pressable
              key={opt.mode}
              testID={`theme-option-${opt.mode}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                setThemeMode(opt.mode);
                setThemeModal(false);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: Spacing.md,
                paddingHorizontal: Spacing.md,
                borderRadius: Radius.md,
                borderWidth: active ? 1.5 : 1,
                borderColor: active ? colors.primary : colors.border,
                backgroundColor: active ? colors.primarySoft : colors.surface,
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                <Ionicons
                  name={opt.icon}
                  size={20}
                  color={active ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={{
                    ...Typography.bodyMedium,
                    color: active ? colors.primaryDark : colors.text,
                  }}>
                  {opt.label}
                </Text>
              </View>
              {active ? (
                <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
              ) : null}
            </Pressable>
          );
        })}
      </ModalSheet>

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
        visible={businessModal}
        onClose={() => setBusinessModal(false)}
        title={t('settings.myBusinesses')}>
        {shops.map((b) => {
          const isCurrent = b.id === shop.id;
          return (
            <Pressable
              key={b.id}
              onPress={() => {
                switchShop(b.id);
                setBusinessModal(false);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: Spacing.sm,
                borderWidth: 1,
                borderColor: isCurrent ? Colors.primary : Colors.border,
                borderRadius: Radius.md,
                paddingHorizontal: Spacing.md,
                marginBottom: Spacing.xs,
                backgroundColor: isCurrent ? Colors.primarySoft : Colors.surface,
              }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{b.name}</Text>
                <Text style={styles.rowValue}>
                  {t(`businessCategories.${b.businessType}`, { defaultValue: b.businessType })}
                </Text>
              </View>
              {isCurrent ? <Ionicons name="checkmark-circle" size={20} color={Colors.primary} /> : null}
            </Pressable>
          );
        })}
        <AppButton
          title={t('settings.addNewBusiness')}
          variant="secondary"
          onPress={() => {
            setBusinessModal(false);
            router.push({ pathname: '/(auth)/shop-setup', params: { mode: 'new' } });
          }}
        />
      </ModalSheet>

      <ModalSheet
        visible={licenseModal}
        title={t('settings.activateLicense')}
        onClose={() => {
          setActivationError(undefined);
          setShowCodeInput(false);
          setLicenseModal(false);
        }}>
        <AppButton
          title={t('settings.payAndVerifyBtn')}
          onPress={() => {
            setLicenseModal(false);
            router.push('/pay' as never);
          }}
        />
        <Pressable
          onPress={() => setShowCodeInput((v) => !v)}
          style={styles.codeToggle}
          testID="btn-toggle-settings-code">
          <Text style={styles.codeToggleText}>{t('settings.haveActivationCode')}</Text>
          <Ionicons
            name={showCodeInput ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={Colors.textSecondary}
          />
        </Pressable>
        {showCodeInput ? (
          <>
            <AppInput
              label={t('settings.licenseInfo')}
              value={activationInput}
              onChangeText={(val) => {
                setActivationError(undefined);
                setActivationInput(val);
              }}
              placeholder="DSB-XXXX-XXXX"
              error={activationError}
            />
            <AppButton
              title={t('common.confirm')}
              variant="secondary"
              loading={redeeming}
              onPress={async () => {
                const cleaned = activationInput.trim().toUpperCase();
                if (cleaned.length < 6) {
                  setActivationError(t('upgrade.invalidCode'));
                  return;
                }
                const session = await cloudAuthService.getSession();
                if (!session) {
                  setActivationError(
                    'Connect your cloud account in Pay & Verify or Cloud Sync before redeeming a code.'
                  );
                  return;
                }
                setRedeeming(true);
                const res = await redeemActivationCodeRemote(session, {
                  activationCode: cleaned,
                  deviceId: license.deviceId,
                  linkedAccountPhone: license.linkedAccountPhone ?? shop.phone,
                });
                setRedeeming(false);
                if (!res.ok) {
                  setActivationError(res.error.message);
                  return;
                }
                activateLicense(cleaned, license.linkedAccountPhone ?? shop.phone);
                setActivationError(undefined);
                setLicenseModal(false);
              }}
            />
          </>
        ) : null}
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
  const { colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(colors, Typography), [colors, Typography]);
  return (
    <AppCard padded={false} onPress={onPress} style={styles.rowCard}>
      <View style={styles.rowInner}>
        <Ionicons name={icon} size={20} color={colors.primary} />
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
        {value ? (
          <Text style={[styles.rowValue, { color: colors.textSecondary }]} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.textMuted} /> : null}
      </View>
    </AppCard>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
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
  rowValue: { ...Typography.caption, flexShrink: 1, maxWidth: '45%', textAlign: 'right' },
  divider: { height: 1, backgroundColor: Colors.border },
  licenseCard: { gap: Spacing.sm },
  licenseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  cardHeading: { ...Typography.h3, flex: 1 },
  metaText: { ...Typography.caption },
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
