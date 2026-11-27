import { Router } from 'express';
import { z } from 'zod';

import { requireAuth, requireShopMember } from '../middleware/auth';
import type { BackendStore } from '../repositories/types';

const pushSchema = z.object({
  deviceId: z.string().min(1),
  mutations: z
    .array(
      z.object({
        entityType: z.string().min(1),
        entityId: z.string().min(1),
        operationType: z.enum(['create', 'update', 'archive']),
        payload: z.record(z.unknown()),
        idempotencyKey: z.string().min(1),
        createdAt: z.string().optional(),
      })
    )
    .max(500),
});

export function createSyncRouter(store: BackendStore): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/:shopId/sync/push', requireShopMember(store), async (req, res) => {
    const parsed = pushSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const result = await store.pushSyncBatch(
      String(req.params.shopId),
      parsed.data.deviceId,
      parsed.data.mutations
    );
    res.json(result);
  });

  router.get('/:shopId/sync/pull', requireShopMember(store), async (req, res) => {
    const since = Number(req.query.since ?? 0);
    const safeSince = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0;
    const result = await store.pullSyncEvents(String(req.params.shopId), safeSince);
    res.json(result);
  });

  router.get('/:shopId/sync/status', requireShopMember(store), async (req, res) => {
    const status = await store.getSyncStatus(String(req.params.shopId));
    res.json(status);
  });

  return router;
}
