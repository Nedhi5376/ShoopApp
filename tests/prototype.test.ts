import {
  INITIAL_CUSTOMERS,
  INITIAL_EXPENSES,
  INITIAL_PAYMENTS,
  INITIAL_PRODUCTS,
  INITIAL_PURCHASES,
  INITIAL_SALES,
  INITIAL_SUPPLIERS,
} from '@/data/mockData';
import i18n, { changeAppLanguage } from '@/i18n';
import am from '@/i18n/locales/am.json';
import en from '@/i18n/locales/en.json';
import om from '@/i18n/locales/om.json';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import {
  calculateCustomerDebt,
  calculateSalesFinancials,
  calculateSupplierPayable,
  calculateTotalCustomerReceivables,
  calculateTotalSupplierPayables,
  formatCurrency,
  getStockStatus,
} from '@/utils/format';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, val]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return flattenKeys(val as Record<string, unknown>, path);
    }
    return [path];
  });
}

describe('Trilingual i18n integrity', () => {
  it('has matching translation keys across English, Afaan Oromoo, and Amharic', () => {
    const enKeys = flattenKeys(en).sort();
    const omKeys = flattenKeys(om).sort();
    const amKeys = flattenKeys(am).sort();

    expect(omKeys).toEqual(enKeys);
    expect(amKeys).toEqual(enKeys);
  });

  it('switches languages dynamically', async () => {
    await changeAppLanguage('en');
    expect(i18n.t('tabs.home')).toBe('Home');

    await changeAppLanguage('om');
    expect(i18n.t('tabs.home')).toBe('Mana');

    await changeAppLanguage('am');
    expect(i18n.t('tabs.home')).toBe('መነሻ');
  });
});

describe('Financial & inventory utility calculations', () => {
  it('formats ETB currency consistently', () => {
    expect(formatCurrency(1250, 'ETB')).toBe('1,250 ETB');
    expect(formatCurrency(45.5, 'ETB')).toBe('45.50 ETB');
  });

  it('derives customer receivables and supplier payables accurately from transactions', () => {
    // cust-1: sale-1 total 1855 - paid 855 = 1000
    expect(calculateCustomerDebt('cust-1', INITIAL_SALES, INITIAL_PAYMENTS)).toBe(1000);
    // cust-2: sale-3 total 2400 - paidAtSale 1000 - pay-1 600 = 800
    expect(calculateCustomerDebt('cust-2', INITIAL_SALES, INITIAL_PAYMENTS)).toBe(800);
    expect(
      calculateTotalCustomerReceivables(INITIAL_CUSTOMERS, INITIAL_SALES, INITIAL_PAYMENTS)
    ).toBe(1800);

    // sup-1: pur-1 total 11200 - paid 7200 = 4000
    expect(calculateSupplierPayable('sup-1', INITIAL_PURCHASES, INITIAL_PAYMENTS)).toBe(4000);
    // sup-2: pur-2 total 7870 - paid 5000 - pay-2 1500 = 1370
    expect(calculateSupplierPayable('sup-2', INITIAL_PURCHASES, INITIAL_PAYMENTS)).toBe(1370);
    expect(
      calculateTotalSupplierPayables(INITIAL_SUPPLIERS, INITIAL_PURCHASES, INITIAL_PAYMENTS)
    ).toBe(5370);
  });

  it('computes gross and net profit using cost snapshots and expenses', () => {
    const fin = calculateSalesFinancials(INITIAL_SALES, INITIAL_EXPENSES);
    expect(fin.revenue).toBe(6105);
    expect(fin.cogs).toBe(5208);
    expect(fin.grossProfit).toBe(897);
    expect(fin.totalExpenses).toBe(5170);
    expect(fin.netProfit).toBe(-4273);
  });

  it('detects out-of-stock, low-stock, and healthy stock statuses', () => {
    const outProd = INITIAL_PRODUCTS.find((p) => p.currentStock === 0)!;
    const lowProd = INITIAL_PRODUCTS.find(
      (p) => p.currentStock > 0 && p.currentStock <= p.minimumStock
    )!;
    const okProd = INITIAL_PRODUCTS.find((p) => p.currentStock > p.minimumStock)!;

    expect(getStockStatus(outProd)).toBe('out');
    expect(getStockStatus(lowProd)).toBe('low');
    expect(getStockStatus(okProd)).toBe('ok');
  });
});

describe('Prototype store workflows', () => {
  it('validates backup export and rejects malformed backup restore', () => {
    const store = usePrototypeStore.getState();
    const exported = store.exportBackupJson();
    expect(exported.recordCount).toBeGreaterThan(0);

    const invalidResult = store.importBackupJson('{ "bad": true }');
    expect(invalidResult.ok).toBe(false);

    const validResult = store.importBackupJson(exported.json);
    expect(validResult.ok).toBe(true);
  });

  it('supports Option C hybrid license transitions (trial -> free_basic -> active with phone link)', () => {
    const store = usePrototypeStore.getState();
    expect(store.license.status).toBe('trial');

    store.setLicensePreviewStatus('free_basic');
    expect(usePrototypeStore.getState().license.status).toBe('free_basic');

    expect(store.activateLicense('bad')).toBe(false);
    expect(store.activateLicense('dsb-harar-2026-001', '+251911223344')).toBe(true);

    const updated = usePrototypeStore.getState().license;
    expect(updated.status).toBe('active');
    expect(updated.activationCode).toBe('DSB-HARAR-2026-001');
    expect(updated.linkedAccountPhone).toBe('+251911223344');

    store.setLicensePreviewStatus('trial');
  });
});
