import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG } from '@/constants/config';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { cloudAuthService, type CloudSession } from '@/services/cloudAuthService';
import { syncNow } from '@/services/syncService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatDateTime } from '@/utils/format';

export default function SyncScreen() {
  const { t } = useTranslation();

  const shop = usePrototypeStore((s) => s.shop);
  const license = usePrototypeStore((s) => s.license);
  const pendingSyncCount = usePrototypeStore((s) => s.pendingSyncCount);
  const lastSyncAt = usePrototypeStore((s) => s.lastSyncAt);
  const syncStatus = usePrototypeStore((s) => s.syncStatus);
  const linkAccountPhone = usePrototypeStore((s) => s.linkAccountPhone);

  const [session, setSession] = useState<CloudSession | null>(null);
  const [phone, setPhone] = useState(license.linkedAccountPhone ?? shop.phone ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    void cloudAuthService.getSession().then(setSession);
  }, []);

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

  const handleConnect = async (mode: 'login' | 'register') => {
    if (!phone.trim() || password.length < 6) {
      setFeedback({ tone: 'error', text: t('validation.minChars', { count: 6 }) });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await cloudAuthService.connectAccount({
      mode,
      phone,
      password,
      shop,
      deviceId: license.deviceId,
    });
    setBusy(false);

    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error.message });
      return;
    }

    linkAccountPhone(phone);
    setSession(res.data);
    setPassword('');
    setFeedback({
      tone: 'success',
      text: t('sync.connectedAs', { phone: res.data.phone ?? phone }),
    });
  };

  const handleDisconnect = async () => {
    await cloudAuthService.clearSession();
    setSession(null);
    setFeedback(null);
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await syncNow();
    setBusy(false);

    if (!res.ok) {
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

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('sync.title')} subtitle={t('sync.subtitle')} showBack />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AppCard style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('sync.statusLabel')}</Text>
            <Badge label={badgeLabel} tone={badgeTone} />
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('sync.pendingLabel')}</Text>
            <Text style={styles.val}>{pendingSyncCount}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('sync.lastSyncLabel')}</Text>
            <Text style={styles.val}>{lastSyncAt ? formatDateTime(lastSyncAt) : '-'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('sync.serverLabel')}</Text>
            <Text style={styles.meta} numberOfLines={1}>
              {APP_CONFIG.api.baseUrl}
            </Text>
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
          <Text style={styles.heading}>{t('sync.accountHeading')}</Text>
          {session ? (
            <>
              <Text style={styles.bodyText}>
                {t('sync.connectedAs', { phone: session.phone ?? session.userId })}
              </Text>
              <AppButton
                title={t('sync.syncNowBtn')}
                disabled={busy}
                onPress={handleSyncNow}
              />
              <AppButton
                title={t('sync.disconnectBtn')}
                variant="outline"
                disabled={busy}
                onPress={handleDisconnect}
              />
            </>
          ) : (
            <>
              <Text style={styles.bodyText}>{t('sync.accountDesc')}</Text>
              <AppInput
                label={t('sync.phoneLabel')}
                value={phone}
                onChangeText={setPhone}
                placeholder={t('upgrade.accountPhonePlaceholder')}
                keyboardType="phone-pad"
              />
              <AppInput
                label={t('sync.passwordLabel')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
              />
              <AppButton
                title={t('sync.loginBtn')}
                disabled={busy}
                onPress={() => handleConnect('login')}
              />
              <AppButton
                title={t('sync.registerBtn')}
                variant="secondary"
                disabled={busy}
                onPress={() => handleConnect('register')}
              />
            </>
          )}
        </AppCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  card: { gap: Spacing.md },
  heading: { ...Typography.h3 },
  bodyText: { ...Typography.body, fontSize: 13, color: Colors.textSecondary },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  label: { ...Typography.caption, flex: 1 },
  val: { ...Typography.bodyMedium, flexShrink: 1, textAlign: 'right' },
  meta: { ...Typography.caption, flexShrink: 1, textAlign: 'right' },
  bannerSuccess: { backgroundColor: Colors.successSoft, borderColor: '#BBF7D0' },
  bannerError: { backgroundColor: Colors.errorSoft, borderColor: '#FECACA' },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600' },
});
