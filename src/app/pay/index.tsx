import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { CloudConnectModal } from '@/components/pay/CloudConnectModal';
import { PaymentEvidenceForm } from '@/components/pay/PaymentEvidenceForm';
import { PaymentStatusCards } from '@/components/pay/PaymentStatusCards';
import { ProviderSection } from '@/components/pay/ProviderSection';
import { Badge } from '@/components/ui/Badge';
import { LicenseStatusBanner } from '@/components/ui/LicenseStatusBanner';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { cloudAuthService, type CloudSession } from '@/services/cloudAuthService';
import { getEffectiveNowMs, getRemainingTrialDays } from '@/services/licensePolicy';
import {
  DEFAULT_PAYMENT_ACCOUNTS,
  fetchMyPaymentStatus,
  fetchPaymentAccounts,
  submitManualPayment,
  type ManualPaymentMethod,
  type PaymentAccountInfo,
  type PaymentSubmission,
  type VerificationMethod,
} from '@/services/manualPaymentService';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function PayTabScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();
  const shop = usePrototypeStore((s) => s.shop);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const syncRemoteLicenseStatus = usePrototypeStore((s) => s.syncRemoteLicenseStatus);
  const linkAccountPhone = usePrototypeStore((s) => s.linkAccountPhone);

  const [accounts, setAccounts] = useState<PaymentAccountInfo[]>(DEFAULT_PAYMENT_ACCOUNTS);
  const [selectedMethod, setSelectedMethod] = useState<ManualPaymentMethod>('Telebirr');
  const subscriptionFee = usePrototypeStore((s) => s.remoteLicenseConfig.subscriptionFee);
  const currency = usePrototypeStore((s) => s.remoteLicenseConfig.currency);

  const [session, setSession] = useState<CloudSession | null>(null);
  const [latestSubmission, setLatestSubmission] = useState<PaymentSubmission | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Copy toast state
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Step 2 form state
  const [verificationMethod, setVerificationMethod] =
    useState<VerificationMethod>('transaction_info');
  const [fullName, setFullName] = useState(shop.ownerName || '');
  const [transactionNumber, setTransactionNumber] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [screenshotNote, setScreenshotNote] = useState('');
  const [receiptAsset, setReceiptAsset] = useState<{
    uri: string;
    mimeType?: string;
    fileName?: string;
    base64?: string;
  } | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Inline Cloud Account Connect modal when user hasn't linked cloud auth yet
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [authPhone, setAuthPhone] = useState(license.linkedAccountPhone ?? shop.phone ?? '');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const loadRemoteState = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const [acctData, existingSession] = await Promise.all([
        fetchPaymentAccounts(),
        cloudAuthService.getSession(),
      ]);
      setAccounts(acctData.accounts);

      if (existingSession) {
        setSession(existingSession);
        if (existingSession.fullName && !fullName.trim()) {
          setFullName(existingSession.fullName);
        }
        const statusRes = await fetchMyPaymentStatus(existingSession, undefined, shop.id);
        if (statusRes.ok) {
          setLatestSubmission(statusRes.data.latestSubmission);
          syncRemoteLicenseStatus(
            statusRes.data.subscriptionStatus,
            statusRes.data.subscriptionFee,
            statusRes.data.currency,
            statusRes.data.trialEndsAt,
            statusRes.data.serverTime ? Date.parse(statusRes.data.serverTime) : undefined
          );
        }
      }
    } finally {
      setLoadingStatus(false);
    }
  }, [fullName, shop.id, syncRemoteLicenseStatus]);

  useEffect(() => {
    void loadRemoteState();
  }, []);

  const refreshStatusSilently = useCallback(async () => {
    const [acctData, activeSession] = await Promise.all([
      fetchPaymentAccounts(),
      session ? Promise.resolve(session) : cloudAuthService.getSession(),
    ]);
    setAccounts(acctData.accounts);

    if (!activeSession) return;
    const statusRes = await fetchMyPaymentStatus(activeSession, undefined, shop.id);
    if (statusRes.ok) {
      setLatestSubmission(statusRes.data.latestSubmission);
      syncRemoteLicenseStatus(
        statusRes.data.subscriptionStatus,
        statusRes.data.subscriptionFee,
        statusRes.data.currency,
        statusRes.data.trialEndsAt,
        statusRes.data.serverTime ? Date.parse(statusRes.data.serverTime) : undefined
      );
    }
  }, [session, shop.id, syncRemoteLicenseStatus]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshStatusSilently();
      }
    });
    return () => {
      sub.remove();
    };
  }, [refreshStatusSilently]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'test' && (!session || latestSubmission?.status !== 'pending')) {
      return;
    }
    const intervalMs = latestSubmission?.status === 'pending' ? 3000 : 15000;
    const intervalId = setInterval(() => {
      void refreshStatusSilently();
    }, intervalMs);
    return () => {
      clearInterval(intervalId);
    };
  }, [session, latestSubmission?.status, refreshStatusSilently]);

  useEffect(() => {
    if (!fullName.trim() && shop.ownerName) {
      setFullName(shop.ownerName);
    }
  }, [shop.ownerName, fullName]);

  const activeAccount = useMemo(() => {
    return (
      accounts.find((a) => a.providerKey === selectedMethod) ??
      DEFAULT_PAYMENT_ACCOUNTS.find((a) => a.providerKey === selectedMethod)!
    );
  }, [accounts, selectedMethod]);

  const amountDisplay = `${subscriptionFee} ${currency}`;

  const handleCopy = async (fieldKey: string, value: string) => {
    try {
      if (typeof Clipboard.setStringAsync === 'function') {
        await Clipboard.setStringAsync(value);
      } else if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(value);
      }
    } catch {
      // Clipboard fallback silently ignored in unsupported test environments
    }
    setCopiedField(fieldKey);
    setTimeout(() => {
      setCopiedField((curr) => (curr === fieldKey ? null : curr));
    }, 2000);
  };

  const handlePickFromGallery = async () => {
    setFormError(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setFormError('Permission to access photos is required to attach a receipt.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.25,
        base64: true,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const mimeType = asset.mimeType ?? 'image/jpeg';
        setReceiptAsset({
          uri: asset.uri,
          mimeType,
          fileName: asset.fileName ?? `receipt-${Date.now()}.jpg`,
          base64: asset.base64 ? `data:${mimeType};base64,${asset.base64}` : undefined,
        });
      }
    } catch {
      setFormError('Unable to open photo gallery on this device.');
    }
  };

  const handleTakePhoto = async () => {
    setFormError(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setFormError('Camera permission is required to capture a paper receipt.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.25,
        base64: true,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const mimeType = asset.mimeType ?? 'image/jpeg';
        setReceiptAsset({
          uri: asset.uri,
          mimeType,
          fileName: asset.fileName ?? `receipt-camera-${Date.now()}.jpg`,
          base64: asset.base64 ? `data:${mimeType};base64,${asset.base64}` : undefined,
        });
      }
    } catch {
      setFormError('Camera capture is unavailable on this device.');
    }
  };

  const tryAutoConnect = async (): Promise<CloudSession | null> => {
    const autoPassword = `shop-${license.deviceId || 'default'}`;
    const rawPhone = (license.linkedAccountPhone ?? shop.phone ?? '').trim();
    const deviceFallbackId = `dev-${(license.deviceId || 'shopapp').replace(/\s+/g, '')}`;
    const candidates = [
      ...(rawPhone.length >= 7 ? [rawPhone] : []),
      deviceFallbackId,
    ];

    for (const phone of candidates) {
      const payload = {
        phone,
        password: autoPassword,
        shop: { ...shop, ownerName: fullName.trim() || shop.ownerName },
        deviceId: license.deviceId,
      };

      const regRes = await cloudAuthService.connectAccount({ mode: 'register', ...payload });
      if (regRes.ok) {
        linkAccountPhone(phone);
        setSession(regRes.data);
        return regRes.data;
      }

      const loginRes = await cloudAuthService.connectAccount({ mode: 'login', ...payload });
      if (loginRes.ok) {
        linkAccountPhone(phone);
        setSession(loginRes.data);
        return loginRes.data;
      }
    }

    return null;
  };

  const submitWithSession = async (activeSession: CloudSession, allowReauth = true) => {
    setSubmitting(true);
    setFormError(null);
    const resolvedName =
      fullName.trim() || shop.ownerName?.trim() || shop.name?.trim() || 'Shop Owner';
    const parsedAmount = Number(amountPaid);
    const resolvedAmount =
      Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : subscriptionFee;
    const payload = {
      fullName: resolvedName,
      paymentMethod: selectedMethod,
      verificationMethod,
      transactionNumber:
        verificationMethod === 'transaction_info'
          ? transactionNumber.trim()
          : screenshotNote.trim() || undefined,
      amountPaid: resolvedAmount,
      shopId: activeSession.cloudShopId,
      receiptImageUri: verificationMethod === 'screenshot' ? receiptAsset?.uri : undefined,
      receiptImageBase64: verificationMethod === 'screenshot' ? receiptAsset?.base64 : undefined,
      receiptMimeType: receiptAsset?.mimeType,
      receiptFileName: receiptAsset?.fileName,
    };
    const res = await submitManualPayment(activeSession, payload);

    if (!res.ok && res.error.code === 'UNAUTHORIZED' && allowReauth) {
      await cloudAuthService.clearSession();
      setSession(null);
      const freshSession = await tryAutoConnect();
      if (freshSession) {
        await submitWithSession(freshSession, false);
        return;
      }
      setSubmitting(false);
      setFormError('Unable to reach server. Please check your internet connection and try again.');
      return;
    }

    setSubmitting(false);

    if (!res.ok) {
      setFormError(res.error.message);
      return;
    }

    setLatestSubmission(res.data);
  };

  const handleSubmit = async () => {
    setFormError(null);

    if (verificationMethod === 'transaction_info') {
      if (!transactionNumber.trim()) {
        setFormError('Please enter the Transaction Number from your SMS or receipt.');
        return;
      }
    } else if (!receiptAsset?.uri) {
      setFormError('Please upload a receipt screenshot or take a photo of your receipt.');
      return;
    }

    let activeSession = session ?? (await cloudAuthService.getSession());
    if (!activeSession) {
      setSubmitting(true);
      activeSession = await tryAutoConnect();
      if (!activeSession) {
        setSubmitting(false);
      }
    }

    if (!activeSession) {
      setFormError('Unable to reach server. Please check your internet connection and try again.');
      return;
    }

    await submitWithSession(activeSession);
  };

  const handleCloudConnectAndSubmit = async () => {
    setAuthError(null);
    if (!authPhone.trim() || authPassword.length < 6) {
      setAuthError('Enter a valid phone number and password (min 6 characters).');
      return;
    }
    setAuthBusy(true);
    const res = await cloudAuthService.connectAccount({
      mode: authMode,
      phone: authPhone.trim(),
      password: authPassword,
      shop: { ...shop, ownerName: fullName.trim() || shop.ownerName },
      deviceId: license.deviceId,
    });
    setAuthBusy(false);

    if (!res.ok) {
      setAuthError(res.error.message);
      return;
    }

    linkAccountPhone(authPhone.trim());
    setSession(res.data);
    setAuthModalOpen(false);
    setAuthPassword('');

    await submitWithSession(res.data);
  };

  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const remainingTrialDays = getRemainingTrialDays(license, getEffectiveNowMs(lastSeenTimestamp));

  const planBadge =
    license.status === 'active'
      ? { label: 'Lifetime Offline', tone: 'success' as const }
      : remainingTrialDays <= 0 || license.status === 'free_basic'
        ? { label: 'Trial Ended', tone: 'neutral' as const }
        : { label: `${remainingTrialDays}/${trialDays} Days Left`, tone: 'warning' as const };

  const isPending = latestSubmission?.status === 'pending';
  const isRejected = latestSubmission?.status === 'rejected';
  const isApproved = license.status === 'active' && latestSubmission?.status !== 'pending';

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t('pay.title')}
        subtitle={t('pay.subtitle')}
        showBack
        rightSlot={<Badge label={planBadge.label} tone={planBadge.tone} />}
      />

      {copiedField ? (
        <View style={styles.toastBar} testID="copy-toast">
          <Ionicons name="checkmark-circle" size={16} color={Colors.textOnPrimary} />
          <Text style={styles.toastText}>{t('pay.copied')}</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={loadingStatus}
            onRefresh={() => void loadRemoteState()}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }>
        <LicenseStatusBanner
          isActive={license.status === 'active'}
          isExpired={license.status !== 'active' && (remainingTrialDays <= 0 || license.status === 'free_basic')}
          title={
            license.status === 'active'
              ? t('pay.planActiveTitle')
              : remainingTrialDays > 0 && license.status !== 'free_basic'
                ? t('pay.planTrialTitle', { remaining: remainingTrialDays, limit: trialDays })
                : t('pay.planTrialEndedTitle', { limit: trialDays })
          }
          description={
            license.status === 'active'
              ? t('pay.planActiveDesc')
              : t('pay.planUpgradeDesc', { price: amountDisplay })
          }
        />

        {/* STEP 1 */}
        <View style={styles.stepHeaderRow}>
          <View style={styles.step1Pill}>
            <Text style={styles.stepPillText}>{t('pay.step1')}</Text>
          </View>
          <Text style={styles.stepTitle}>{t('pay.step1Title')}</Text>
        </View>
        <Text style={styles.stepSubtitle}>{t('pay.step1Desc')}</Text>

        <ProviderSection
          selectedMethod={selectedMethod}
          onSelectMethod={setSelectedMethod}
          activeAccount={activeAccount}
          amountDisplay={amountDisplay}
          subscriptionFee={subscriptionFee}
          copiedField={copiedField}
          onCopy={(key, val) => void handleCopy(key, val)}
        />

        {/* STEP 2 */}
        <View style={styles.stepHeaderRow}>
          <View style={styles.step2Pill}>
            <Text style={styles.stepPillText}>{t('pay.step2')}</Text>
          </View>
          <Text style={styles.stepTitle}>{t('pay.step2Title')}</Text>
        </View>
        <Text style={styles.stepSubtitle}>{t('pay.step2Desc')}</Text>

        <PaymentStatusCards
          isPending={isPending}
          isRejected={isRejected}
          isApproved={isApproved}
          latestSubmission={latestSubmission}
          currency={currency}
          loadingStatus={loadingStatus}
          onRefreshStatus={() => void loadRemoteState()}
        />

        {!isPending ? (
          <PaymentEvidenceForm
            verificationMethod={verificationMethod}
            onChangeMethod={(m) => {
              setFormError(null);
              setVerificationMethod(m);
            }}
            fullName={fullName}
            onChangeFullName={setFullName}
            transactionNumber={transactionNumber}
            onChangeTransactionNumber={setTransactionNumber}
            amountPaid={amountPaid}
            onChangeAmountPaid={setAmountPaid}
            subscriptionFee={subscriptionFee}
            screenshotNote={screenshotNote}
            onChangeScreenshotNote={setScreenshotNote}
            receiptAsset={receiptAsset}
            onPickFromGallery={() => void handlePickFromGallery()}
            onTakePhoto={() => void handleTakePhoto()}
            onRemoveReceipt={() => setReceiptAsset(null)}
            formError={formError}
            submitting={submitting}
            onSubmit={() => void handleSubmit()}
          />
        ) : null}
      </ScrollView>
      </KeyboardAvoidingView>

      <CloudConnectModal
        visible={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        authMode={authMode}
        onChangeAuthMode={setAuthMode}
        authPhone={authPhone}
        onChangeAuthPhone={setAuthPhone}
        authPassword={authPassword}
        onChangeAuthPassword={setAuthPassword}
        authError={authError}
        authBusy={authBusy}
        onSubmit={() => void handleCloudConnectAndSubmit()}
      />
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  toastBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.text,
    paddingVertical: 8,
    paddingHorizontal: Spacing.md,
  },
  toastText: {
    color: Colors.textOnPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl,
  },
  stepHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  step1Pill: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  step2Pill: {
    backgroundColor: Colors.primaryDark,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  stepPillText: {
    color: Colors.textOnPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  stepTitle: {
    ...Typography.h3,
  },
  stepSubtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
});
