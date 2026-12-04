import { APP_CONFIG } from '@/constants/config';
import { enqueueDatabaseTask, getDatabase, isDatabaseInitialized } from '@/database/client';
import {
  SqliteCustomerRepository,
  SqliteProductRepository,
  SqliteSupplierRepository,
  SqliteSyncOutboxRepository,
} from '@/database/repositories/businessRepositories';
import {
  SqliteSyncRepository,
  type PulledSyncEvent,
} from '@/database/repositories/syncRepositories';
import { cloudAuthService, type FetchLike } from '@/services/cloudAuthService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { type Result, err, ok } from '@/utils/errors';

export interface SyncRunResult {
  pushedAccepted: number;
  pushedDuplicates: number;
  pulledCount: number;
  pendingRemaining: number;
  lastSyncAt: string;
}

/**
 * Executes an idempotent offline-first sync cycle:
 * 1) Push pending local sync_outbox mutations in FIFO batches.
 * 2) Pull remote delta events since lastServerCursor and apply into SQLite.
 * 3) Refresh UI sync status & collections without ever losing unsynced records on failure.
 */
export async function syncNow(options?: {
  baseUrl?: string;
  fetchFn?: FetchLike;
}): Promise<Result<SyncRunResult>> {
  if (!isDatabaseInitialized()) {
    return err('DATABASE_ERROR', 'Local database is not initialized.');
  }

  const session = await cloudAuthService.getSession();
  if (!session) {
    return err('UNAUTHORIZED', 'Connect a cloud phone account before syncing.');
  }

  let activeSession = session;
  const baseUrl = options?.baseUrl ?? APP_CONFIG.api.baseUrl;
  const fetchImpl: FetchLike = options?.fetchFn ?? (fetch as unknown as FetchLike);
  const storeState = usePrototypeStore.getState();
  const localShopId = storeState.shop.id;
  const deviceId = storeState.license.deviceId;

  const fetchWithRefresh = async (
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: string }
  ): Promise<Awaited<ReturnType<FetchLike>>> => {
    const res = await fetchImpl(url, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${activeSession.accessToken}`,
      },
    });
    if (res.status !== 401) {
      return res;
    }
    const refreshed = await cloudAuthService.refreshSession(activeSession, baseUrl, fetchImpl);
    if (!refreshed) {
      return res;
    }
    activeSession = refreshed;
    return fetchImpl(url, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${activeSession.accessToken}`,
      },
    });
  };

  storeState.setSyncStatus('syncing');

  try {
    return await enqueueDatabaseTask(async () => {
      const db = await getDatabase();
      const syncRepo = new SqliteSyncRepository(db);
      const outboxRepo = new SqliteSyncOutboxRepository(db);

      const pending = await syncRepo.listPending(localShopId, 100);
      let pushedAccepted = 0;
      let pushedDuplicates = 0;

      if (pending.length > 0) {
        let pushRes: Awaited<ReturnType<FetchLike>>;
        try {
          pushRes = await fetchWithRefresh(`${baseUrl}/shops/${activeSession.cloudShopId}/sync/push`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              deviceId,
              mutations: pending.map((m) => ({
                entityType: m.entityType,
                entityId: m.entityId,
                operationType: m.operationType,
                payload: m.payload,
                idempotencyKey: m.idempotencyKey,
                createdAt: m.createdAt,
              })),
            }),
          });
        } catch (netError) {
          await syncRepo.incrementRetryCount(pending.map((p) => p.id));
          usePrototypeStore.getState().setSyncStatus('error');
          return err('UNKNOWN_ERROR', 'Offline or network unreachable during sync.', netError);
        }

        if (!pushRes.ok) {
          await syncRepo.incrementRetryCount(pending.map((p) => p.id));
          usePrototypeStore.getState().setSyncStatus('error');
          return err('UNKNOWN_ERROR', `Cloud sync push failed with status ${pushRes.status}.`);
        }

        const pushBody = (await pushRes.json()) as { accepted?: number; duplicates?: number };
        pushedAccepted = Number(pushBody.accepted ?? 0);
        pushedDuplicates = Number(pushBody.duplicates ?? 0);
        await syncRepo.markSynced(pending.map((p) => p.id));
      }

      const meta = await syncRepo.getMetadata(localShopId, deviceId);
      const pullRes = await fetchWithRefresh(
        `${baseUrl}/shops/${activeSession.cloudShopId}/sync/pull?since=${meta.lastServerCursor}`,
        { method: 'GET' }
      );

      if (!pullRes.ok) {
        usePrototypeStore.getState().setSyncStatus('error');
        return err('UNKNOWN_ERROR', `Cloud sync pull failed with status ${pullRes.status}.`);
      }

      const pullBody = (await pullRes.json()) as {
        events?: PulledSyncEvent[];
        cursor?: number;
      };
      const events = Array.isArray(pullBody.events) ? pullBody.events : [];
      const nextCursor = Number(pullBody.cursor ?? meta.lastServerCursor);

      // Avoid re-applying mutations originated by this same device that are already in local SQLite
      const appliedCount = await syncRepo.applyPulledEvents(localShopId, events);
      const now = new Date().toISOString();
      await syncRepo.upsertMetadata({
        shopId: localShopId,
        lastSyncAt: now,
        lastServerCursor: nextCursor,
        deviceId,
      });

      const [pendingRemaining, products, customers, suppliers] = await Promise.all([
        outboxRepo.countPending(localShopId),
        new SqliteProductRepository(db).listByShop(localShopId, true),
        new SqliteCustomerRepository(db).listByShop(localShopId),
        new SqliteSupplierRepository(db).listByShop(localShopId),
      ]);

      usePrototypeStore.getState().applySyncSnapshot({
        products,
        customers,
        suppliers,
        pendingSyncCount: pendingRemaining,
        lastSyncAt: now,
        syncStatus: 'synced',
      });

      return ok({
        pushedAccepted,
        pushedDuplicates,
        pulledCount: appliedCount,
        pendingRemaining,
        lastSyncAt: now,
      });
    });
  } catch (error) {
    usePrototypeStore.getState().setSyncStatus('error');
    return err('UNKNOWN_ERROR', 'Offline or network unreachable during sync.', error);
  }
}
