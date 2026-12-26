import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  AppState,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG } from '@/constants/config';
import { Colors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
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
import { formatDateTime } from '@/utils/format';

interface ProviderTheme {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  tint: string;
  border: string;
  numberColor: string;
}

const PROVIDER_THEMES: Record<ManualPaymentMethod, ProviderTheme> = {
  Telebirr: {
    label: 'Telebirr',
    icon: 'phone-portrait-outline',
    accent: '#16A34A',
    tint: '#DCFCE7',
    border: '#4ADE80',
    numberColor: '#15803D',
  },
  CBE: {
    label: 'CBE Bank',
    icon: 'business-outline',
    accent: '#7C1D78',
    tint: '#FAF0FA',
    border: '#C064BD',
    numberColor: '#631460',
  },
  'E-Birr': {
    label: 'E-Birr',
    icon: 'wallet-outline',
    accent: '#009E49',
    tint: '#ECFDF3',
    border: '#34D37B',
    numberColor: '#007A38',
  },
  Coopebirr: {
    label: 'Coopebirr',
    icon: 'card-outline',
    accent: '#008FD5',
    tint: '#E6F6FD',
    border: '#00AEEF',
    numberColor: '#006B9F',
  },
};

const PROVIDER_ORDER: ManualPaymentMethod[] = ['Telebirr', 'CBE', 'E-Birr', 'Coopebirr'];

export default function PayTabScreen() {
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

  const activeTheme = PROVIDER_THEMES[selectedMethod];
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
          <Ionicons name="checkmark-circle" size={16} color="#FFFFFF" />
          <Text style={styles.toastText}>{t('pay.copied')}</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <AppCard style={styles.planSummaryCard}>
          <View style={styles.planSummaryRow}>
            <Ionicons
              name={license.status === 'active' ? 'infinite-outline' : 'flash-outline'}
              size={20}
              color={license.status === 'active' ? Colors.primaryDark : '#B45309'}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.planSummaryTitle}>
                {license.status === 'active'
                  ? 'Lifetime Offline Premium Active'
                  : remainingTrialDays > 0 && license.status !== 'free_basic'
                    ? `Free Trial: ${remainingTrialDays} of ${trialDays} days left`
                    : `${trialDays}-Day Free Trial Ended`}
              </Text>
              <Text style={styles.planSummaryDesc}>
                {license.status === 'active'
                  ? 'No monthly fees — enjoy unlimited offline records forever.'
                  : `Pay ${subscriptionFee} ${currency} once to unlock Unlimited Lifetime Offline use.`}
              </Text>
            </View>
          </View>
        </AppCard>

        {/* STEP 1 */}
        <View style={styles.stepHeaderRow}>
          <View style={styles.step1Pill}>
            <Text style={styles.stepPillText}>{t('pay.step1')}</Text>
          </View>
          <Text style={styles.stepTitle}>{t('pay.step1Title')}</Text>
        </View>
        <Text style={styles.stepSubtitle}>{t('pay.step1Desc')}</Text>

        {/* 2-Column Payment Method Selector Grid */}
        <View style={styles.methodGrid}>
          {PROVIDER_ORDER.map((key) => {
            const theme = PROVIDER_THEMES[key];
            const selected = selectedMethod === key;
            return (
              <Pressable
                key={key}
                testID={`method-card-${key}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setSelectedMethod(key)}
                style={[
                  styles.methodCard,
                  selected
                    ? {
                        borderColor: theme.border,
                        backgroundColor: theme.tint,
                        borderWidth: 2,
                      }
                    : styles.methodCardUnselected,
                ]}>
                <View style={styles.methodCardTop}>
                  <View
                    style={[
                      styles.methodIconCircle,
                      { backgroundColor: selected ? theme.accent : Colors.surfaceMuted },
                    ]}>
                    <Ionicons
                      name={theme.icon}
                      size={18}
                      color={selected ? '#FFFFFF' : Colors.textSecondary}
                    />
                  </View>
                  <Text
                    style={[
                      styles.methodLabel,
                      selected && { fontWeight: '700', color: Colors.text },
                    ]}>
                    {theme.label}
                  </Text>
                </View>
                <View style={styles.indicatorRow}>
                  <View
                    style={[
                      styles.indicatorDot,
                      { backgroundColor: selected ? theme.accent : 'transparent' },
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* Official Account Details Card */}
        <View style={styles.accountCard}>
          <View style={[styles.accountAccentBar, { backgroundColor: activeTheme.accent }]} />
          <View style={styles.accountCardBody}>
            <View style={styles.accountHeader}>
              <View style={styles.accountHeaderLeft}>
                <View style={[styles.providerBadgeIcon, { backgroundColor: activeTheme.tint }]}>
                  <Ionicons name={activeTheme.icon} size={20} color={activeTheme.accent} />
                </View>
                <Text style={styles.accountProviderName}>{activeAccount.displayName}</Text>
              </View>
              <View style={[styles.typePill, { backgroundColor: activeTheme.tint }]}>
                <Text style={[styles.typePillText, { color: activeTheme.accent }]}>
                  {activeAccount.accountType}
                </Text>
              </View>
            </View>

            {/* Stacked Info Boxes */}
            <CopyInfoBox
              label="Account Number / Phone"
              value={activeAccount.accountNumber}
              valueColor={activeTheme.numberColor}
              copied={copiedField === 'accountNumber'}
              onCopy={() => void handleCopy('accountNumber', activeAccount.accountNumber)}
              testID="copy-account-number"
            />
            <CopyInfoBox
              label="Account Name"
              value={activeAccount.accountName}
              valueColor={Colors.text}
              copied={copiedField === 'accountName'}
              onCopy={() => void handleCopy('accountName', activeAccount.accountName)}
              testID="copy-account-name"
            />
            <CopyInfoBox
              label="Amount to Pay"
              value={amountDisplay}
              valueColor="#D97706"
              copied={copiedField === 'amountToPay'}
              onCopy={() => void handleCopy('amountToPay', String(subscriptionFee))}
              testID="copy-amount"
            />
          </View>
        </View>

        {/* STEP 2 */}
        <View style={styles.stepHeaderRow}>
          <View style={styles.step2Pill}>
            <Text style={styles.stepPillText}>{t('pay.step2')}</Text>
          </View>
          <Text style={styles.stepTitle}>{t('pay.step2Title')}</Text>
        </View>
        <Text style={styles.stepSubtitle}>{t('pay.step2Desc')}</Text>

        {/* Post-submission / Pending / Active / Rejected Status Cards */}
        {isPending && latestSubmission ? (
          <AppCard style={styles.pendingCard} testID="pending-verification-card">
            <View style={styles.statusHeaderRow}>
              <View style={styles.pendingIconCircle}>
                <Ionicons name="time-outline" size={24} color="#D97706" />
              </View>
              <View style={styles.statusHeaderText}>
                <Text style={styles.pendingTitle}>{t('pay.pendingTitle')}</Text>
                <Text style={styles.pendingSubtitle}>{t('pay.pendingSubtitle')}</Text>
              </View>
              <Badge label="Pending" tone="warning" />
            </View>

            <View style={styles.summaryRows}>
              <SummaryItem label="Submitted By" value={latestSubmission.fullName} />
              <SummaryItem label="Payment Method" value={latestSubmission.paymentMethod} />
              <SummaryItem
                label="Amount"
                value={`${latestSubmission.amountPaid} ${currency}`}
              />
              {latestSubmission.transactionNumber ? (
                <SummaryItem label="Transaction ID" value={latestSubmission.transactionNumber} />
              ) : null}
              <SummaryItem
                label="Submitted At"
                value={formatDateTime(latestSubmission.createdAt)}
              />
            </View>

            <Text style={styles.duplicateGuardText}>
              Duplicate submissions are paused while this payment is awaiting approval.
            </Text>

            <AppButton
              title={loadingStatus ? 'Checking...' : 'Refresh Verification Status'}
              variant="outline"
              loading={loadingStatus}
              onPress={() => void loadRemoteState()}
            />
          </AppCard>
        ) : null}

        {isRejected && latestSubmission ? (
          <AppCard style={styles.rejectedCard} testID="rejected-banner">
            <View style={styles.statusHeaderRow}>
              <Ionicons name="alert-circle" size={22} color={Colors.error} />
              <View style={styles.statusHeaderText}>
                <Text style={styles.rejectedTitle}>Previous Payment Rejected</Text>
                <Text style={styles.rejectedSubtitle}>
                  {latestSubmission.adminNote ||
                    'Your previous evidence could not be verified. Please submit corrected details below.'}
                </Text>
              </View>
            </View>
          </AppCard>
        ) : null}

        {isApproved ? (
          <AppCard style={styles.approvedCard} testID="approved-card">
            <View style={styles.statusHeaderRow}>
              <View style={styles.approvedIconCircle}>
                <Ionicons name="checkmark-circle" size={24} color={Colors.success} />
              </View>
              <View style={styles.statusHeaderText}>
                <Text style={styles.approvedTitle}>Premium Subscription Active</Text>
                <Text style={styles.approvedSubtitle}>
                  Your account is verified and all Digital Shop Book Pro features are unlocked.
                </Text>
              </View>
              <Badge label="Approved" tone="success" />
            </View>
          </AppCard>
        ) : null}

        {!isPending ? (
          <>
            {/* Segmented Toggle Tabs */}
            <View style={styles.segmentedRow}>
              <Pressable
                testID="tab-method-a"
                accessibilityRole="button"
                accessibilityState={{ selected: verificationMethod === 'transaction_info' }}
                onPress={() => {
                  setFormError(null);
                  setVerificationMethod('transaction_info');
                }}
                style={[
                  styles.segmentBtn,
                  verificationMethod === 'transaction_info'
                    ? styles.segmentBtnMethodAActive
                    : styles.segmentBtnInactive,
                ]}>
                <Ionicons
                  name="document-text-outline"
                  size={17}
                  color={
                    verificationMethod === 'transaction_info' ? '#FFFFFF' : Colors.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.segmentBtnText,
                    verificationMethod === 'transaction_info'
                      ? styles.segmentBtnTextActive
                      : styles.segmentBtnTextInactive,
                  ]}
                  numberOfLines={2}>
                  {t('pay.methodATab')}
                </Text>
              </Pressable>

              <Pressable
                testID="tab-method-b"
                accessibilityRole="button"
                accessibilityState={{ selected: verificationMethod === 'screenshot' }}
                onPress={() => {
                  setFormError(null);
                  setVerificationMethod('screenshot');
                }}
                style={[
                  styles.segmentBtn,
                  verificationMethod === 'screenshot'
                    ? styles.segmentBtnMethodBActive
                    : styles.segmentBtnInactive,
                ]}>
                <Ionicons
                  name="image-outline"
                  size={17}
                  color={verificationMethod === 'screenshot' ? '#FFFFFF' : Colors.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentBtnText,
                    verificationMethod === 'screenshot'
                      ? styles.segmentBtnTextActive
                      : styles.segmentBtnTextInactive,
                  ]}
                  numberOfLines={2}>
                  {t('pay.methodBTab')}
                </Text>
              </Pressable>
            </View>

            {/* Dynamic Form Container */}
            <AppCard style={styles.formCard}>
              {verificationMethod === 'transaction_info' ? (
                <View style={styles.formInner}>
                  <Text style={styles.formInstruction}>
                    Enter the details from your payment confirmation SMS / receipt:
                  </Text>
                  <AppInput
                    label="Full Name"
                    required
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder="Enter your full name"
                    testID="input-full-name"
                  />
                  <AppInput
                    label="Transaction Number"
                    required
                    value={transactionNumber}
                    onChangeText={setTransactionNumber}
                    placeholder="e.g. FT23458796 or Telebirr Txn ID"
                    testID="input-transaction-number"
                  />
                  <AppInput
                    label="Amount Paid"
                    required
                    value={amountPaid}
                    onChangeText={setAmountPaid}
                    placeholder={String(subscriptionFee)}
                    keyboardType="numeric"
                    testID="input-amount-paid"
                  />
                </View>
              ) : (
                <View style={styles.formInner}>
                  <Text style={styles.formInstruction}>
                    Select receipt screenshot from your device gallery or take a clear photo:
                  </Text>

                  {receiptAsset ? (
                    <View style={styles.previewWrap} testID="receipt-preview">
                      <Image
                        source={{ uri: receiptAsset.uri }}
                        style={styles.previewImage}
                        resizeMode="cover"
                      />
                      <View style={styles.previewActions}>
                        <AppButton
                          title="Change Image"
                          variant="outline"
                          compact
                          onPress={() => void handlePickFromGallery()}
                        />
                        <AppButton
                          title="Remove"
                          variant="danger"
                          compact
                          onPress={() => setReceiptAsset(null)}
                        />
                      </View>
                    </View>
                  ) : (
                    <View style={styles.uploadGrid}>
                      <Pressable
                        testID="btn-browse-device"
                        accessibilityRole="button"
                        onPress={() => void handlePickFromGallery()}
                        style={[styles.uploadBox, styles.uploadBoxGallery]}>
                        <View style={styles.uploadIconBlue}>
                          <Ionicons name="images-outline" size={24} color="#2563EB" />
                        </View>
                        <Text style={styles.uploadBoxTitle}>{t('pay.browseDevice')}</Text>
                        <Text style={styles.uploadBoxSub}>{t('pay.browseDeviceSub')}</Text>
                      </Pressable>

                      <Pressable
                        testID="btn-take-photo"
                        accessibilityRole="button"
                        onPress={() => void handleTakePhoto()}
                        style={[styles.uploadBox, styles.uploadBoxCamera]}>
                        <View style={styles.uploadIconPurple}>
                          <Ionicons name="camera-outline" size={24} color="#7C3AED" />
                        </View>
                        <Text style={styles.uploadBoxTitle}>{t('pay.takePhoto')}</Text>
                        <Text style={styles.uploadBoxSub}>{t('pay.takePhotoSub')}</Text>
                      </Pressable>
                    </View>
                  )}

                  <AppInput
                    label="Full Name"
                    required
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder="Enter your full name"
                    testID="input-full-name-screenshot"
                  />
                  <AppInput
                    label="Transaction ID / Note (Optional)"
                    value={screenshotNote}
                    onChangeText={setScreenshotNote}
                    placeholder="e.g. FT23458796 or reference note"
                    testID="input-screenshot-note"
                  />
                </View>
              )}

              {formError ? <Text style={styles.formError}>{formError}</Text> : null}

              <Pressable
                testID="btn-submit-verification"
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => void handleSubmit()}
                style={({ pressed }) => [
                  styles.submitBtn,
                  pressed && !submitting && { opacity: 0.88 },
                  submitting && { opacity: 0.65 },
                ]}>
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="shield-checkmark-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>{t('pay.submitBtn')}</Text>
                  </>
                )}
              </Pressable>
            </AppCard>
          </>
        ) : null}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Connect Cloud Account Modal if user hasn't signed in to backend yet */}
      <ModalSheet
        visible={authModalOpen}
        title="Connect Cloud Account to Submit"
        onClose={() => setAuthModalOpen(false)}>
        <Text style={styles.modalDesc}>
          Sign in or create your Shop Owner cloud account so the admin can verify your payment and
          unlock Premium across your devices.
        </Text>

        <View style={styles.authModeRow}>
          <Pressable
            onPress={() => setAuthMode('register')}
            style={[
              styles.authModeChip,
              authMode === 'register' && styles.authModeChipActive,
            ]}>
            <Text
              style={[
                styles.authModeText,
                authMode === 'register' && styles.authModeTextActive,
              ]}>
              Create Account
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setAuthMode('login')}
            style={[styles.authModeChip, authMode === 'login' && styles.authModeChipActive]}>
            <Text
              style={[
                styles.authModeText,
                authMode === 'login' && styles.authModeTextActive,
              ]}>
              Sign In
            </Text>
          </Pressable>
        </View>

        <AppInput
          label="Phone Number"
          required
          value={authPhone}
          onChangeText={setAuthPhone}
          placeholder="e.g. 0924736862"
          keyboardType="phone-pad"
        />
        <AppInput
          label="Password"
          required
          value={authPassword}
          onChangeText={setAuthPassword}
          placeholder="Minimum 6 characters"
          secureTextEntry
        />
        {authError ? <Text style={styles.formError}>{authError}</Text> : null}

        <AppButton
          title={authMode === 'register' ? 'Create Account & Submit' : 'Sign In & Submit'}
          loading={authBusy}
          onPress={() => void handleCloudConnectAndSubmit()}
        />
      </ModalSheet>
    </View>
  );
}

function CopyInfoBox({
  label,
  value,
  valueColor,
  copied,
  onCopy,
  testID,
}: {
  label: string;
  value: string;
  valueColor: string;
  copied: boolean;
  onCopy: () => void;
  testID?: string;
}) {
  return (
    <View style={styles.infoBox}>
      <View style={styles.infoBoxLeft}>
        <Text style={styles.infoBoxLabel}>{label}</Text>
        <Text style={[styles.infoBoxValue, { color: valueColor }]} selectable>
          {value}
        </Text>
      </View>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        onPress={onCopy}
        style={({ pressed }) => [
          styles.copyBtn,
          copied && styles.copyBtnSuccess,
          pressed && { opacity: 0.75 },
        ]}>
        <Ionicons
          name={copied ? 'checkmark' : 'copy-outline'}
          size={15}
          color={copied ? '#15803D' : Colors.textSecondary}
        />
        <Text style={[styles.copyBtnText, copied && { color: '#15803D' }]}>
          {copied ? 'Copied!' : 'Copy'}
        </Text>
      </Pressable>
    </View>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  toastBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0F172A',
    paddingVertical: 8,
    paddingHorizontal: Spacing.md,
  },
  toastText: {
    color: '#FFFFFF',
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
    backgroundColor: '#EA580C',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  stepPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  stepTitle: {
    ...Typography.h3,
    fontWeight: '700',
  },
  stepSubtitle: {
    ...Typography.caption,
    fontSize: 13.5,
    color: Colors.textSecondary,
  },
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  methodCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 136,
    borderRadius: Radius.md,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'space-between',
    gap: 6,
    ...Shadows.card,
  },
  methodCardUnselected: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
  },
  methodCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  methodIconCircle: {
    width: 34,
    height: 34,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
    flex: 1,
  },
  indicatorRow: {
    alignItems: 'center',
    height: 6,
  },
  indicatorDot: {
    width: 22,
    height: 4,
    borderRadius: Radius.full,
  },
  accountCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    ...Shadows.card,
  },
  accountAccentBar: {
    height: 5,
    width: '100%',
  },
  accountCardBody: {
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  accountHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  accountHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  providerBadgeIcon: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountProviderName: {
    ...Typography.bodyMedium,
    fontWeight: '700',
    flex: 1,
  },
  typePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  typePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  infoBox: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  infoBoxLeft: {
    flex: 1,
    gap: 2,
  },
  infoBoxLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  infoBoxValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  copyBtnSuccess: {
    borderColor: '#86EFAC',
    backgroundColor: '#DCFCE7',
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
  },
  segmentBtnMethodAActive: {
    backgroundColor: '#2563EB',
    borderColor: '#1D4ED8',
  },
  segmentBtnMethodBActive: {
    backgroundColor: '#D97706',
    borderColor: '#B45309',
  },
  segmentBtnInactive: {
    backgroundColor: Colors.surface,
    borderColor: Colors.borderStrong,
  },
  segmentBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  segmentBtnTextActive: {
    color: '#FFFFFF',
  },
  segmentBtnTextInactive: {
    color: Colors.textSecondary,
  },
  formCard: {
    gap: Spacing.md,
  },
  formInner: {
    gap: Spacing.md,
  },
  formInstruction: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  uploadGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  uploadBox: {
    flex: 1,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 132,
  },
  uploadBoxGallery: {
    backgroundColor: '#EFF6FF',
    borderColor: '#60A5FA',
  },
  uploadBoxCamera: {
    backgroundColor: '#F5F3FF',
    borderColor: '#A78BFA',
  },
  uploadIconBlue: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadIconPurple: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadBoxTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  uploadBoxSub: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  previewWrap: {
    gap: Spacing.sm,
    alignItems: 'center',
  },
  previewImage: {
    width: '100%',
    height: 200,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  previewActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  formError: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.error,
  },
  submitBtn: {
    backgroundColor: '#059669',
    minHeight: 50,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  pendingCard: {
    gap: Spacing.md,
    borderColor: '#FCD34D',
    backgroundColor: '#FFFBEB',
  },
  statusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  pendingIconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusHeaderText: {
    flex: 1,
    gap: 2,
  },
  pendingTitle: {
    ...Typography.h3,
    color: '#92400E',
  },
  pendingSubtitle: {
    ...Typography.caption,
    color: '#B45309',
  },
  summaryRows: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 6,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  summaryLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
    flexShrink: 0,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  duplicateGuardText: {
    fontSize: 12.5,
    color: '#92400E',
    fontWeight: '600',
  },
  rejectedCard: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  rejectedTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.error,
  },
  rejectedSubtitle: {
    fontSize: 13,
    color: '#991B1B',
  },
  approvedCard: {
    borderColor: Colors.primaryBorder,
    backgroundColor: Colors.primarySoft,
  },
  approvedIconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  approvedTitle: {
    ...Typography.h3,
    color: Colors.primaryDark,
  },
  approvedSubtitle: {
    ...Typography.caption,
    color: Colors.primaryDark,
  },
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
  planSummaryCard: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  planSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  planSummaryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  planSummaryDesc: {
    fontSize: 12.5,
    color: Colors.textSecondary,
  },
});
