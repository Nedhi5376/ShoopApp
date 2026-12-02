import { APP_CONFIG } from '@/constants/config';
import { cloudAuthService, type CloudSession, type FetchLike } from '@/services/cloudAuthService';
import { type Result, err, ok } from '@/utils/errors';

const BACKUP_ENTITY_TYPE = 'backup_snapshot';

interface CloudSyncEvent {
  entityType: string;
  payload?: Record<string, unknown>;
  createdAt?: string;
}

async function refreshAccessToken(
  session: CloudSession,
  baseUrl: string,
  fetchImpl: FetchLike
): Promise<CloudSession | null> {
  try {
    const res = await fetchImpl(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { accessToken?: string; refreshToken?: string };
    if (!body.accessToken || !body.refreshToken) return null;
    const updated: CloudSession = {
      ...session,
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
    };
    await cloudAuthService.saveSession(updated);
    return updated;
  } catch {
    return null;
  }
}

async function fetchWithRefresh(
  session: CloudSession,
  baseUrl: string,
  fetchImpl: FetchLike,
  makeRequest: (token: string) => Promise<Awaited<ReturnType<FetchLike>>>
): Promise<{
  res: Awaited<ReturnType<FetchLike>>;
  session: CloudSession;
}> {
  let activeSession = session;
  let res = await makeRequest(activeSession.accessToken);
  if (res.status === 401) {
    const refreshed = await refreshAccessToken(activeSession, baseUrl, fetchImpl);
    if (refreshed) {
      activeSession = refreshed;
      res = await makeRequest(activeSession.accessToken);
    }
  }
  return { res, session: activeSession };
}

/**
 * Uploads a full checksummed shop backup snapshot to the user's cloud shop.
 */
export async function uploadCloudBackup(
  session: CloudSession,
  backupJson: string,
  deviceId: string,
  options?: { baseUrl?: string; fetchFn?: FetchLike }
): Promise<Result<{ backedUpAt: string }>> {
  const baseUrl = options?.baseUrl ?? APP_CONFIG.api.baseUrl;
  const fetchImpl: FetchLike = options?.fetchFn ?? (fetch as unknown as FetchLike);

  let envelope: Record<string, unknown>;
  try {
    envelope = JSON.parse(backupJson) as Record<string, unknown>;
  } catch (error) {
    return err('VALIDATION_ERROR', 'Invalid backup snapshot format.', error);
  }

  const now = new Date().toISOString();
  const idempotencyKey = `backup_${Date.now()}_${deviceId || 'device'}`;

  try {
    const { res } = await fetchWithRefresh(session, baseUrl, fetchImpl, (token) =>
      fetchImpl(`${baseUrl}/shops/${encodeURIComponent(session.cloudShopId)}/sync/push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          deviceId: deviceId || 'device',
          mutations: [
            {
              entityType: BACKUP_ENTITY_TYPE,
              entityId: session.cloudShopId,
              operationType: 'create',
              payload: { envelope },
              idempotencyKey,
              createdAt: now,
            },
          ],
        }),
      })
    );

    if (res.status === 401) {
      await cloudAuthService.clearSession();
      return err('UNAUTHORIZED', 'Session expired. Please log in again.');
    }

    if (!res.ok) {
      return err('DATABASE_ERROR', `Cloud backup failed (HTTP ${res.status}).`);
    }

    return ok({ backedUpAt: now });
  } catch (error) {
    return err('UNKNOWN_ERROR', 'Unable to reach cloud server. Check your internet connection.', error);
  }
}

/**
 * Downloads the latest shop backup snapshot stored in the user's cloud shop.
 */
export async function downloadLatestCloudBackup(
  session: CloudSession,
  options?: { baseUrl?: string; fetchFn?: FetchLike }
): Promise<Result<{ json: string; backedUpAt: string }>> {
  const baseUrl = options?.baseUrl ?? APP_CONFIG.api.baseUrl;
  const fetchImpl: FetchLike = options?.fetchFn ?? (fetch as unknown as FetchLike);

  try {
    const { res } = await fetchWithRefresh(session, baseUrl, fetchImpl, (token) =>
      fetchImpl(`${baseUrl}/shops/${encodeURIComponent(session.cloudShopId)}/sync/pull?since=0`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      })
    );

    if (res.status === 401) {
      await cloudAuthService.clearSession();
      return err('UNAUTHORIZED', 'Session expired. Please log in again.');
    }

    if (!res.ok) {
      return err('DATABASE_ERROR', `Could not fetch cloud backup (HTTP ${res.status}).`);
    }

    const body = (await res.json()) as { events?: CloudSyncEvent[] };
    const events = Array.isArray(body.events) ? body.events : [];

    // Events are ordered oldest -> newest; pick the latest backup_snapshot
    let latestEvent: CloudSyncEvent | null = null;
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i];
      if (ev.entityType === BACKUP_ENTITY_TYPE && ev.payload && typeof ev.payload.envelope === 'object') {
        latestEvent = ev;
        break;
      }
    }

    if (!latestEvent || !latestEvent.payload?.envelope) {
      return err('NOT_FOUND', 'No cloud backup found for this account yet.');
    }

    const json = JSON.stringify(latestEvent.payload.envelope);
    const backedUpAt = latestEvent.createdAt ?? new Date().toISOString();
    return ok({ json, backedUpAt });
  } catch (error) {
    return err('UNKNOWN_ERROR', 'Unable to reach cloud server. Check your internet connection.', error);
  }
}
