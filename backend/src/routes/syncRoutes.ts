import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';

import { requireAuth, requireShopMember, type AuthenticatedRequest } from '../middleware/auth';
import type { BackendStore } from '../repositories/types';

/**
 * Blocks cloud sync unless the shop (or authenticated user) has an active paid Premium license.
 */
function requireActivePremiumForSync(store: BackendStore) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    if (req.auth?.role === 'platform_admin') {
      next();
      return;
    }

    const rawShopId = req.params.shopId;
    const shopId = Array.isArray(rawShopId) ? rawShopId[0] : rawShopId;
    if (!shopId) {
      res.status(400).json({ error: 'BAD_REQUEST', message: 'Missing shop identifier.' });
      return;
    }

    const license = await store.getShopLicense(shopId);
    if (license?.status === 'active') {
      next();
      return;
    }

    const user = req.auth?.userId ? await store.findUserById(req.auth.userId) : null;
    if (user?.subscriptionStatus === 'active') {
      next();
      return;
    }

    res.status(403).json({
      error: 'PREMIUM_REQUIRED',
      message: 'Cloud sync requires an active Premium license. Please upgrade to Premium first.',
    });
  };
}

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

  router.post(
    '/:shopId/sync/push',
    requireShopMember(store),
    requireActivePremiumForSync(store),
    async (req, res) => {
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
    }
  );

  router.get(
    '/:shopId/sync/pull',
    requireShopMember(store),
    requireActivePremiumForSync(store),
    async (req, res) => {
      const since = Number(req.query.since ?? 0);
      const safeSince = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0;
      const result = await store.pullSyncEvents(String(req.params.shopId), safeSince);
      res.json(result);
    }
  );

  router.get('/:shopId/sync/status', requireShopMember(store), async (req, res) => {
    const status = await store.getSyncStatus(String(req.params.shopId));
    res.json(status);
  });

  return router;
}
