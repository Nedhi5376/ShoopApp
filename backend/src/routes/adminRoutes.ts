import { Router } from 'express';
import { z } from 'zod';

import { backendConfig } from '../config';
import { requirePlatformAdmin, type AuthenticatedRequest } from '../middleware/auth';
import type { BackendStore } from '../repositories/types';
import { resolvePremiumPricing } from '../services/pricingPolicy';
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

const reviewPaymentSchema = z.object({
  adminNote: z.string().trim().optional(),
  reason: z.string().trim().optional(),
});

const updateUserSchema = z.object({
  isActive: z.boolean().optional(),
  subscriptionStatus: z.enum(['trial', 'free_basic', 'active']).optional(),
});

const updatePaymentAccountSchema = z.object({
  displayName: z.string().trim().min(2).optional(),
  accountType: z.enum(['Bank Transfer', 'Mobile Money']).optional(),
  accountNumber: z.string().trim().min(4).optional(),
  accountName: z.string().trim().min(2).optional(),
  isActive: z.boolean().optional(),
});

const updateSettingsSchema = z.object({
  subscriptionFee: z.number().min(0).optional(),
  earlyAdopterPrice: z.number().min(0).optional(),
  earlyAdopterLimit: z.number().int().min(0).max(1000000).optional(),
  earlyAdopterEnabled: z.boolean().optional(),
  standardPrice: z.number().min(0).optional(),
  currency: z.string().trim().min(1).optional(),
  trialDays: z.number().int().min(0).max(365).optional(),
  freeUseLimit: z.number().int().min(0).max(10000).optional(),
  maxFreeProducts: z.number().int().min(0).max(100000).optional(),
  maxFreeCustomers: z.number().int().min(0).max(100000).optional(),
  supportPhone: z.string().trim().optional(),
  supportEmail: z.string().trim().optional(),
  announcementText: z.string().optional(),
});

/**
 * App Owner / Platform Admin routes (/api/admin/* and /api/v1/admin/*).
 * Completely separate from shop owner accounts: manages activation codes, manual payments, users, and SaaS metrics.
 */
