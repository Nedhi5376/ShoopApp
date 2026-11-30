import { PrismaClient } from '@prisma/client';

import { createApp } from './app';
import { backendConfig } from './config';
import { InMemoryBackendStore } from './repositories/inMemoryStore';
import { PrismaBackendStore } from './repositories/prismaStore';
import type { BackendStore } from './repositories/types';
import { hashPassword } from './utils/auth';

const useDatabase = Boolean(process.env.DATABASE_URL);
const store = useDatabase
  ? new PrismaBackendStore(new PrismaClient())
  : new InMemoryBackendStore();

async function ensureSeededAdmin(targetStore: BackendStore): Promise<void> {
  const email = (process.env.ADMIN_SEED_EMAIL ?? 'nadhiijemal503@gmail.com').trim();
  const password = process.env.ADMIN_SEED_PASSWORD ?? 'Nadhii@12';
  if (!email || !password) return;

  const existing = await targetStore.findUserByIdentifier({ email });
  if (existing) return;

  const passwordHash = await hashPassword(password);
  await targetStore.createUser({
    email,
    fullName: 'Nadhii Jemal',
    passwordHash,
    role: 'platform_admin',
    isActive: true,
    subscriptionStatus: 'active',
  });
  console.log(`Seeded platform_admin account: ${email}`);
}

const app = createApp(store);

void ensureSeededAdmin(store)
  .catch((err) => {
    console.error('Failed to seed platform_admin account:', err);
  })
  .finally(() => {
    app.listen(backendConfig.port, () => {
      console.log(
        `Digital Shop Book API listening on http://localhost:${backendConfig.port} (${useDatabase ? 'PostgreSQL/Prisma' : 'In-Memory Dev'})`
      );
    });
  });
