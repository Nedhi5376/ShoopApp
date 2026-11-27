import { openDatabaseAsync, type SQLiteBindValue } from 'expo-sqlite';

import { runMigrations } from '@/database/migrations';
import { AppError } from '@/utils/errors';

export const DATABASE_NAME = 'digital_shop_book.db';

export interface SQLiteRunResult {
  changes: number;
  lastInsertRowId: number;
}

/**
 * Minimal database contract compatible with expo-sqlite's SQLiteDatabase and Jest in-memory adapters.
 */
export interface SQLiteDatabaseLike {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: SQLiteBindValue[]): Promise<SQLiteRunResult>;
  getFirstAsync<T>(source: string, ...params: SQLiteBindValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: SQLiteBindValue[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

let dbInstance: SQLiteDatabaseLike | null = null;
let initPromise: Promise<SQLiteDatabaseLike> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

/**
 * Serializes SQLite write transactions in strict FIFO order to prevent overlapping BEGIN/COMMIT collisions.
 */
export function enqueueDatabaseTask<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/**
 * Waits for all queued SQLite persistence operations to finish.
 */
export async function flushDatabaseQueue(): Promise<void> {
  await writeQueue;
}

/**
 * Opens (or returns the initialized singleton) SQLite database with foreign keys and migrations applied.
 */
export async function getDatabase(): Promise<SQLiteDatabaseLike> {
  if (dbInstance) {
    return dbInstance;
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
      const db = (await openDatabaseAsync(DATABASE_NAME)) as unknown as SQLiteDatabaseLike;
      await db.execAsync('PRAGMA foreign_keys = ON;');
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await runMigrations(db);
      dbInstance = db;
      return db;
    } catch (error) {
      initPromise = null;
      throw new AppError('DATABASE_ERROR', 'Failed to initialize local SQLite database.', error);
    }
  })();

  return initPromise;
}

/**
 * Returns true once the SQLite database singleton has been initialized.
 */
export function isDatabaseInitialized(): boolean {
  return dbInstance !== null;
}

/**
 * Injects a database instance (e.g. an in-memory SQLite adapter in Jest) and runs migrations.
 */
export async function setDatabaseForTests(db: SQLiteDatabaseLike): Promise<SQLiteDatabaseLike> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await runMigrations(db);
  dbInstance = db;
  initPromise = null;
  return db;
}

/**
 * Clears the cached database singleton (for unit tests).
 */
export function resetDatabaseForTests(): void {
  dbInstance = null;
  initPromise = null;
  writeQueue = Promise.resolve();
}
