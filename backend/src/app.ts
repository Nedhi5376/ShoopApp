import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';

import { backendConfig } from './config';
import { InMemoryBackendStore } from './repositories/inMemoryStore';
import type { BackendStore } from './repositories/types';
import { createAdminRouter } from './routes/adminRoutes';
import { createAuthRouter } from './routes/authRoutes';
import { createPaymentAccountsRouter, createPaymentRouter } from './routes/paymentRoutes';
import { createShopRouter } from './routes/shopRoutes';
import { createSyncRouter } from './routes/syncRoutes';
import { ensureUploadsDir, UPLOADS_ROOT_DIR } from './utils/uploads';

export function createApp(store: BackendStore = new InMemoryBackendStore()) {
  const app = express();
  app.set('trust proxy', 1);
  ensureUploadsDir();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors(
      backendConfig.corsOrigins.length > 0
        ? { origin: backendConfig.corsOrigins }
        : undefined
    )
  );
  app.use(express.json({ limit: '10mb' }));
  app.use('/uploads', express.static(UPLOADS_ROOT_DIR));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'digital-shop-book-api' });
  });

  app.get(['/api/business-categories', '/api/v1/business-categories'], async (_req, res) => {
    const categories = await store.listBusinessCategories(false);
    res.json({ categories });
  });

  app.post(['/api/telemetry/install', '/api/v1/telemetry/install'], async (req, res) => {
    const body = (req.body ?? {}) as { deviceId?: unknown; platform?: unknown; appVersion?: unknown };
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    if (!deviceId) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'deviceId is required.' });
      return;
    }
    await store.recordAppInstall({
      deviceId,
      platform: typeof body.platform === 'string' ? body.platform : 'android',
      appVersion: typeof body.appVersion === 'string' ? body.appVersion : '1.0.0',
    });
    res.json({ ok: true });
  });

  const authRouter = createAuthRouter(store);
  const shopRouter = createShopRouter(store);
  const syncRouter = createSyncRouter(store);
  const adminRouter = createAdminRouter(store);
  const paymentRouter = createPaymentRouter(store);
  const paymentAccountsRouter = createPaymentAccountsRouter(store);

  // Versioned API routes (/api/v1/*)
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/shops', shopRouter);
  app.use('/api/v1/shops', syncRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/payments', paymentRouter);
  app.use('/api/v1/payment-accounts', paymentAccountsRouter);

  // Canonical unversioned aliases (/api/*)
  app.use('/api/auth', authRouter);
  app.use('/api/shops', shopRouter);
  app.use('/api/shops', syncRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/payments', paymentRouter);
  app.use('/api/payment-accounts', paymentAccountsRouter);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const isProd = process.env.NODE_ENV === 'production';
    const message =
      !isProd && err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: 'INTERNAL_ERROR', message });
  });

  return app;
}
