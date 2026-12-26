import { PrismaClient } from '@prisma/client';

import { createApp } from './app';
import { backendConfig } from './config';
import { InMemoryBackendStore } from './repositories/inMemoryStore';
import { PrismaBackendStore } from './repositories/prismaStore';
import type { BackendStore } from './repositories/types';
import { hashPassword } from './utils/auth';

const useDatabase = Boolean(process.env.DATABASE_URL);
const prisma = useDatabase ? new PrismaClient() : null;
const store = prisma
  ? new PrismaBackendStore(prisma)
  : new InMemoryBackendStore();

async function ensureSeededAdmin(targetStore: BackendStore): Promise<void> {
  const email = (process.env.ADMIN_SEED_EMAIL ?? '').trim();
  const password = process.env.ADMIN_SEED_PASSWORD ?? '';
  if (!email || !password) {
    return;
  }

  const existing = await targetStore.findUserByIdentifier({ email });
  if (existing) return;

  const passwordHash = await hashPassword(password);
  await targetStore.createUser({
    email,
    fullName: process.env.ADMIN_SEED_NAME?.trim() || 'Platform Admin',
    passwordHash,
    role: 'platform_admin',
    isActive: true,
    subscriptionStatus: 'active',
  });
  console.log(`Seeded platform_admin account: ${email}`);
}

const app = createApp(store);

let server: ReturnType<typeof app.listen> | null = null;

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down gracefully...`);
  if (server) {
    await new Promise<void>((resolve) => server!.close(() => resolve()));
  }
  if (prisma) {
    await prisma.$disconnect();
  }
  process.exit(0);
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

void ensureSeededAdmin(store)
  .catch((err) => {
    console.error('Failed to seed platform_admin account:', err);
  })
  .finally(() => {
    server = app.listen(backendConfig.port, () => {
      console.log(
        `Digital Shop Book API listening on http://localhost:${backendConfig.port} (${useDatabase ? 'PostgreSQL/Prisma' : 'In-Memory Dev'})`
      );
    });
  });
