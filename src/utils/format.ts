import type {
  Customer,
  Expense,
  Payment,
  Product,
  Purchase,
  Sale,
  Supplier,
} from '@/types/domain';

/** Round monetary calculation safely to 2 decimal places. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Format numeric amount with Ethiopian Birr or selected currency. */
export function formatCurrency(amount: number, currency = 'ETB'): string {
  const safe = Number.isFinite(amount) ? roundMoney(amount) : 0;
  const formatted = safe.toLocaleString('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${formatted} ${currency}`;
}

/** Format ISO timestamp into readable local date/time. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function isSameLocalDay(iso: string, referenceDate = new Date()): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === referenceDate.getFullYear() &&
    d.getMonth() === referenceDate.getMonth() &&
    d.getDate() === referenceDate.getDate()
  );
}

export function isWithinDays(iso: string, days: number, referenceDate = new Date()): boolean {
  const d = new Date(iso);
  const diffMs = referenceDate.getTime() - d.getTime();
  return diffMs >= 0 && diffMs <= days * 24 * 60 * 60 * 1000;
}

/**
 * Derive outstanding debt for a customer from credit sales minus allocated & direct customer payments.
 * Never reads a mutable manual balance field.
 */
export function calculateCustomerDebt(
  customerId: string,
  sales: Sale[],
  payments: Payment[]
): number {
  const customerSales = sales.filter((s) => s.customerId === customerId);
  const totalBilled = customerSales.reduce((sum, s) => sum + s.totalAmount, 0);
  const paidAtSale = customerSales.reduce((sum, s) => sum + s.paidAmount, 0);
  const subsequentPayments = payments
    .filter((p) => p.counterpartyType === 'customer' && p.counterpartyId === customerId && !p.saleId)
    .reduce((sum, p) => sum + p.amount, 0);
  const saleLinkedExtraPayments = payments
    .filter((p) => p.counterpartyType === 'customer' && p.counterpartyId === customerId && Boolean(p.saleId))
    .reduce((sum, p) => sum + p.amount, 0);

  return Math.max(0, roundMoney(totalBilled - paidAtSale - subsequentPayments - saleLinkedExtraPayments));
}

/**
 * Derive outstanding payable for a supplier from purchases minus paid amounts & outbound payments.
 */
export function calculateSupplierPayable(
  supplierId: string,
  purchases: Purchase[],
  payments: Payment[]
): number {
  const supplierPurchases = purchases.filter((p) => p.supplierId === supplierId);
  const totalPurchased = supplierPurchases.reduce((sum, p) => sum + p.totalAmount, 0);
  const paidAtPurchase = supplierPurchases.reduce((sum, p) => sum + p.paidAmount, 0);
  const additionalPayments = payments
    .filter((p) => p.counterpartyType === 'supplier' && p.counterpartyId === supplierId)
    .reduce((sum, p) => sum + p.amount, 0);

  return Math.max(0, roundMoney(totalPurchased - paidAtPurchase - additionalPayments));
}

export function calculateTotalCustomerReceivables(
  customers: Customer[],
  sales: Sale[],
  payments: Payment[]
): number {
  return roundMoney(
    customers.reduce((sum, c) => sum + calculateCustomerDebt(c.id, sales, payments), 0)
  );
}

export function calculateTotalSupplierPayables(
  suppliers: Supplier[],
  purchases: Purchase[],
  payments: Payment[]
): number {
  return roundMoney(
    suppliers.reduce((sum, s) => sum + calculateSupplierPayable(s.id, purchases, payments), 0)
  );
}

export function calculateSalesFinancials(sales: Sale[], expenses: Expense[]) {
  const revenue = roundMoney(sales.reduce((sum, s) => sum + s.totalAmount, 0));
  const cogs = roundMoney(
    sales.reduce(
      (sum, s) =>
        sum + s.items.reduce((itemSum, item) => itemSum + item.unitCostSnapshot * item.quantity, 0),
      0
    )
  );
  const grossProfit = roundMoney(revenue - cogs);
  const totalExpenses = roundMoney(expenses.reduce((sum, e) => sum + e.amount, 0));
  const netProfit = roundMoney(grossProfit - totalExpenses);
  return { revenue, cogs, grossProfit, totalExpenses, netProfit };
}

export function getStockStatus(product: Product): 'out' | 'low' | 'ok' {
  if (product.currentStock <= 0) return 'out';
  if (product.currentStock <= product.minimumStock) return 'low';
  return 'ok';
}
