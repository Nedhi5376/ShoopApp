import { averageCost, calculateSalesFinancials, isOpeningDebt } from '@/utils/format';
import type { Sale } from '@/types/domain';
import { usePrototypeStore } from '@/store/usePrototypeStore';

const sale = (invoiceNumber: string): Sale => ({
  id: invoiceNumber, shopId: 's', invoiceNumber, items: [], subtotal: 1000, discount: 0,
  totalAmount: 1000, paidAmount: 0, paymentMethod: 'credit', createdAt: new Date().toISOString(),
});

describe('stock and profit fixes', () => {
  it('uses weighted average cost', () => {
    expect(averageCost(10, 50, 10, 700)).toBe(60);
  });

  it('does not count opening debts as revenue', () => {
    expect(isOpeningDebt('DEBT-1001')).toBe(true);
    expect(calculateSalesFinancials([sale('DEBT-1001')], []).revenue).toBe(0);
  });

  it('removes base units when a carton is sold', () => {
    const state = usePrototypeStore.getState();
    const product = state.upsertProduct({
      name: 'Soap', categoryId: 'c', buyingPrice: 5, sellingPrice: 10, unit: 'pcs',
      currentStock: 100, minimumStock: 1,
    } as never);
    usePrototypeStore.getState().recordSale({
      items: [{ product, quantity: 2, conversionFactor: 12, unitPrice: 120 }],
      discount: 0, paidAmount: 240, paymentMethod: 'cash',
    });
    expect(usePrototypeStore.getState().products.find((p) => p.id === product.id)?.currentStock).toBe(76);
  });
});
