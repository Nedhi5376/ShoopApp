import { Ionicons } from '@expo/vector-icons';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { Badge } from '@/components/ui/Badge';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import {
  googleDriveBackupService,
  isGoogleDriveConfigured,
  type GoogleDriveSession,
} from '@/services/googleDriveBackupService';
import { formatDateTime } from '@/utils/format';

WebBrowser.maybeCompleteAuthSession();

interface GoogleDriveCardProps {
  onBackupJsonRequest: () => { json: string; recordCount: number };
  onRestoreContentReady: (content: string, sourceLabel: string) => void;
  onFeedback: (feedback: { tone: 'success' | 'error'; text: string }) => void;
}

export function GoogleDriveCard({
  onBackupJsonRequest,
  onRestoreContentReady,
  onFeedback,
}: GoogleDriveCardProps) {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const [session, setSession] = useState<GoogleDriveSession | null>(null);
  const [busyUpload, setBusyUpload] = useState(false);
  const [busyRestore, setBusyRestore] = useState(false);

  const configured = isGoogleDriveConfigured(Platform.OS);

  useEffect(() => {
    void googleDriveBackupService.getSession().then(setSession);
  }, []);

  // Hide developer OAuth setup instructions from end users when not configured
  if (!session && !configured) {
    return null;
  }

  const handleTokenReceived = async (accessToken: string) => {
    const profile = await googleDriveBackupService.fetchUserProfile(accessToken);
    const latest = await googleDriveBackupService.findLatestBackup(accessToken);
    const nextSession: GoogleDriveSession = {
      accessToken,
      email: profile.email,
      name: profile.name,
      lastDriveBackupAt: latest.ok ? latest.data?.modifiedTime : undefined,
      lastFileId: latest.ok ? latest.data?.id : undefined,
    };
    await googleDriveBackupService.saveSession(nextSession);
    setSession(nextSession);
    onFeedback({
      tone: 'success',
      text: profile.email
        ? `Google Drive connected (${profile.email}).`
        : 'Google Drive connected.',
    });
  };

  const handleUploadNow = async () => {
    if (!session) return;
    setBusyUpload(true);
    const snap = onBackupJsonRequest();
    const res = await googleDriveBackupService.uploadBackup(session.accessToken, snap.json);
    setBusyUpload(false);

    if (!res.ok) {
      if (res.error.code === 'UNAUTHORIZED') {
        setSession(null);
      }
      onFeedback({ tone: 'error', text: res.error.message });
      return;
    }

    const updated = await googleDriveBackupService.getSession();
    if (updated) setSession(updated);
    onFeedback({
      tone: 'success',
      text: `Backed up ${snap.recordCount} records to your Google Drive!`,
    });
  };

  const handleRestoreFromDrive = async () => {
    if (!session) return;
    setBusyRestore(true);
    const res = await googleDriveBackupService.downloadLatestBackup(session.accessToken);
    setBusyRestore(false);

    if (!res.ok) {
      if (res.error.code === 'UNAUTHORIZED') {
        setSession(null);
      }
      onFeedback({ tone: 'error', text: res.error.message });
      return;
    }

    onRestoreContentReady(res.data.content, 'Google Drive Backup');
  };

  const handleDisconnect = async () => {
    await googleDriveBackupService.clearSession();
    setSession(null);
  };

  return (
    <AppCard style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconCircle}>
          <Ionicons name="logo-google" size={20} color={Colors.info} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('gdrive.title')}</Text>
          <Text style={styles.desc}>{t('gdrive.desc')}</Text>
        </View>
        {session ? <Badge label={t('gdrive.connectedBadge')} tone="success" /> : null}
      </View>

      {session ? (
        <View style={styles.connectedWrap}>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>{t('gdrive.accountLabel')}</Text>
            <Text style={styles.metaValue}>
              {session.email || session.name || t('gdrive.connectedAccountFallback')}
            </Text>
            <Text style={styles.metaSub}>
              {t('gdrive.lastBackupPrefix')}:{' '}
              {session.lastDriveBackupAt
                ? formatDateTime(session.lastDriveBackupAt)
                : t('gdrive.notBackedUpYet')}
            </Text>
          </View>

          <AppButton
            title={t('gdrive.backupNowBtn')}
            loading={busyUpload}
            onPress={() => void handleUploadNow()}
            testID="btn-gdrive-backup"
          />
          <AppButton
            title={t('gdrive.restoreBtn')}
            variant="secondary"
            loading={busyRestore}
            onPress={() => void handleRestoreFromDrive()}
            testID="btn-gdrive-restore"
          />
          <AppButton
            title={t('gdrive.disconnectBtn')}
            variant="ghost"
            compact
            onPress={() => void handleDisconnect()}
          />
        </View>
      ) : configured ? (
        <GoogleOAuthConnectButton
          onSuccess={(token) => void handleTokenReceived(token)}
          onError={(msg) => onFeedback({ tone: 'error', text: msg })}
        />
      ) : (
        <View style={styles.setupBox}>
          <Text style={styles.setupTitle}>{t('gdrive.setupTitle')}</Text>
          <Text style={styles.setupText}>
            {t('gdrive.setupText')}
            {'\n'}• `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`
            {'\n'}• `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
          </Text>
        </View>
      )}
    </AppCard>
  );
}

function GoogleOAuthConnectButton({
  onSuccess,
  onError,
}: {
  onSuccess: (accessToken: string) => void;
  onError: (message: string) => void;
}) {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const cfg = APP_CONFIG.googleDrive;
  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: cfg.webClientId || undefined,
    androidClientId: cfg.androidClientId || undefined,
    iosClientId: cfg.iosClientId || undefined,
    scopes: [...cfg.scopes],
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === 'success' && response.authentication?.accessToken) {
      onSuccess(response.authentication.accessToken);
    } else if (response.type === 'error') {
      onError(response.error?.message || t('gdrive.signInFailed'));
    }
  }, [response]);

  return (
    <AppButton
      title={t('gdrive.connectBtn')}
      variant="secondary"
      disabled={!request}
      onPress={() => void promptAsync()}
      testID="btn-gdrive-connect"
    />
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  card: {
    gap: Spacing.md,
    borderColor: Colors.infoBorder,
    backgroundColor: Colors.infoSurface,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    backgroundColor: Colors.infoSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.h3,
    fontSize: 16,
  },
  desc: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  connectedWrap: {
    gap: Spacing.sm,
  },
  metaBox: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 2,
  },
  metaLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  metaValue: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  metaSub: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  setupBox: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  setupTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
  },
  setupText: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
});
