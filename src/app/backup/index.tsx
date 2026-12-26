import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import {
  pickAndReadBackupFile,
  saveAndShareBackupFile,
} from '@/services/backupFileService';
import { validateBackupJson, type ValidatedBackupSummary } from '@/services/backupService';
import { cloudAuthService, type CloudSession } from '@/services/cloudAuthService';
import {
  downloadLatestCloudBackup,
  fetchLatestCloudBackupTimestamp,
  uploadCloudBackup,
} from '@/services/cloudBackupService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatDateTime } from '@/utils/format';

export default function BackupScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();

  const shop = usePrototypeStore((s) => s.shop);
  const license = usePrototypeStore((s) => s.license);
  const lastBackupAt = usePrototypeStore((s) => s.lastBackupAt);
  const setLastBackupAt = usePrototypeStore((s) => s.setLastBackupAt);
  const linkAccountPhone = usePrototypeStore((s) => s.linkAccountPhone);
  const exportBackupJson = usePrototypeStore((s) => s.exportBackupJson);
  const importBackupJsonAsync = usePrototypeStore((s) => s.importBackupJsonAsync);

  const [session, setSession] = useState<CloudSession | null>(null);
  const [phone, setPhone] = useState(license.linkedAccountPhone ?? shop.phone ?? '');
  const [password, setPassword] = useState('');
  const [busyAuth, setBusyAuth] = useState(false);
  const [busyCloudBackup, setBusyCloudBackup] = useState(false);
  const [busyCloudRestore, setBusyCloudRestore] = useState(false);

  const [showOfflineOptions, setShowOfflineOptions] = useState(false);
  const [importInput, setImportInput] = useState('');
  const [pickedFileName, setPickedFileName] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState(false);
  const [busyImport, setBusyImport] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );
  const [pendingSummary, setPendingSummary] = useState<ValidatedBackupSummary | null>(null);

  useEffect(() => {
    let active = true;
    void cloudAuthService.getSession().then(async (existing) => {
      if (!active) return;
      setSession(existing);
      if (existing) {
        const res = await fetchLatestCloudBackupTimestamp(existing);
        if (!active) return;
        if (res.ok) {
          setLastBackupAt(res.data.backedUpAt);
        } else if (res.error.code === 'UNAUTHORIZED') {
          setSession(null);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [setLastBackupAt]);

  const handleConnect = async (mode: 'login' | 'register') => {
    if (!phone.trim() || password.length < 6) {
      setStatusMsg({
        tone: 'error',
        text: 'Enter your phone number and a password (at least 6 characters).',
      });
      return;
    }

    setBusyAuth(true);
    setStatusMsg(null);
    const res = await cloudAuthService.connectAccount({
      mode,
      phone: phone.trim(),
      password,
      shop,
      deviceId: license.deviceId,
    });
    setBusyAuth(false);

    if (!res.ok) {
      setStatusMsg({ tone: 'error', text: res.error.message });
      return;
    }

    linkAccountPhone(phone.trim());
    setSession(res.data);
    setPassword('');
    const tsRes = await fetchLatestCloudBackupTimestamp(res.data);
    if (tsRes.ok) {
      setLastBackupAt(tsRes.data.backedUpAt);
    }
    setStatusMsg({
      tone: 'success',
      text: `Cloud account connected (${res.data.phone ?? phone.trim()}).`,
    });
  };

  const handleLogout = async () => {
    await cloudAuthService.clearSession();
    setSession(null);
    setLastBackupAt(null);
    setStatusMsg(null);
  };

  const handleCloudBackup = async () => {
    if (!session) return;
    setBusyCloudBackup(true);
    setStatusMsg(null);
    const snap = exportBackupJson();
    const res = await uploadCloudBackup(session, snap.json, license.deviceId);
    setBusyCloudBackup(false);

    if (!res.ok) {
      if (res.error.code === 'UNAUTHORIZED') {
        setSession(null);
      }
      setStatusMsg({ tone: 'error', text: res.error.message });
      return;
    }

    setLastBackupAt(res.data.backedUpAt);
    setStatusMsg({
      tone: 'success',
      text: `Cloud backup saved (${snap.recordCount} records).`,
    });
  };

  const handleCloudRestore = async () => {
    if (!session) return;
    setBusyCloudRestore(true);
    setStatusMsg(null);
    const res = await downloadLatestCloudBackup(session);
    setBusyCloudRestore(false);

    if (!res.ok) {
      if (res.error.code === 'UNAUTHORIZED') {
        setSession(null);
      }
      setStatusMsg({ tone: 'error', text: res.error.message });
      return;
    }

    const validation = validateBackupJson(res.data.json);
    if (!validation.ok) {
      setStatusMsg({ tone: 'error', text: t('backup.validationError') });
      return;
    }

    setPickedFileName('Cloud Backup');
    setImportInput(res.data.json);
    setPendingSummary(validation.data);
  };

  const handleSaveAndShareFile = async () => {
    setBusyExport(true);
    setStatusMsg(null);
    try {
      const res = exportBackupJson();
      await saveAndShareBackupFile(res.json, shop.name);
      setStatusMsg({
        tone: 'success',
        text: t('backup.exportReady', { records: res.recordCount }),
      });
    } catch {
      setStatusMsg({
        tone: 'error',
        text: 'Could not save backup file. Please try again.',
      });
    } finally {
      setBusyExport(false);
    }
  };

  const handlePickBackupFile = async () => {
    setStatusMsg(null);
    try {
      const picked = await pickAndReadBackupFile();
      if (!picked) return;
      const validation = validateBackupJson(picked.content);
      if (!validation.ok) {
        setStatusMsg({ tone: 'error', text: t('backup.validationError') });
        return;
      }
      setPickedFileName(picked.fileName);
      setImportInput(picked.content);
      setPendingSummary(validation.data);
    } catch {
      setStatusMsg({ tone: 'error', text: t('backup.validationError') });
    }
  };

  const handleConfirmRestore = async () => {
    setBusyImport(true);
    const res = await importBackupJsonAsync(importInput);
    setBusyImport(false);
    setPendingSummary(null);
    if (res.ok) {
      setImportInput('');
      setPickedFileName(null);
      setStatusMsg({ tone: 'success', text: t('backup.restoreSuccess') });
    } else {
      setStatusMsg({ tone: 'error', text: res.error || t('backup.validationError') });
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('backup.title')} showBack />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <AppCard style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('backup.statusLabel')}</Text>
            <Badge
              label={session ? t('backup.cloudReady') : t('backup.statusHealthy')}
              tone={session ? 'success' : 'neutral'}
            />
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('backup.lastBackup')}</Text>
            <Text style={styles.val}>{lastBackupAt ? formatDateTime(lastBackupAt) : '-'}</Text>
          </View>
        </AppCard>

        {statusMsg ? (
          <AppCard
            style={statusMsg.tone === 'success' ? styles.bannerSuccess : styles.bannerError}>
            <View style={styles.bannerRow}>
              <Ionicons
                name={statusMsg.tone === 'success' ? 'checkmark-circle' : 'alert-circle'}
                size={20}
                color={statusMsg.tone === 'success' ? Colors.success : Colors.error}
              />
              <Text
                style={[
                  styles.bannerText,
                  { color: statusMsg.tone === 'success' ? Colors.success : Colors.error },
                ]}>
                {statusMsg.text}
              </Text>
            </View>
          </AppCard>
        ) : null}

        {/* Main Card: Simple Cloud Backup & Restore */}
        <AppCard style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={[styles.iconCircle, { backgroundColor: Colors.primarySoft }]}>
              <Ionicons name="cloud-outline" size={22} color={Colors.primaryDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>{t('backup.cloudTitle')}</Text>
              <Text style={styles.sectionDesc}>{t('backup.cloudDesc')}</Text>
            </View>
          </View>

          {session ? (
            <View style={{ gap: Spacing.sm }}>
              <View style={styles.accountBox}>
                <Text style={styles.label}>{t('backup.connectedAccount')}</Text>
                <Text style={styles.accountPhone}>
                  {session.phone || license.linkedAccountPhone || 'Shop Account'}
                </Text>
              </View>

              <AppButton
                title={t('backup.backupNowBtn')}
                loading={busyCloudBackup}
                onPress={() => void handleCloudBackup()}
                testID="btn-cloud-backup"
              />
              <AppButton
                title={t('backup.restoreCloudBtn')}
                variant="secondary"
                loading={busyCloudRestore}
                onPress={() => void handleCloudRestore()}
                testID="btn-cloud-restore"
              />
              <AppButton
                title={t('backup.switchAccountBtn')}
                variant="ghost"
                compact
                onPress={() => void handleLogout()}
              />
            </View>
          ) : (
            <View style={{ gap: Spacing.sm }}>
              <AppInput
                label={t('common.phone')}
                value={phone}
                onChangeText={setPhone}
                placeholder="09..."
                keyboardType="phone-pad"
                testID="input-cloud-phone"
              />
              <AppInput
                label={t('sync.passwordLabel')}
                value={password}
                onChangeText={setPassword}
                placeholder={t('backup.passwordMinPlaceholder')}
                secureTextEntry
                allowPasswordToggle
                testID="input-cloud-password"
              />
              <AppButton
                title={t('backup.loginCloudBtn')}
                loading={busyAuth}
                onPress={() => void handleConnect('login')}
                testID="btn-cloud-login"
              />
              <AppButton
                title={t('backup.createCloudBtn')}
                variant="outline"
                loading={busyAuth}
                onPress={() => void handleConnect('register')}
                testID="btn-cloud-register"
              />
            </View>
          )}
        </AppCard>

        {/* Collapsible Offline File Backup (Plan B when there is no internet) */}
        <AppCard style={styles.sectionCard}>
          <Pressable
            onPress={() => setShowOfflineOptions((v) => !v)}
            style={styles.offlineToggle}
            testID="btn-toggle-offline-backup">
            <View style={styles.offlineToggleLeft}>
              <Ionicons name="folder-outline" size={18} color={Colors.textSecondary} />
              <Text style={styles.offlineToggleText}>{t('backup.offlineToggle')}</Text>
            </View>
            <Ionicons
              name={showOfflineOptions ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={Colors.textSecondary}
            />
          </Pressable>

          {showOfflineOptions ? (
            <View style={{ gap: Spacing.sm, marginTop: Spacing.xs }}>
              <AppButton
                title={t('backup.exportBtn')}
                variant="outline"
                loading={busyExport}
                onPress={() => void handleSaveAndShareFile()}
                testID="btn-save-backup-file"
              />
              <AppButton
                title={t('backup.pickFileBtn')}
                variant="secondary"
                onPress={() => void handlePickBackupFile()}
                testID="btn-pick-backup-file"
              />
            </View>
          ) : null}
        </AppCard>
      </ScrollView>
      </KeyboardAvoidingView>

      <ModalSheet
        visible={pendingSummary !== null}
        title={t('backup.restoreConfirmTitle')}
        onClose={() => setPendingSummary(null)}>
        {pendingSummary ? (
          <>
            {pickedFileName ? (
              <Text style={styles.fileLabel}>
                {t('backup.sourceLabel', { name: pickedFileName })}
              </Text>
            ) : null}
            <Text style={styles.modalDesc}>
              {t('backup.restoreConfirmDesc', {
                shop: pendingSummary.shopName,
                records: pendingSummary.recordCount,
              })}
            </Text>
            {pendingSummary.checksumVerified ? (
              <Badge label={t('backup.checksumVerified')} tone="success" />
            ) : null}
          </>
        ) : null}
        <AppButton
          title={t('common.restore')}
          loading={busyImport}
          onPress={() => void handleConfirmRestore()}
        />
        <AppButton
          title={t('common.cancel')}
          variant="outline"
          onPress={() => setPendingSummary(null)}
        />
      </ModalSheet>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  card: { gap: Spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  label: { ...Typography.caption, flex: 1 },
  val: { ...Typography.bodyMedium, fontSize: 13, flexShrink: 1, textAlign: 'right' },
  bannerSuccess: { backgroundColor: Colors.successSoft, borderColor: Colors.successBorder },
  bannerError: { backgroundColor: Colors.errorSoft, borderColor: Colors.errorBorder },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  sectionCard: { gap: Spacing.md },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { ...Typography.h3, fontSize: 16 },
  sectionDesc: { ...Typography.caption, color: Colors.textSecondary },
  accountBox: {
    backgroundColor: Colors.surfaceMuted,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  accountPhone: { fontSize: 14, fontWeight: '700', color: Colors.text },
  offlineToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  offlineToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  offlineToggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
    flexShrink: 1,
  },
  fileLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  modalDesc: { ...Typography.body, color: Colors.textSecondary },
});
