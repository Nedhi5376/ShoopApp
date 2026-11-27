import { PrismaClient } from '@prisma/client';

import { createApp } from './app';
import { backendConfig } from './config';
import { InMemoryBackendStore } from './repositories/inMemoryStore';
import { PrismaBackendStore } from './repositories/prismaStore';

const useDatabase = Boolean(process.env.DATABASE_URL);
const store = useDatabase
  ? new PrismaBackendStore(new PrismaClient())
  : new InMemoryBackendStore();

const app = createApp(store);

app.listen(backendConfig.port, () => {
  console.log(
    `Digital Shop Book API listening on http://localhost:${backendConfig.port} (${useDatabase ? 'PostgreSQL/Prisma' : 'In-Memory Dev'})`
  );
});
