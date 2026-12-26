import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { cloudAuthService, type CloudSession } from '@/services/cloudAuthService';
import { syncNow } from '@/services/syncService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatDateTime } from '@/utils/format';

type AuthMode = 'login' | 'register';

export default function SyncScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();

  const shop = usePrototypeStore((s) => s.shop);
  const license = usePrototypeStore((s) => s.license);
  const pendingSyncCount = usePrototypeStore((s) => s.pendingSyncCount);
  const lastSyncAt = usePrototypeStore((s) => s.lastSyncAt);
  const syncStatus = usePrototypeStore((s) => s.syncStatus);
  const linkAccountPhone = usePrototypeStore((s) => s.linkAccountPhone);

  const [session, setSession] = useState<CloudSession | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [phone, setPhone] = useState(license.linkedAccountPhone ?? shop.phone ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    phone?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [busyAction, setBusyAction] = useState<'auth' | 'sync' | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void cloudAuthService.getSession().then((loaded) => {
        if (active) setSession(loaded);
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const badgeTone =
    syncStatus === 'synced'
      ? 'success'
      : syncStatus === 'error'
        ? 'error'
        : syncStatus === 'syncing'
          ? 'warning'
          : 'neutral';

  const badgeLabel =
    syncStatus === 'synced'
      ? t('sync.statusSynced')
      : syncStatus === 'error'
        ? t('sync.statusError')
        : syncStatus === 'syncing'
          ? t('sync.statusSyncing')
          : t('sync.statusIdle');

  const switchAuthMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setFieldErrors({});
    setFeedback(null);
    setConfirmPassword('');
  };

  const validateForm = (): boolean => {
    const errors: typeof fieldErrors = {};
    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      errors.phone = t('sync.phoneRequired');
    }
    if (password.length < 6) {
      errors.password = t('sync.passwordMinError');
    }
    if (authMode === 'register' && password !== confirmPassword) {
      errors.confirmPassword = t('sync.passwordMismatch');
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleConnect = async () => {
    if (!validateForm()) return;

    const trimmedPhone = phone.trim();
    setBusyAction('auth');
    setFeedback(null);
    const res = await cloudAuthService.connectAccount({
      mode: authMode,
      phone: trimmedPhone,
      password,
      shop,
      deviceId: license.deviceId,
    });
    setBusyAction(null);

    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error.message });
      return;
    }

    linkAccountPhone(trimmedPhone);
    setSession(res.data);
    setPassword('');
    setConfirmPassword('');
    setFieldErrors({});
    setFeedback({
      tone: 'success',
      text: t('sync.connectedAs', { phone: res.data.phone ?? trimmedPhone }),
    });
  };

  const performDisconnect = async () => {
    await cloudAuthService.clearSession();
    setSession(null);
    setFeedback(null);
  };

  const handleDisconnect = () => {
    const message =
      pendingSyncCount > 0
        ? t('sync.signOutPendingWarn', { count: pendingSyncCount })
        : t('sync.signOutConfirmDesc');

    Alert.alert(t('sync.signOutConfirmTitle'), message, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('sync.disconnectBtn'),
        style: 'destructive',
        onPress: () => void performDisconnect(),
      },
    ]);
  };

  const handleSyncNow = async () => {
    setBusyAction('sync');
    setFeedback(null);
    const res = await syncNow();
    setBusyAction(null);

    if (!res.ok) {
      if (res.error.code === 'UNAUTHORIZED') {
        await cloudAuthService.clearSession();
        setSession(null);
      }
      setFeedback({ tone: 'error', text: res.error.message });
      return;
    }

    setFeedback({
      tone: 'success',
      text: t('sync.syncResult', {
        pushed: res.data.pushedAccepted,
        pulled: res.data.pulledCount,
        remaining: res.data.pendingRemaining,
      }),
    });
  };

  const isBusy = busyAction !== null;

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const loaded = await cloudAuthService.getSession();
      setSession(loaded);
      if (loaded) {
        await handleSyncNow();
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('sync.title')} subtitle={t('sync.subtitle')} showBack />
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
            onRefresh={() => void handlePullRefresh()}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }>
        <AppCard style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('sync.statusLabel')}</Text>
            <Badge label={badgeLabel} tone={badgeTone} />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>{t('sync.pendingLabel')}</Text>
            <Text style={styles.val}>{pendingSyncCount}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>{t('sync.lastSyncLabel')}</Text>
            <Text style={styles.val}>{lastSyncAt ? formatDateTime(lastSyncAt) : '-'}</Text>
          </View>
        </AppCard>

        {feedback ? (
          <AppCard
            style={feedback.tone === 'success' ? styles.bannerSuccess : styles.bannerError}>
            <View style={styles.bannerRow}>
              <Ionicons
                name={feedback.tone === 'success' ? 'checkmark-circle' : 'alert-circle'}
                size={20}
                color={feedback.tone === 'success' ? Colors.success : Colors.error}
              />
              <Text
                style={[
                  styles.bannerText,
                  { color: feedback.tone === 'success' ? Colors.success : Colors.error },
                ]}>
                {feedback.text}
              </Text>
            </View>
          </AppCard>
        ) : null}

        <AppCard style={styles.card}>
          <View style={styles.accountHeader}>
            <View style={styles.iconCircle}>
              <Ionicons
                name={session ? 'cloud-done-outline' : 'person-circle-outline'}
                size={22}
                color={Colors.primaryDark}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heading}>{t('sync.accountHeading')}</Text>
              <Text style={styles.bodyText}>
                {session
                  ? t('sync.connectedAs', {
                      phone: session.phone ?? license.linkedAccountPhone ?? shop.name,
                    })
                  : t('sync.accountDesc')}
              </Text>
            </View>
          </View>

          {session ? (
            <View style={styles.actionsStack}>
              <AppButton
                title={t('sync.syncNowBtn')}
                icon={<Ionicons name="sync-outline" size={18} color={Colors.textOnPrimary} />}
                loading={busyAction === 'sync'}
                disabled={isBusy}
                onPress={() => void handleSyncNow()}
                testID="btn-sync-now"
              />
              <AppButton
                title={t('sync.disconnectBtn')}
                variant="outline"
                disabled={isBusy}
                onPress={handleDisconnect}
                testID="btn-sync-disconnect"
              />
            </View>
          ) : (
            <View style={styles.formStack}>
              <SegmentedTabs<AuthMode>
                selected={authMode}
                onSelect={switchAuthMode}
                options={[
                  { value: 'login', label: t('sync.loginBtn'), testID: 'tab-sync-login' },
                  { value: 'register', label: t('sync.registerBtn'), testID: 'tab-sync-register' },
                ]}
              />

              <AppInput
                label={t('sync.phoneLabel')}
                value={phone}
                onChangeText={(val) => {
                  setPhone(val);
                  if (fieldErrors.phone) setFieldErrors((e) => ({ ...e, phone: undefined }));
                }}
                placeholder={t('upgrade.accountPhonePlaceholder')}
                keyboardType="phone-pad"
                error={fieldErrors.phone}
                testID="input-sync-phone"
              />
              <AppInput
                label={t('sync.passwordLabel')}
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  if (fieldErrors.password) setFieldErrors((e) => ({ ...e, password: undefined }));
                }}
                placeholder="••••••"
                secureTextEntry
                allowPasswordToggle
                error={fieldErrors.password}
                testID="input-sync-password"
              />
              {authMode === 'register' ? (
                <AppInput
                  label={t('sync.confirmPasswordLabel')}
                  value={confirmPassword}
                  onChangeText={(val) => {
                    setConfirmPassword(val);
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((e) => ({ ...e, confirmPassword: undefined }));
                    }
                  }}
                  placeholder="••••••"
                  secureTextEntry
                  allowPasswordToggle
                  error={fieldErrors.confirmPassword}
                  testID="input-sync-confirm-password"
                />
              ) : null}

              <AppButton
                title={authMode === 'login' ? t('sync.loginBtn') : t('sync.registerBtn')}
                loading={busyAction === 'auth'}
                disabled={isBusy}
                onPress={() => void handleConnect()}
                testID="btn-sync-submit"
              />
            </View>
          )}
        </AppCard>

        <Pressable
          onPress={() => router.push('/backup')}
          style={styles.backupLinkCard}
          testID="btn-sync-to-backup">
          <Ionicons name="cloud-upload-outline" size={18} color={Colors.primaryDark} />
          <Text style={styles.backupLinkText}>{t('sync.backupHint')}</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
        </Pressable>
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  card: { gap: Spacing.md },
  accountHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { ...Typography.h3 },
  bodyText: { ...Typography.body, fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  divider: { height: 1, backgroundColor: Colors.border },
  label: { ...Typography.caption, flex: 1 },
  val: { ...Typography.bodyMedium, flexShrink: 1, textAlign: 'right' },
  bannerSuccess: { backgroundColor: Colors.successSoft, borderColor: Colors.successBorder },
  bannerError: { backgroundColor: Colors.errorSoft, borderColor: Colors.errorBorder },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  actionsStack: { gap: Spacing.sm },
  formStack: { gap: Spacing.sm },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.md,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: Colors.surface,
    shadowColor: Colors.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  modeTabTextActive: {
    color: Colors.primaryDark,
    fontWeight: '700',
  },
  backupLinkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  backupLinkText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
});
