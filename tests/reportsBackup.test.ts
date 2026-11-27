import {
  INITIAL_CATEGORIES,
  INITIAL_CUSTOMERS,
  INITIAL_EXPENSES,
  INITIAL_PAYMENTS,
  INITIAL_PRODUCTS,
  INITIAL_PURCHASES,
  INITIAL_SALES,
  INITIAL_SHOP,
  INITIAL_STOCK_MOVEMENTS,
  INITIAL_SUPPLIERS,
} from '@/data/mockData';
import {
  createBackupSnapshot,
  validateBackupJson,
} from '@/services/backupService';
import {
  formatReportShareText,
  generateFinancialReport,
} from '@/services/reportService';

describe('Phase 4: Financial Reports & Checksummed Backup Engine', () => {
  it('computes accurate cash flow, gross margin, top products, and expense breakdown', () => {
    const report = generateFinancialReport({
      range: 'all',
      sales: INITIAL_SALES,
      purchases: INITIAL_PURCHASES,
      expenses: INITIAL_EXPENSES,
      payments: INITIAL_PAYMENTS,
      products: INITIAL_PRODUCTS,
      customers: INITIAL_CUSTOMERS,
      suppliers: INITIAL_SUPPLIERS,
    });

    expect(report.revenue).toBe(6105);
    expect(report.cogs).toBe(5208);
    expect(report.grossProfit).toBe(897);
    expect(report.grossMarginPct).toBeCloseTo(14.69, 2);
    expect(report.totalExpenses).toBe(5170);
    expect(report.netProfit).toBe(-4273);
    // Cash collected: paidAtSale (855 + 950 + 1000 + 900) + inbound payment (600) = 4305
    expect(report.cashCollected).toBe(4305);
    // Cash paid out: purchases paid (7200 + 5000) + outbound payment (1500) + expenses (5170) = 18870
    expect(report.cashPaidOut).toBe(18870);
    expect(report.topProducts.length).toBeGreaterThan(0);
    expect(report.expenseBreakdown.length).toBeGreaterThan(0);

    const shareText = formatReportShareText(report, INITIAL_SHOP.name, INITIAL_SHOP.currency);
    expect(shareText).toContain(INITIAL_SHOP.name);
    expect(shareText).toContain('6,105 ETB');
  });

  it('creates v2 checksummed backup snapshots and detects tampered or malformed backups', () => {
    const snapshot = createBackupSnapshot({
      shop: INITIAL_SHOP,
      categories: INITIAL_CATEGORIES,
      products: INITIAL_PRODUCTS,
      customers: INITIAL_CUSTOMERS,
      suppliers: INITIAL_SUPPLIERS,
      sales: INITIAL_SALES,
      purchases: INITIAL_PURCHASES,
      payments: INITIAL_PAYMENTS,
      expenses: INITIAL_EXPENSES,
      stockMovements: INITIAL_STOCK_MOVEMENTS,
    });

    const valid = validateBackupJson(snapshot.json);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.checksumVerified).toBe(true);
      expect(valid.data.shopName).toBe(INITIAL_SHOP.name);
      expect(valid.data.recordCount).toBe(snapshot.recordCount);
    }

    // Tamper with a single character in shop name inside JSON
    const tamperedJson = snapshot.json.replace('Baraka General Store', 'Tampered Store');
    const tamperedResult = validateBackupJson(tamperedJson);
    expect(tamperedResult.ok).toBe(false);

    // Malformed JSON
    expect(validateBackupJson('not-json').ok).toBe(false);

    // Legacy v1 compatibility
    const legacyV1 = JSON.stringify({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      shop: INITIAL_SHOP,
      categories: INITIAL_CATEGORIES,
      products: INITIAL_PRODUCTS,
      customers: INITIAL_CUSTOMERS,
      suppliers: INITIAL_SUPPLIERS,
      sales: INITIAL_SALES,
      purchases: INITIAL_PURCHASES,
      payments: INITIAL_PAYMENTS,
      expenses: INITIAL_EXPENSES,
      stockMovements: INITIAL_STOCK_MOVEMENTS,
    });
    const legacyValid = validateBackupJson(legacyV1);
    expect(legacyValid.ok).toBe(true);
    if (legacyValid.ok) {
      expect(legacyValid.data.checksumVerified).toBe(false);
    }
  });
});
