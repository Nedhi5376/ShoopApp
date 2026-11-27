import { Router } from 'express';
import { z } from 'zod';

import { backendConfig } from '../config';
import { requirePlatformAdmin, type AuthenticatedRequest } from '../middleware/auth';
import type { BackendStore } from '../repositories/types';
import { generateActivationCode, hashCode } from '../utils/auth';

const generateCodesSchema = z.object({
  count: z.number().int().min(1).max(100).default(1),
  feeAmount: z.number().min(0).default(backendConfig.defaultLicenseFee),
  currency: z.string().min(1).default(backendConfig.defaultCurrency),
  notes: z.string().optional(),
});

const updateShopLicenseSchema = z.object({
  status: z.enum(['trial', 'free_basic', 'active']),
  trialDays: z.number().int().min(1).max(365).optional(),
});

/**
 * App Owner / Platform Admin routes (/api/v1/admin/*).
 * Completely separate from shop owner accounts: manages activation codes, shop licenses, and SaaS metrics.
 */
export function createAdminRouter(store: BackendStore): Router {
  const router = Router();
  router.use(requirePlatformAdmin);

  router.get('/overview', async (_req, res) => {
    const overview = await store.getAdminOverview();
    res.json({ overview });
  });

  router.post('/licenses/generate', async (req: AuthenticatedRequest, res) => {
    const parsed = generateCodesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const rawCodes: string[] = [];
    const entries = Array.from({ length: parsed.data.count }, () => {
      const raw = generateActivationCode();
      rawCodes.push(raw);
      return {
        codeHash: hashCode(raw),
        codeHint: `${raw.slice(0, 8)}****`,
      };
    });

    const records = await store.createActivationCodes({
      codes: entries,
      feeAmount: parsed.data.feeAmount,
      currency: parsed.data.currency,
      issuedByAdminId: req.auth?.userId,
      notes: parsed.data.notes,
    });

    // Plaintext codes are returned ONCE at issuance time so the App Owner can share them with paying shopkeepers.
    res.status(201).json({
      codes: records.map((rec, i) => ({
        id: rec.id,
        activationCode: rawCodes[i],
        codeHint: rec.codeHint,
        feeAmount: rec.feeAmount,
        currency: rec.currency,
        status: rec.status,
        createdAt: rec.createdAt,
      })),
    });
  });

  router.get('/licenses', async (req, res) => {
    const rawStatus = req.query.status;
    const status =
      rawStatus === 'unused' || rawStatus === 'redeemed' || rawStatus === 'revoked'
        ? rawStatus
        : undefined;
    const codes = await store.listActivationCodes(status);
    res.json({ codes });
  });

  router.post('/shops/:shopId/license', async (req, res) => {
    const parsed = updateShopLicenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const updated = await store.adminUpdateShopLicense(
      String(req.params.shopId),
      parsed.data
    );
    if (!updated) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Shop not found.' });
      return;
    }
    res.json({ license: updated });
  });

  return router;
}
