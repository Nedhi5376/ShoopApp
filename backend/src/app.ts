import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';

import { InMemoryBackendStore } from './repositories/inMemoryStore';
import type { BackendStore } from './repositories/types';
import { createAdminRouter } from './routes/adminRoutes';
import { createAuthRouter } from './routes/authRoutes';
import { createShopRouter } from './routes/shopRoutes';
import { createSyncRouter } from './routes/syncRoutes';

export function createApp(store: BackendStore = new InMemoryBackendStore()) {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'digital-shop-book-api' });
  });

  app.use('/api/v1/auth', createAuthRouter(store));
  app.use('/api/v1/shops', createShopRouter(store));
  app.use('/api/v1/shops', createSyncRouter(store));
  app.use('/api/v1/admin', createAdminRouter(store));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: 'INTERNAL_ERROR', message });
  });

  return app;
}
