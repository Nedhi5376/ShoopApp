import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';

import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import type { BackendStore } from '../repositories/types';
import { resolvePremiumPricing } from '../services/pricingPolicy';
import { receiptUploadMiddleware, saveBase64Receipt } from '../utils/uploads';

const paymentMethodSchema = z.enum(['CBE', 'Telebirr', 'E-Birr', 'Coopebirr']);
const verificationMethodSchema = z.enum(['transaction_info', 'screenshot']);

const submitPaymentSchema = z.object({
  fullName: z.string().trim().optional(),
  paymentMethod: paymentMethodSchema,
  verificationMethod: verificationMethodSchema,
  transactionNumber: z.string().trim().optional(),
  amountPaid: z.coerce.number().optional(),
  shopId: z.string().trim().optional(),
  receiptImageBase64: z.string().optional(),
  receiptImageUrl: z.string().optional(),
});

function optionalReceiptUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = req.headers['content-type'] ?? '';
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  receiptUploadMiddleware.single('receiptImage')(req, res, (err) => {
    if (err) {
      res.status(400).json({
        error: 'UPLOAD_ERROR',
        message: err instanceof Error ? err.message : 'Receipt upload failed.',
      });
      return;
    }
    next();
  });
}

export function createPaymentAccountsRouter(store: BackendStore): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const [accounts, settings, qualifyingCount] = await Promise.all([
      store.listPaymentAccounts(),
      store.getAppSettings(),
      store.getQualifyingPaidLicenseCount(),
    ]);
    const pricing = resolvePremiumPricing(settings, qualifyingCount);
    res.json({
      accounts: accounts.filter((a) => a.isActive),
      allAccounts: accounts,
      subscriptionFee: pricing.currentPrice,
      pricing,
      currency: settings.currency,
      trialDays: settings.trialDays,
      freeUseLimit: settings.freeUseLimit,
      maxFreeProducts: settings.maxFreeProducts,
      maxFreeCustomers: settings.maxFreeCustomers,
      supportPhone: settings.supportPhone,
      supportEmail: settings.supportEmail,
      announcementText: settings.announcementText,
      serverTime: new Date().toISOString(),
    });
  });

  return router;
}

export function createPaymentRouter(store: BackendStore): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/submit', optionalReceiptUpload, async (req: AuthenticatedRequest, res) => {
    const userId = req.auth!.userId;
    const parsed = submitPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const [settings, qualifyingCount] = await Promise.all([
      store.getAppSettings(),
      store.getQualifyingPaidLicenseCount(),
    ]);
    const pricing = resolvePremiumPricing(settings, qualifyingCount);
    const fullName = data.fullName?.trim() || 'Shop Owner';
    if (
      data.amountPaid !== undefined &&
      Number.isFinite(data.amountPaid) &&
      data.amountPaid > 0 &&
      Math.round(data.amountPaid * 100) !== Math.round(pricing.currentPrice * 100)
    ) {
      res.status(400).json({
        error: 'PRICE_MISMATCH',
        message: `Expected authoritative price ${pricing.currentPrice} ${settings.currency} (${pricing.currentTier}).`,
        expectedPrice: pricing.currentPrice,
        pricing,
      });
      return;
    }
    const amountPaid = pricing.currentPrice;

    if (data.verificationMethod === 'transaction_info') {
      if (!data.transactionNumber || data.transactionNumber.trim().length < 1) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Transaction number is required for Method A verification.',
        });
        return;
      }
    }

    let receiptImageUrl = data.receiptImageUrl;
    if (req.file) {
      receiptImageUrl = `/uploads/receipts/${req.file.filename}`;
    } else if (data.receiptImageBase64 && data.receiptImageBase64.trim().length > 0) {
      receiptImageUrl = saveBase64Receipt(data.receiptImageBase64.trim());
    }

    if (data.verificationMethod === 'screenshot' && !receiptImageUrl) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Please attach a receipt screenshot for Method B verification.',
      });
      return;
    }

    const result = await store.createPaymentSubmission({
      userId,
      shopId: data.shopId,
      fullName,
      paymentMethod: data.paymentMethod,
      verificationMethod: data.verificationMethod,
      transactionNumber: data.transactionNumber || undefined,
      amountPaid,
      currency: settings.currency,
      receiptImageUrl,
    });

    if (!result.ok) {
      if (result.reason === 'PENDING_EXISTS') {
        res.status(409).json({
          error: 'PENDING_PAYMENT_EXISTS',
          message: 'You already have a payment awaiting verification for this shop.',
          submission: result.existing,
        });
        return;
      }
      if (result.reason === 'DUPLICATE_TRANSACTION') {
        res.status(409).json({
          error: 'DUPLICATE_TRANSACTION',
          message: result.message,
        });
        return;
      }
      res.status(400).json({
        error: result.reason,
        message: result.message,
      });
      return;
    }

    res.status(201).json({ submission: result.submission });
  });

  router.get('/my-status', async (req: AuthenticatedRequest, res) => {
    const userId = req.auth!.userId;
    const shopId =
      typeof req.query.shopId === 'string' && req.query.shopId.trim().length > 0
        ? req.query.shopId.trim()
        : undefined;
    const [status, settings, qualifyingCount] = await Promise.all([
      store.getUserPaymentStatus(userId, shopId),
      store.getAppSettings(),
      store.getQualifyingPaidLicenseCount(),
    ]);
    const pricing = resolvePremiumPricing(settings, qualifyingCount);

    if (!status) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'User not found.' });
      return;
    }

    res.json({
      subscriptionStatus: status.subscriptionStatus,
      isActive: status.isActive,
      license: status.license,
      accountTrial: status.accountTrial ?? null,
      latestSubmission: status.latestSubmission,
      submissions: status.submissions,
      subscriptionFee: pricing.currentPrice,
      pricing,
      currency: settings.currency,
      trialDays: settings.trialDays,
      freeUseLimit: settings.freeUseLimit,
      maxFreeProducts: settings.maxFreeProducts,
      maxFreeCustomers: settings.maxFreeCustomers,
      supportPhone: settings.supportPhone,
      supportEmail: settings.supportEmail,
      announcementText: settings.announcementText,
      serverTime: new Date().toISOString(),
      user: {
        id: status.user.id,
        fullName: status.user.fullName ?? '',
        phone: status.user.phone,
        email: status.user.email,
        role: status.user.role,
        isActive: status.user.isActive ?? true,
        subscriptionStatus: status.subscriptionStatus,
      },
    });
  });

  return router;
}
