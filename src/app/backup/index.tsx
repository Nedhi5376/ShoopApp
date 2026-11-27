import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { validateBackupJson, type ValidatedBackupSummary } from '@/services/backupService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatDateTime } from '@/utils/format';

export default function BackupScreen() {
  const { t } = useTranslation();

  const lastBackupAt = usePrototypeStore((s) => s.lastBackupAt);
  const exportBackupJson = usePrototypeStore((s) => s.exportBackupJson);
  const importBackupJson = usePrototypeStore((s) => s.importBackupJson);

  const [exportedText, setExportedText] = useState('');
  const [importInput, setImportInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );
  const [pendingSummary, setPendingSummary] = useState<ValidatedBackupSummary | null>(null);

  const handleExport = () => {
    const res = exportBackupJson();
    setExportedText(res.json);
    setImportInput(res.json);
    setStatusMsg({
      tone: 'success',
      text: t('backup.exportReady', { records: res.recordCount }),
    });
  };

  const handleShareBackup = async () => {
    const jsonToShare = exportedText || exportBackupJson().json;
    if (!exportedText) {
      setExportedText(jsonToShare);
      setImportInput(jsonToShare);
    }
    await Share.share({ message: jsonToShare });
  };

  const handleValidateRestore = () => {
    const validation = validateBackupJson(importInput);
    if (!validation.ok) {
      setStatusMsg({ tone: 'error', text: t('backup.validationError') });
      return;
    }
    setPendingSummary(validation.data);
  };

  const handleConfirmRestore = () => {
    const res = importBackupJson(importInput);
    setPendingSummary(null);
    if (res.ok) {
      setStatusMsg({ tone: 'success', text: t('backup.restoreSuccess') });
    } else {
      setStatusMsg({ tone: 'error', text: t('backup.validationError') });
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('backup.title')} showBack />
      <ScrollView contentContainerStyle={styles.content}>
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
            style={
              statusMsg.tone === 'success' ? styles.bannerSuccess : styles.bannerError
            }>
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

        <AppButton title={t('backup.exportBtn')} onPress={handleExport} />
        <AppButton title={t('backup.shareBtn')} variant="outline" onPress={handleShareBackup} />

        {exportedText ? (
          <AppCard style={styles.previewCard}>
            <Text style={styles.previewCode} numberOfLines={8}>
              {exportedText}
            </Text>
          </AppCard>
        ) : null}

        <AppInput
          label={t('backup.importBtn')}
          value={importInput}
          onChangeText={setImportInput}
          placeholder="{ ... }"
          multiline
        />

        <AppButton
          title={t('backup.importBtn')}
          variant="secondary"
          onPress={handleValidateRestore}
        />
      </ScrollView>

      <ModalSheet
        visible={pendingSummary !== null}
        title={t('backup.restoreConfirmTitle')}
        onClose={() => setPendingSummary(null)}>
        {pendingSummary ? (
          <>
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
        <AppButton title={t('common.restore')} onPress={handleConfirmRestore} />
        <AppButton title={t('common.cancel')} variant="outline" onPress={() => setPendingSummary(null)} />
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
  previewCard: { backgroundColor: Colors.surfaceMuted },
  previewCode: { fontFamily: 'monospace', fontSize: 11, color: Colors.textSecondary },
  modalDesc: { ...Typography.body, color: Colors.textSecondary },
});