export function createAdminRouter(store: BackendStore): Router {
  const router = Router();
  router.use(requirePlatformAdmin);

  router.get('/overview', async (_req, res) => {
    const overview = await store.getAdminOverview();
    res.json({ overview });
  });

  router.get('/stats', async (_req, res) => {
    const [stats, overview] = await Promise.all([
      store.getAdminDashboardStats(),
      store.getAdminOverview(),
    ]);
    res.json({ ...stats, overview });
  });

  router.get('/payments', async (req, res) => {
    const rawStatus = req.query.status;
    const rawMethod = req.query.paymentMethod;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const status =
      rawStatus === 'pending' || rawStatus === 'approved' || rawStatus === 'rejected'
        ? rawStatus
        : undefined;
    const paymentMethod =
      rawMethod === 'CBE' ||
      rawMethod === 'Telebirr' ||
      rawMethod === 'E-Birr' ||
      rawMethod === 'Coopebirr'
        ? rawMethod
        : undefined;

    const payments = await store.listAdminPayments({ status, paymentMethod, search });
    res.json({ payments });
  });

  router.patch('/payments/:id/approve', async (req: AuthenticatedRequest, res) => {
    const parsed = reviewPaymentSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const result = await store.approvePaymentSubmission(
      String(req.params.id),
      req.auth?.userId ?? 'platform-admin',
      parsed.data.adminNote
    );
    if (!result) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Payment submission not found.' });
      return;
    }
    if ('error' in result) {
      res.status(409).json({ error: result.error, message: result.message });
      return;
    }

    res.json({
      payment: result.payment,
      user: {
        id: result.user.id,
        fullName: result.user.fullName ?? '',
        phone: result.user.phone,
        email: result.user.email,
        subscriptionStatus: result.user.subscriptionStatus ?? 'active',
        isActive: result.user.isActive ?? true,
      },
      license: result.license,
    });
  });

  router.patch('/payments/:id/reject', async (req: AuthenticatedRequest, res) => {
    const parsed = reviewPaymentSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const note = parsed.data.adminNote ?? parsed.data.reason;
    const payment = await store.rejectPaymentSubmission(
      String(req.params.id),
      req.auth?.userId ?? 'platform-admin',
      note
    );
    if (!payment) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Payment submission not found.' });
      return;
    }

    res.json({ payment });
  });

  router.get('/users', async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const rawStatus = req.query.status;
    const status =
      rawStatus === 'active' ||
      rawStatus === 'inactive' ||
      rawStatus === 'paid' ||
      rawStatus === 'trial' ||
      rawStatus === 'free_basic' ||
      rawStatus === 'all'
        ? rawStatus
        : undefined;

    const users = await store.listAdminUsers({ search, status });
    res.json({ users });
  });

  router.patch('/users/:id', async (req, res) => {
    const parsed = updateUserSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const user = await store.adminUpdateUser(String(req.params.id), parsed.data);
    if (!user) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'User not found.' });
      return;
    }
    res.json({ user });
  });

  router.get('/payment-accounts', async (_req, res) => {
    const accounts = await store.listPaymentAccounts();
    res.json({ accounts });
  });

  router.patch('/payment-accounts/:providerKey', async (req, res) => {
    const providerKey = String(req.params.providerKey);
    if (
      providerKey !== 'CBE' &&
      providerKey !== 'Telebirr' &&
      providerKey !== 'E-Birr' &&
      providerKey !== 'Coopebirr'
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Invalid payment provider.' });
      return;
    }

    const parsed = updatePaymentAccountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const account = await store.updatePaymentAccount(providerKey, parsed.data);
    if (!account) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Payment account not found.' });
      return;
    }
    res.json({ account });
  });

  router.get('/settings', async (_req, res) => {
    const [settings, qualifyingCount] = await Promise.all([
      store.getAppSettings(),
      store.getQualifyingPaidLicenseCount(),
    ]);
    const pricing = resolvePremiumPricing(settings, qualifyingCount);
    res.json({ settings, pricing });
  });

  router.put('/settings', async (req, res) => {
    const parsed = updateSettingsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const updates = { ...parsed.data };
    const [currentSettings, qualifyingCount] = await Promise.all([
      store.getAppSettings(),
      store.getQualifyingPaidLicenseCount(),
    ]);
    const currentPricing = resolvePremiumPricing(currentSettings, qualifyingCount);
    // Keep legacy subscriptionFee aligned when callers pass only subscriptionFee
    if (
      updates.subscriptionFee !== undefined &&
      updates.earlyAdopterPrice === undefined &&
      updates.standardPrice === undefined
    ) {
      if (currentPricing.currentTier === 'EARLY_ADOPTER') {
        updates.earlyAdopterPrice = updates.subscriptionFee;
      } else {
        updates.standardPrice = updates.subscriptionFee;
      }
    }
    const settings = await store.updateAppSettings(updates);
    const pricing = resolvePremiumPricing(settings, qualifyingCount);
    res.json({ settings, pricing });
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

  router.post('/shops/:shopId/license/revoke', async (req: AuthenticatedRequest, res) => {
    const parsed = z.object({ notes: z.string().trim().min(1) }).safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'A reason (notes) is required to revoke a license.',
      });
      return;
    }
    const license = await store.revokeShopLicense(
      String(req.params.shopId),
      req.auth?.userId ?? 'platform-admin',
      parsed.data.notes
    );
    if (!license) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Shop license not found.' });
      return;
    }
    res.json({ license });
  });

  router.post('/shops/:shopId/license/refund', async (req: AuthenticatedRequest, res) => {
    const parsed = z.object({ notes: z.string().trim().min(1) }).safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'A reason (notes) is required to refund a license.',
      });
      return;
    }
    const result = await store.refundShopLicense(
      String(req.params.shopId),
      req.auth?.userId ?? 'platform-admin',
      parsed.data.notes
    );
    if (!result) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Shop license not found.' });
      return;
    }
    res.json(result);
  });

  router.post('/shops/:shopId/license/restore', async (req: AuthenticatedRequest, res) => {
    const parsed = z.object({ notes: z.string().trim().optional() }).safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const license = await store.restoreShopLicense(
      String(req.params.shopId),
      req.auth?.userId ?? 'platform-admin',
      parsed.data.notes
    );
    if (!license) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Shop license not found.' });
      return;
    }
    res.json({ license });
  });

  router.post('/shops/:shopId/license/transfer-device', async (req: AuthenticatedRequest, res) => {
    const parsed = z
      .object({
        newDeviceFingerprint: z.string().trim().min(3),
        notes: z.string().trim().optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const result = await store.transferLicenseDevice({
      shopId: String(req.params.shopId),
      newDeviceFingerprint: parsed.data.newDeviceFingerprint,
      adminId: req.auth?.userId ?? 'platform-admin',
      notes: parsed.data.notes,
    });
    if (!result) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Shop license not found.' });
      return;
    }
    res.json(result);
  });

  router.get('/users/:userId/trial', async (req, res) => {
    const userId = String(req.params.userId);
    const [accountTrial, devices] = await Promise.all([
      store.getAccountTrial(userId),
      store.listDevicesForUser(userId),
    ]);
    res.json({ accountTrial, devices });
  });

  router.get('/audit-logs', async (req, res) => {
    const shopId = typeof req.query.shopId === 'string' ? req.query.shopId : undefined;
    const userId = typeof req.query.userId === 'string' ? req.query.userId : undefined;
    const action = typeof req.query.action === 'string' ? (req.query.action as never) : undefined;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
    const logs = await store.listLicenseAuditLogs({
      shopId,
      userId,
      action,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
    res.json({ logs });
  });

  // Business Categories & Subcategories Management
  router.get('/business-categories', async (req, res) => {
    const includeInactive = req.query.includeInactive !== 'false';
    const categories = await store.listBusinessCategories(includeInactive);
    res.json({ categories });
  });

  const categoryUpsertSchema = z.object({
    id: z.string().optional(),
    key: z.string().trim().min(2),
    name: z.string().trim().min(2),
    description: z.string().optional(),
    businessModel: z.enum(['product', 'service', 'hybrid']).optional(),
    defaultConfig: z.record(z.boolean()).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  });

  router.post('/business-categories', async (req, res) => {
    const parsed = categoryUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const category = await store.upsertBusinessCategory(parsed.data);
    res.status(201).json({ category });
  });

  router.patch('/business-categories/:id', async (req, res) => {
    const parsed = categoryUpsertSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const existing = (await store.listBusinessCategories(true)).find(
      (c) => c.id === String(req.params.id)
    );
    if (!existing) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Business category not found.' });
      return;
    }
    const category = await store.upsertBusinessCategory({
      id: existing.id,
      key: parsed.data.key ?? existing.key,
      name: parsed.data.name ?? existing.name,
      description: parsed.data.description ?? existing.description,
      businessModel: parsed.data.businessModel ?? existing.businessModel,
      defaultConfig: parsed.data.defaultConfig ?? existing.defaultConfig,
      isActive: parsed.data.isActive ?? existing.isActive,
      sortOrder: parsed.data.sortOrder ?? existing.sortOrder,
    });
    res.json({ category });
  });

  const subcategoryUpsertSchema = z.object({
    id: z.string().optional(),
    businessCategoryId: z.string().min(1),
    key: z.string().trim().min(2),
    name: z.string().trim().min(2),
    defaultConfig: z.record(z.boolean()).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  });

  router.post('/business-subcategories', async (req, res) => {
    const parsed = subcategoryUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const subcategory = await store.upsertBusinessSubcategory(parsed.data);
    if (!subcategory) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Parent business category not found.' });
      return;
    }
    res.status(201).json({ subcategory });
  });

  router.patch('/business-subcategories/:id', async (req, res) => {
    const parsed = subcategoryUpsertSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const categories = await store.listBusinessCategories(true);
    let existingSub: { businessCategoryId: string; key: string; name: string; isActive: boolean; sortOrder: number } | undefined;
    for (const c of categories) {
      const found = c.subcategories.find((s) => s.id === String(req.params.id));
      if (found) {
        existingSub = found;
        break;
      }
    }
    if (!existingSub) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Subcategory not found.' });
      return;
    }
    const subcategory = await store.upsertBusinessSubcategory({
      id: String(req.params.id),
      businessCategoryId: parsed.data.businessCategoryId ?? existingSub.businessCategoryId,
      key: parsed.data.key ?? existingSub.key,
      name: parsed.data.name ?? existingSub.name,
      defaultConfig: parsed.data.defaultConfig,
      isActive: parsed.data.isActive ?? existingSub.isActive,
      sortOrder: parsed.data.sortOrder ?? existingSub.sortOrder,
    });
    res.json({ subcategory });
  });

  // Businesses Overview & Status Control
  router.get('/businesses', async (req, res) => {
    const categoryKey = typeof req.query.categoryKey === 'string' ? req.query.categoryKey : undefined;
    const rawStatus = req.query.status;
    const status = rawStatus === 'active' || rawStatus === 'suspended' ? rawStatus : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const result = await store.listAdminBusinesses({ categoryKey, status, search });
    res.json(result);
  });

  router.patch('/businesses/:shopId/status', async (req, res) => {
    const parsed = z.object({ status: z.enum(['active', 'suspended']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const shop = await store.updateBusinessStatus(String(req.params.shopId), parsed.data.status);
    if (!shop) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Business not found.' });
      return;
    }
    res.json({ shop });
  });

  return router;
}
