import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { APP_CONFIG } from '@/constants/config';
import { type Result, err, ok } from '@/utils/errors';

const GDRIVE_SESSION_KEY = 'dsb_gdrive_session';

export interface GoogleDriveSession {
  accessToken: string;
  email?: string;
  name?: string;
  lastDriveBackupAt?: string;
  lastFileId?: string;
}

export interface DriveBackupFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
}

type FetchLike = typeof fetch;

const memoryStore = new Map<string, string>();
let secureAvailable: boolean | null = null;

async function readRaw(): Promise<string | null> {
  if (secureAvailable === null) {
    try {
      secureAvailable =
        typeof SecureStore.isAvailableAsync === 'function'
          ? await SecureStore.isAvailableAsync()
          : false;
    } catch {
      secureAvailable = false;
    }
  }
  if (secureAvailable) {
    return SecureStore.getItemAsync(GDRIVE_SESSION_KEY);
  }
  return memoryStore.get(GDRIVE_SESSION_KEY) ?? null;
}

async function writeRaw(value: string | null): Promise<void> {
  if (secureAvailable) {
    if (value === null) {
      await SecureStore.deleteItemAsync(GDRIVE_SESSION_KEY);
    } else {
      await SecureStore.setItemAsync(GDRIVE_SESSION_KEY, value);
    }
    return;
  }
  if (value === null) {
    memoryStore.delete(GDRIVE_SESSION_KEY);
  } else {
    memoryStore.set(GDRIVE_SESSION_KEY, value);
  }
}

export function resetGoogleDriveSessionForTests(): void {
  memoryStore.clear();
  secureAvailable = false;
}

export function isGoogleDriveConfigured(platform: string = Platform.OS): boolean {
  const cfg = APP_CONFIG.googleDrive;
  if (platform === 'android') return Boolean(cfg.androidClientId.trim());
  if (platform === 'ios') return Boolean(cfg.iosClientId.trim());
  return Boolean(cfg.webClientId.trim());
}

export const googleDriveBackupService = {
  async getSession(): Promise<GoogleDriveSession | null> {
    const raw = await readRaw();
    if (!raw) return null;
    try {
      return JSON.parse(raw) as GoogleDriveSession;
    } catch {
      return null;
    }
  },

  async saveSession(session: GoogleDriveSession): Promise<void> {
    await writeRaw(JSON.stringify(session));
  },

  async clearSession(): Promise<void> {
    await writeRaw(null);
  },

  async fetchUserProfile(
    accessToken: string,
    fetchFn: FetchLike = fetch
  ): Promise<{ email?: string; name?: string }> {
    try {
      const res = await fetchFn('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return {};
      const body = (await res.json()) as { email?: string; name?: string };
      return { email: body.email, name: body.name };
    } catch {
      return {};
    }
  },

  async findLatestBackup(
    accessToken: string,
    fetchFn: FetchLike = fetch
  ): Promise<Result<DriveBackupFileMeta | null>> {
    try {
      const fileName = APP_CONFIG.googleDrive.backupFileName;
      const q = encodeURIComponent(`name='${fileName}' and trashed=false`);
      const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime%20desc&pageSize=1`;
      const res = await fetchFn(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (res.status === 401) {
        await this.clearSession();
        return err('UNAUTHORIZED', 'Google session expired. Please reconnect your Google account.');
      }
      if (!res.ok) {
        return err('UNKNOWN_ERROR', `Failed to check Google Drive (${res.status}).`);
      }

      const body = (await res.json()) as { files?: DriveBackupFileMeta[] };
      return ok(body.files?.[0] ?? null);
    } catch (error) {
      return err('UNKNOWN_ERROR', 'Network error while checking Google Drive.', error);
    }
  },

  async uploadBackup(
    accessToken: string,
    jsonContent: string,
    fetchFn: FetchLike = fetch
  ): Promise<Result<DriveBackupFileMeta>> {
    try {
      const existingRes = await this.findLatestBackup(accessToken, fetchFn);
      if (!existingRes.ok) {
        return existingRes;
      }

      const existing = existingRes.data;
      const boundary = `dsb_drive_boundary_${Date.now()}`;
      const metadata = existing
        ? { name: APP_CONFIG.googleDrive.backupFileName }
        : {
            name: APP_CONFIG.googleDrive.backupFileName,
            parents: ['appDataFolder'],
          };

      const multipartBody = [
        `--${boundary}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        JSON.stringify(metadata),
        `--${boundary}`,
        'Content-Type: application/json',
        '',
        jsonContent,
        `--${boundary}--`,
      ].join('\r\n');

      const uploadUrl = existing
        ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,name,modifiedTime,size`
        : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size';

      const res = await fetchFn(uploadUrl, {
        method: existing ? 'PATCH' : 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      });

      if (res.status === 401) {
        await this.clearSession();
        return err('UNAUTHORIZED', 'Google session expired. Please reconnect your Google account.');
      }
      if (!res.ok) {
        return err('UNKNOWN_ERROR', `Google Drive upload failed (${res.status}).`);
      }

      const fileMeta = (await res.json()) as DriveBackupFileMeta;
      const current = await this.getSession();
      if (current) {
        await this.saveSession({
          ...current,
          lastDriveBackupAt: fileMeta.modifiedTime ?? new Date().toISOString(),
          lastFileId: fileMeta.id,
        });
      }
      return ok(fileMeta);
    } catch (error) {
      return err('UNKNOWN_ERROR', 'Network error while uploading to Google Drive.', error);
    }
  },

  async downloadLatestBackup(
    accessToken: string,
    fetchFn: FetchLike = fetch
  ): Promise<Result<{ meta: DriveBackupFileMeta; content: string }>> {
    try {
      const found = await this.findLatestBackup(accessToken, fetchFn);
      if (!found.ok) return found;
      if (!found.data) {
        return err('NOT_FOUND', 'No backup file found in your Google Drive yet.');
      }

      const meta = found.data;
      const res = await fetchFn(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.id)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      if (res.status === 401) {
        await this.clearSession();
        return err('UNAUTHORIZED', 'Google session expired. Please reconnect your Google account.');
      }
      if (!res.ok) {
        return err('UNKNOWN_ERROR', `Failed to download Google Drive backup (${res.status}).`);
      }

      const content = await res.text();
      return ok({ meta, content });
    } catch (error) {
      return err('UNKNOWN_ERROR', 'Network error while downloading Google Drive backup.', error);
    }
  },
};
