import type { SQLiteDatabaseLike } from '@/database/client';
import { generateId } from '@/utils/crypto';
import { AppError } from '@/utils/errors';

export interface OutboxMutationRow {
  id: string;
  shopId: string;
  entityType: string;
  entityId: string;
  operationType: 'create' | 'update' | 'archive';
  payload: Record<string, unknown>;
  idempotencyKey: string;
  createdAt: string;
  syncStatus: string;
  retryCount: number;
}

export interface SyncMetadataRecord {
  id: string;
  shopId: string;
  lastSyncAt: string | null;
  lastServerCursor: number;
  deviceId: string;
  updatedAt: string;
}

export interface PulledSyncEvent {
  cursor: number;
  shopId: string;
  entityType: string;
  entityId: string;
  operationType: 'create' | 'update' | 'archive';
  payload: Record<string, unknown>;
  idempotencyKey: string;
  createdAt: string;
}

interface RawOutboxRow {
  id: string;
  shop_id: string;
  entity_type: string;
  entity_id: string;
  operation_type: string;
  payload: string;
  idempotency_key: string;
  created_at: string;
  sync_status: string;
  retry_count: number;
}

interface RawMetadataRow {
  id: string;
  shop_id: string;
  last_sync_at: string | null;
  last_server_cursor: string | null;
  device_id: string;
  updated_at: string;
}

/**
 * Manages local SQLite sync_outbox queue, sync_metadata cursor, and idempotent remote event application.
 */
export class SqliteSyncRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listPending(shopId: string, limit = 100): Promise<OutboxMutationRow[]> {
    try {
      const rows = await this.db.getAllAsync<RawOutboxRow>(
        `SELECT id, shop_id, entity_type, entity_id, operation_type, payload, idempotency_key, created_at, sync_status, retry_count
         FROM sync_outbox
         WHERE shop_id = ? AND sync_status = 'pending'
         ORDER BY created_at ASC
         LIMIT ?`,
        shopId,
        limit
      );
      return rows.map((r) => ({
        id: r.id,
        shopId: r.shop_id,
        entityType: r.entity_type,
        entityId: r.entity_id,
        operationType: r.operation_type as OutboxMutationRow['operationType'],
        payload: JSON.parse(r.payload) as Record<string, unknown>,
        idempotencyKey: r.idempotency_key,
        createdAt: r.created_at,
        syncStatus: r.sync_status,
        retryCount: r.retry_count,
      }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to read pending sync outbox.', error);
    }
  }

  async markSynced(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      await this.db.withTransactionAsync(async () => {
        for (const id of ids) {
          await this.db.runAsync(
            "UPDATE sync_outbox SET sync_status = 'synced' WHERE id = ?",
            id
          );
        }
      });
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to mark outbox items as synced.', error);
    }
  }

