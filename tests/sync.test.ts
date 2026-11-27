import {
  flushDatabaseQueue,
  resetDatabaseForTests,
  setDatabaseForTests,
  type SQLiteDatabaseLike,
} from '@/database/client';
import { SqliteCustomerRepository, SqliteSyncOutboxRepository } from '@/database/repositories/businessRepositories';
import { SqliteSyncRepository } from '@/database/repositories/syncRepositories';
import { ensureInitialFoundationData } from '@/database/seed';
import { bootstrapApp, resetBootstrapForTests } from '@/services/appBootstrap';
import { setSecureStorageForTests } from '@/services/authService';
import {
  cloudAuthService,
  resetCloudSessionMemoryForTests,
  type FetchLike,
} from '@/services/cloudAuthService';
import { syncNow } from '@/services/syncService';
import { usePrototypeStore } from '@/store/usePrototypeStore';

interface NodeSqliteStatement {
  run(...params: Array<string | number | null>): {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  };
  get(...params: Array<string | number | null>): unknown;
  all(...params: Array<string | number | null>): unknown[];
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
}

const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => NodeSqliteDatabase;
};

function createInMemorySqliteAdapter(): SQLiteDatabaseLike {
  const nativeDb = new DatabaseSync(':memory:');
  return {
    async execAsync(source: string) {
      nativeDb.exec(source);
    },
    async runAsync(source: string, ...params: unknown[]) {
      const stmt = nativeDb.prepare(source);
      const res = stmt.run(...(params as Array<string | number | null>));
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowId: Number(res.lastInsertRowid ?? 0),
      };
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]) {
      const stmt = nativeDb.prepare(source);
      const row = stmt.get(...(params as Array<string | number | null>)) as T | undefined;
      return row ?? null;
    },
    async getAllAsync<T>(source: string, ...params: unknown[]) {
      const stmt = nativeDb.prepare(source);
      return stmt.all(...(params as Array<string | number | null>)) as T[];
    },
    async withTransactionAsync(task: () => Promise<void>) {
      nativeDb.exec('BEGIN');
      try {
        await task();
        nativeDb.exec('COMMIT');
      } catch (error) {
        nativeDb.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/**
 * Lightweight deterministic HTTP mock mirroring the exact Phase 5 backend /api/v1 sync & auth contract
 * so mobile sync + outbox retry + cursor pull can be tested end-to-end without binding sockets.
 */
function createCloudTransportSimulator(): {
  fetchFn: FetchLike;
  pushRemoteEvent: (shopId: string, event: {
    entityType: string;
    entityId: string;
    operationType: 'create' | 'update' | 'archive';
    payload: Record<string, unknown>;
    idempotencyKey: string;
  }) => void;
  setOfflineMode: (offline: boolean) => void;
  getRemoteEvents: () => Array<{ idempotencyKey: string; entityType: string; entityId: string }>;
} {
  let offline = false;
  const seenKeys = new Set<string>();
  const events: Array<{
    cursor: number;
    shopId: string;
    entityType: string;
    entityId: string;
    operationType: 'create' | 'update' | 'archive';
    payload: Record<string, unknown>;
    idempotencyKey: string;
    createdAt: string;
  }> = [];

  const fetchFn: FetchLike = async (url, init) => {
    if (offline) {
      throw new Error('Network request failed');
    }

    const parsedBody = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {};

    if (url.endsWith('/auth/register')) {
      return {
        ok: true,
        status: 201,
        json: async () => ({
          user: { id: 'cloud-user-1', phone: parsedBody.phone },
          accessToken: 'jwt-access-1',
          refreshToken: 'jwt-refresh-1',
        }),
      };
    }

    if (url.endsWith('/shops') && init?.method === 'GET') {
      return { ok: true, status: 200, json: async () => ({ shops: [] }) };
    }

    if (url.endsWith('/shops') && init?.method === 'POST') {
      return {
        ok: true,
        status: 201,
        json: async () => ({ shop: { id: 'cloud-shop-1', name: parsedBody.name } }),
      };
    }

    if (url.includes('/sync/push')) {
      const mutations = (parsedBody.mutations ?? []) as Array<{
        entityType: string;
        entityId: string;
        operationType: 'create' | 'update' | 'archive';
        payload: Record<string, unknown>;
        idempotencyKey: string;
        createdAt?: string;
      }>;
      let accepted = 0;
      let duplicates = 0;
      for (const m of mutations) {
        if (seenKeys.has(m.idempotencyKey)) {
          duplicates += 1;
          continue;
        }
        seenKeys.add(m.idempotencyKey);
        events.push({
          cursor: events.length + 1,
          shopId: 'cloud-shop-1',
          entityType: m.entityType,
          entityId: m.entityId,
          operationType: m.operationType,
          payload: m.payload,
          idempotencyKey: m.idempotencyKey,
          createdAt: m.createdAt ?? new Date().toISOString(),
        });
        accepted += 1;
      }
      return { ok: true, status: 200, json: async () => ({ accepted, duplicates, cursor: events.length }) };
    }

    if (url.includes('/sync/pull')) {
      const match = url.match(/since=(\d+)/);
      const since = match ? Number(match[1]) : 0;
      const delta = events.filter((e) => e.cursor > since);
      return { ok: true, status: 200, json: async () => ({ events: delta, cursor: events.length }) };
    }

    return { ok: false, status: 404, json: async () => ({ error: 'NOT_FOUND' }) };
  };

  return {
    fetchFn,
    pushRemoteEvent(shopId, ev) {
      if (seenKeys.has(ev.idempotencyKey)) return;
      seenKeys.add(ev.idempotencyKey);
      events.push({
        cursor: events.length + 1,
        shopId,
        ...ev,
        createdAt: new Date().toISOString(),
      });
    },
    setOfflineMode(flag: boolean) {
      offline = flag;
    },
    getRemoteEvents: () => events,
  };
}

describe('Phase 6: Offline-First Synchronization Engine', () => {
  beforeEach(() => {
    resetDatabaseForTests();
    resetBootstrapForTests();
    resetCloudSessionMemoryForTests();
    const mem = new Map<string, string>();
    setSecureStorageForTests({
      getItemAsync: async (k) => mem.get(k) ?? null,
      setItemAsync: async (k, v) => {
        mem.set(k, v);
      },
      deleteItemAsync: async (k) => {
        mem.delete(k);
      },
    });
  });

  it('queues offline mutations, preserves outbox on network failure, pushes idempotently, and pulls remote updates', async () => {
    const db = await setDatabaseForTests(createInMemorySqliteAdapter());
    await ensureInitialFoundationData(db);
    await bootstrapApp();

    const cloud = createCloudTransportSimulator();
    const store = usePrototypeStore.getState();

    // 1. Connect cloud account
    const conn = await cloudAuthService.connectAccount({
      mode: 'register',
      phone: '+251911223344',
      password: 'password123',
      shop: store.shop,
      deviceId: store.license.deviceId,
      fetchFn: cloud.fetchFn,
    });
    expect(conn.ok).toBe(true);

    // 2. Record offline mutations (new product + new customer)
    store.upsertProduct({
      categoryId: store.categories[0].id,
      name: 'Offline Sync Sugar',
      buyingPrice: 90,
      sellingPrice: 115,
      unit: 'kg',
      currentStock: 12,
      minimumStock: 3,
    });
    store.addCustomer({ name: 'Offline Sync Customer', phone: '+251933445566' });
    await flushDatabaseQueue();

    const outboxRepo = new SqliteSyncOutboxRepository(db);
    const syncRepo = new SqliteSyncRepository(db);
    expect(await outboxRepo.countPending(store.shop.id)).toBe(2);

    // 3. Simulate offline network failure during sync -> outbox items preserved & retry_count incremented
    cloud.setOfflineMode(true);
    const failedSync = await syncNow({ fetchFn: cloud.fetchFn });
    expect(failedSync.ok).toBe(false);
    expect(await outboxRepo.countPending(store.shop.id)).toBe(2);
    const pendingAfterFail = await syncRepo.listPending(store.shop.id);
    expect(pendingAfterFail[0].retryCount).toBe(1);

    // 4. Restore connectivity & sync -> pushes 2 items and clears pending outbox
    cloud.setOfflineMode(false);
    const firstSync = await syncNow({ fetchFn: cloud.fetchFn });
    expect(firstSync.ok).toBe(true);
    if (firstSync.ok) {
      expect(firstSync.data.pushedAccepted).toBe(2);
      expect(firstSync.data.pendingRemaining).toBe(0);
    }
    expect(await outboxRepo.countPending(store.shop.id)).toBe(0);
    expect(usePrototypeStore.getState().syncStatus).toBe('synced');

    // 5. Simulate another device creating a customer remotely -> pull updates local SQLite
    cloud.pushRemoteEvent('cloud-shop-1', {
      entityType: 'customer',
      entityId: 'remote-cust-99',
      operationType: 'create',
      idempotencyKey: 'remote-cust-99-create',
      payload: {
        name: 'Remote Device Customer',
        phone: '+251944556677',
        createdAt: new Date().toISOString(),
      },
    });

    const secondSync = await syncNow({ fetchFn: cloud.fetchFn });
    expect(secondSync.ok).toBe(true);
    if (secondSync.ok) {
      expect(secondSync.data.pushedAccepted).toBe(0);
      expect(secondSync.data.pulledCount).toBe(1);
    }

    const custRepo = new SqliteCustomerRepository(db);
    const pulledCustomer = await custRepo.getById('remote-cust-99');
    expect(pulledCustomer?.name).toBe('Remote Device Customer');
  });
});
