import { z } from 'zod';

import { APP_CONFIG } from '@/constants/config';
import type {
  Category,
  Customer,
  Expense,
  Payment,
  Product,
  Purchase,
  Sale,
  ShopProfile,
  StockMovement,
  Supplier,
} from '@/types/domain';
import { type Result, err, ok } from '@/utils/errors';

export interface ShopBackupData {
  shop: ShopProfile;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  sales: Sale[];
  purchases: Purchase[];
  payments: Payment[];
  expenses: Expense[];
  stockMovements: StockMovement[];
}

export interface BackupEnvelope {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  checksum: string;
  data: ShopBackupData;
}

export interface ValidatedBackupSummary {
  shopName: string;
  exportedAt: string;
  schemaVersion: number;
  recordCount: number;
  checksumVerified: boolean;
  data: ShopBackupData;
}

const shopSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  ownerName: z.string(),
  businessType: z.string(),
  currency: z.string().min(1),
  defaultLanguage: z.enum(['om', 'am', 'en']),
  createdAt: z.string(),
  phone: z.string().optional(),
  address: z.string().optional(),
});

const dataSchema = z.object({
  shop: shopSchema,
  categories: z.array(z.any()).default([]),
  products: z.array(z.any()),
  customers: z.array(z.any()).default([]),
  suppliers: z.array(z.any()).default([]),
  sales: z.array(z.any()),
  purchases: z.array(z.any()).default([]),
  payments: z.array(z.any()).default([]),
  expenses: z.array(z.any()).default([]),
  stockMovements: z.array(z.any()).default([]),
});

/**
 * Deterministic 64-bit integrity checksum for offline backup tamper/corruption detection.
 */
export function computeBackupChecksum(data: ShopBackupData): string {
  const serialized = JSON.stringify(data);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < serialized.length; i++) {
    const ch = serialized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `DSB-${(h1 >>> 0).toString(16).padStart(8, '0')}-${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function countBackupRecords(data: ShopBackupData): number {
  return (
    data.products.length +
    data.customers.length +
    data.suppliers.length +
    data.sales.length +
    data.purchases.length +
    data.payments.length +
    data.expenses.length
  );
}

/**
 * Creates a checksummed, versioned JSON backup snapshot of all shop records.
 */
export function createBackupSnapshot(data: ShopBackupData): {
  json: string;
  recordCount: number;
  exportedAt: string;
  checksum: string;
} {
  const exportedAt = new Date().toISOString();
  const canonicalData = dataSchema.parse(JSON.parse(JSON.stringify(data))) as ShopBackupData;
  const checksum = computeBackupChecksum(canonicalData);
  const envelope: BackupEnvelope = {
    schemaVersion: 2,
    appVersion: APP_CONFIG.version,
    exportedAt,
    checksum,
    data: canonicalData,
  };
  return {
    json: JSON.stringify(envelope, null, 2),
    recordCount: countBackupRecords(canonicalData),
    exportedAt,
    checksum,
  };
}

/**
 * Parses and validates either a v2 checksummed backup envelope or a legacy v1 flat backup snapshot.
 */
export function validateBackupJson(raw: string): Result<ValidatedBackupSummary> {
  if (!raw || !raw.trim()) {
    return err('VALIDATION_ERROR', 'Backup content is empty.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch (error) {
    return err('VALIDATION_ERROR', 'Backup JSON is malformed.', error);
  }

  if (!parsed || typeof parsed.schemaVersion !== 'number') {
    return err('VALIDATION_ERROR', 'Missing backup schemaVersion.');
  }

  // v2 envelope format
  if (parsed.schemaVersion >= 2 && parsed.data && typeof parsed.data === 'object') {
    const validatedData = dataSchema.safeParse(parsed.data);
    if (!validatedData.success) {
      return err('VALIDATION_ERROR', 'Invalid backup data structure.');
    }
    const data = JSON.parse(JSON.stringify(validatedData.data)) as ShopBackupData;
    const expectedChecksum = computeBackupChecksum(data);
    if (typeof parsed.checksum !== 'string' || parsed.checksum !== expectedChecksum) {
      return err('VALIDATION_ERROR', 'Backup checksum mismatch — file may be corrupted or modified.');
    }
    return ok({
      shopName: data.shop.name,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      schemaVersion: parsed.schemaVersion,
      recordCount: countBackupRecords(data),
      checksumVerified: true,
      data,
    });
  }

  // Legacy v1 flat format compatibility
  const validatedLegacy = dataSchema.safeParse(parsed);
  if (!validatedLegacy.success) {
    return err('VALIDATION_ERROR', 'Invalid v1 backup format.');
  }
  const data = validatedLegacy.data as ShopBackupData;
  return ok({
    shopName: data.shop.name,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    schemaVersion: parsed.schemaVersion,
    recordCount: countBackupRecords(data),
    checksumVerified: false,
    data,
  });
}