  async incrementRetryCount(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      await this.db.withTransactionAsync(async () => {
        for (const id of ids) {
          await this.db.runAsync(
            'UPDATE sync_outbox SET retry_count = retry_count + 1 WHERE id = ?',
            id
          );
        }
      });
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to increment outbox retry count.', error);
    }
  }

  async getMetadata(shopId: string, fallbackDeviceId = 'ANDROID-LOCAL'): Promise<SyncMetadataRecord> {
    try {
      const row = await this.db.getFirstAsync<RawMetadataRow>(
        'SELECT id, shop_id, last_sync_at, last_server_cursor, device_id, updated_at FROM sync_metadata WHERE shop_id = ? LIMIT 1',
        shopId
      );
      if (!row) {
        return {
          id: generateId(),
          shopId,
          lastSyncAt: null,
          lastServerCursor: 0,
          deviceId: fallbackDeviceId,
          updatedAt: new Date().toISOString(),
        };
      }
      return {
        id: row.id,
        shopId: row.shop_id,
        lastSyncAt: row.last_sync_at,
        lastServerCursor: Number(row.last_server_cursor ?? 0),
        deviceId: row.device_id,
        updatedAt: row.updated_at,
      };
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to read sync metadata.', error);
    }
  }

  async upsertMetadata(meta: {
    shopId: string;
    lastSyncAt: string;
    lastServerCursor: number;
    deviceId: string;
  }): Promise<void> {
    try {
      const now = new Date().toISOString();
      await this.db.runAsync(
        `INSERT INTO sync_metadata (id, shop_id, last_sync_at, last_server_cursor, device_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(shop_id) DO UPDATE SET
           last_sync_at = excluded.last_sync_at,
           last_server_cursor = excluded.last_server_cursor,
           device_id = excluded.device_id,
           updated_at = excluded.updated_at`,
        generateId(),
        meta.shopId,
        meta.lastSyncAt,
        String(meta.lastServerCursor),
        meta.deviceId,
        now
      );
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to update sync metadata.', error);
    }
  }

  /**
   * Applies remote delta events idempotently into local SQLite tables without re-queuing them in sync_outbox.
   */
  async applyPulledEvents(localShopId: string, events: PulledSyncEvent[]): Promise<number> {
    if (events.length === 0) return 0;
    try {
      let applied = 0;
      await this.db.withTransactionAsync(async () => {
        for (const ev of events) {
          const p = ev.payload;
          if (ev.entityType === 'customer' && typeof p.name === 'string') {
            await this.db.runAsync(
              `INSERT INTO customers (id, shop_id, name, phone, address, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 name = excluded.name,
                 phone = excluded.phone,
                 address = excluded.address,
                 notes = excluded.notes,
                 updated_at = excluded.updated_at`,
              ev.entityId,
              localShopId,
              p.name,
              typeof p.phone === 'string' ? p.phone : null,
              typeof p.address === 'string' ? p.address : null,
              typeof p.notes === 'string' ? p.notes : null,
              String(p.createdAt ?? ev.createdAt),
              ev.createdAt
            );
            applied += 1;
          } else if (ev.entityType === 'supplier' && typeof p.name === 'string') {
            await this.db.runAsync(
              `INSERT INTO suppliers (id, shop_id, name, phone, address, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 name = excluded.name,
                 phone = excluded.phone,
                 address = excluded.address,
                 notes = excluded.notes,
                 updated_at = excluded.updated_at`,
              ev.entityId,
              localShopId,
              p.name,
              typeof p.phone === 'string' ? p.phone : null,
              typeof p.address === 'string' ? p.address : null,
              typeof p.notes === 'string' ? p.notes : null,
              String(p.createdAt ?? ev.createdAt),
              ev.createdAt
            );
            applied += 1;
          } else if (ev.entityType === 'product' && typeof p.name === 'string') {
            const catRow = await this.db.getFirstAsync<{ id: string }>(
              'SELECT id FROM categories WHERE shop_id = ? LIMIT 1',
              localShopId
            );
            const fallbackCatId = catRow?.id;
            const requestedCatId = typeof p.categoryId === 'string' ? p.categoryId : fallbackCatId;
            if (requestedCatId) {
              const catExists = await this.db.getFirstAsync<{ id: string }>(
                'SELECT id FROM categories WHERE id = ? LIMIT 1',
                requestedCatId
              );
              const targetCatId = catExists ? requestedCatId : fallbackCatId;
              if (targetCatId) {
                await this.db.runAsync(
                  `INSERT INTO products (
                    id, shop_id, category_id, name, description, buying_price, selling_price,
                    unit, current_stock, minimum_stock, barcode, is_active, created_at, updated_at
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    buying_price = excluded.buying_price,
                    selling_price = excluded.selling_price,
                    current_stock = excluded.current_stock,
                    is_active = excluded.is_active,
                    updated_at = excluded.updated_at`,
                  ev.entityId,
                  localShopId,
                  targetCatId,
                  p.name,
                  typeof p.description === 'string' ? p.description : null,
                  Number(p.buyingPrice ?? 0),
                  Number(p.sellingPrice ?? 0),
                  String(p.unit ?? 'pcs'),
                  Number(p.currentStock ?? 0),
                  Number(p.minimumStock ?? 0),
                  typeof p.barcode === 'string' ? p.barcode : null,
                  ev.operationType === 'archive' ? 0 : p.isActive === false ? 0 : 1,
                  String(p.createdAt ?? ev.createdAt),
                  String(p.updatedAt ?? ev.createdAt)
                );
                applied += 1;
              }
            }
          }
        }
      });
      return applied;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to apply pulled sync events.', error);
    }
  }
}
