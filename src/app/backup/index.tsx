import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { GoogleDriveCard } from '@/components/backup/GoogleDriveCard';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import {
  pickAndReadBackupFile,
  saveAndShareBackupFile,
} from '@/services/backupFileService';
import { validateBackupJson, type ValidatedBackupSummary } from '@/services/backupService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatDateTime } from '@/utils/format';

export default function BackupScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const shop = usePrototypeStore((s) => s.shop);
  const lastBackupAt = usePrototypeStore((s) => s.lastBackupAt);
  const exportBackupJson = usePrototypeStore((s) => s.exportBackupJson);
  const importBackupJsonAsync = usePrototypeStore((s) => s.importBackupJsonAsync);

  const [exportedText, setExportedText] = useState('');
  const [importInput, setImportInput] = useState('');
  const [pickedFileName, setPickedFileName] = useState<string | null>(null);
  const [showAdvancedPaste, setShowAdvancedPaste] = useState(false);
  const [busyExport, setBusyExport] = useState(false);
  const [busyImport, setBusyImport] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );
  const [pendingSummary, setPendingSummary] = useState<ValidatedBackupSummary | null>(null);

  const handleSaveAndShareFile = async () => {
    setBusyExport(true);
    setStatusMsg(null);
    try {
      const res = exportBackupJson();
      setExportedText(res.json);
      await saveAndShareBackupFile(res.json, shop.name);
      setStatusMsg({
        tone: 'success',
        text: t('backup.exportReady', { records: res.recordCount }),
      });
    } catch {
      setStatusMsg({
        tone: 'error',
        text: 'Could not save backup file. Try Copy Backup Text below.',
      });
    } finally {
      setBusyExport(false);
    }
  };

  const handleCopyBackupText = async () => {
    const res = exportedText ? { json: exportedText, recordCount: 0 } : exportBackupJson();
    if (!exportedText) setExportedText(res.json);
    try {
      await Clipboard.setStringAsync(res.json);
      setStatusMsg({
        tone: 'success',
        text: 'Backup text copied to clipboard!',
      });
    } catch {
      setStatusMsg({
        tone: 'error',
        text: 'Could not copy backup text on this device.',
      });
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

  const handleValidatePasted = () => {
    const validation = validateBackupJson(importInput);
    if (!validation.ok) {
      setStatusMsg({ tone: 'error', text: t('backup.validationError') });
      return;
    }
    setPickedFileName(null);
    setPendingSummary(validation.data);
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
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AppCard style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('backup.statusLabel')}</Text>
            <Badge label={t('backup.statusHealthy')} tone="success" />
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

        {/* Google Drive (Own Email Storage) */}
        <GoogleDriveCard
          onBackupJsonRequest={exportBackupJson}
          onRestoreContentReady={(content, sourceLabel) => {
            const validation = validateBackupJson(content);
            if (!validation.ok) {
              setStatusMsg({ tone: 'error', text: t('backup.validationError') });
              return;
            }
            setPickedFileName(sourceLabel);
            setImportInput(content);
            setPendingSummary(validation.data);
          }}
          onFeedback={setStatusMsg}
        />

        {/* Card 1: Save & Share Backup File */}
        <AppCard style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={[styles.iconCircle, { backgroundColor: Colors.primarySoft }]}>
              <Ionicons name="cloud-download-outline" size={20} color={Colors.primaryDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>1. Save a Backup</Text>
              <Text style={styles.sectionDesc}>
                Save your shop file (.json) and send it to Telegram, WhatsApp, or Google Drive.
              </Text>
            </View>
          </View>
          <AppButton
            title={t('backup.exportBtn')}
            loading={busyExport}
            onPress={() => void handleSaveAndShareFile()}
            testID="btn-save-backup-file"
          />
          <AppButton
            title={t('backup.shareBtn')}
            variant="outline"
            compact
            onPress={() => void handleCopyBackupText()}
          />
        </AppCard>

        {/* Card 2: Restore from Backup */}
        <AppCard style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={[styles.iconCircle, { backgroundColor: Colors.infoSoft }]}>
              <Ionicons name="refresh-circle-outline" size={22} color={Colors.info} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>2. {t('backup.importBtn')}</Text>
              <Text style={styles.sectionDesc}>
                Choose your saved .json backup file to restore your shop on this or a new phone.
              </Text>
            </View>
          </View>

          <AppButton
            title={t('backup.pickFileBtn')}
            variant="secondary"
            onPress={() => void handlePickBackupFile()}
            testID="btn-pick-backup-file"
          />

          <Pressable
            onPress={() => setShowAdvancedPaste((v) => !v)}
            style={styles.advancedToggle}>
            <Text style={styles.advancedToggleText}>
              {showAdvancedPaste ? 'Hide Advanced JSON Paste' : 'Advanced: Paste Backup JSON'}
            </Text>
            <Ionicons
              name={showAdvancedPaste ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={Colors.textSecondary}
            />
          </Pressable>

          {showAdvancedPaste ? (
            <View style={{ gap: Spacing.sm }}>
              <AppInput
                label={t('backup.importBtn')}
                value={importInput}
                onChangeText={setImportInput}
                placeholder="{ ... }"
                multiline
              />
              <AppButton
                title={t('backup.importBtn')}
                variant="outline"
                onPress={handleValidatePasted}
              />
            </View>
          ) : null}
        </AppCard>

        {/* Card 3: Cloud Sync Shortcut */}
        <AppCard onPress={() => router.push('/sync' as never)} style={styles.syncCard}>
          <View style={styles.sectionHeader}>
            <View style={[styles.iconCircle, { backgroundColor: Colors.surfaceMuted }]}>
              <Ionicons name="sync-outline" size={20} color={Colors.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>{t('sync.title')}</Text>
              <Text style={styles.sectionDesc}>
                Want automatic cloud backup across devices? Open Cloud Sync.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </View>
        </AppCard>
      </ScrollView>

      <ModalSheet
        visible={pendingSummary !== null}
        title={t('backup.restoreConfirmTitle')}
        onClose={() => setPendingSummary(null)}>
        {pendingSummary ? (
          <>
            {pickedFileName ? (
              <Text style={styles.fileLabel}>File: {pickedFileName}</Text>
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  card: { gap: Spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { ...Typography.caption },
  val: { ...Typography.bodyMedium, fontSize: 13 },
  bannerSuccess: { backgroundColor: Colors.successSoft, borderColor: '#BBF7D0' },
  bannerError: { backgroundColor: Colors.errorSoft, borderColor: '#FECACA' },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  sectionCard: { gap: Spacing.md },
  syncCard: { gap: Spacing.sm },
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
  advancedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
  },
  advancedToggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  fileLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  modalDesc: { ...Typography.body, color: Colors.textSecondary },
});
