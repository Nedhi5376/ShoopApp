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

/**
 * Computes effective unpaid balance per purchase after accounting for:
 * 1) amount paid at purchase (`paidAmount`),
 * 2) payments explicitly linked via `purchaseId`, and
 * 3) unlinked outbound supplier payments allocated FIFO (oldest purchase first).
 */
export function getPurchaseUnpaidBalances(
  purchases: Purchase[],
  payments: Payment[]
): Map<string, number> {
  const result = new Map<string, number>();
  const bySupplier = new Map<string, Purchase[]>();

  for (const p of purchases) {
    const list = bySupplier.get(p.supplierId) ?? [];
    list.push(p);
    bySupplier.set(p.supplierId, list);
  }

  for (const [supplierId, supplierPurchases] of bySupplier.entries()) {
    const sorted = [...supplierPurchases]
      .reverse()
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const linkedByPurchase = new Map<string, number>();
    let unlinkedPool = 0;

    for (const pay of payments) {
      if (pay.counterpartyType !== 'supplier' || pay.counterpartyId !== supplierId) continue;
      if (pay.purchaseId) {
        linkedByPurchase.set(
          pay.purchaseId,
          roundMoney((linkedByPurchase.get(pay.purchaseId) ?? 0) + pay.amount)
        );
      } else {
        unlinkedPool = roundMoney(unlinkedPool + pay.amount);
      }
    }

    for (const pur of sorted) {
      const linked = linkedByPurchase.get(pur.id) ?? 0;
      let unpaid = Math.max(0, roundMoney(pur.totalAmount - pur.paidAmount - linked));
      if (unlinkedPool > 0 && unpaid > 0) {
        const applied = Math.min(unpaid, unlinkedPool);
        unpaid = roundMoney(unpaid - applied);
        unlinkedPool = roundMoney(unlinkedPool - applied);
      }
      result.set(pur.id, unpaid);
    }
  }

  return result;
}

/**
 * Computes effective unpaid balance per sale after accounting for:
 * 1) amount paid at sale (`paidAmount`),
 * 2) payments explicitly linked via `saleId`, and
 * 3) unlinked inbound customer payments allocated FIFO (oldest sale first).
 */
export function getCustomerSaleUnpaidBalances(
  sales: Sale[],
  payments: Payment[]
): Map<string, number> {
  const result = new Map<string, number>();
  const byCustomer = new Map<string, Sale[]>();

  for (const s of sales) {
    if (!s.customerId) {
      result.set(s.id, Math.max(0, roundMoney(s.totalAmount - s.paidAmount)));
      continue;
    }
    const list = byCustomer.get(s.customerId) ?? [];
    list.push(s);
    byCustomer.set(s.customerId, list);
  }

  for (const [customerId, customerSales] of byCustomer.entries()) {
    const sorted = [...customerSales]
      .reverse()
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const linkedBySale = new Map<string, number>();
    let unlinkedPool = 0;

    for (const pay of payments) {
      if (pay.counterpartyType !== 'customer' || pay.counterpartyId !== customerId) continue;
      if (pay.saleId) {
        linkedBySale.set(pay.saleId, roundMoney((linkedBySale.get(pay.saleId) ?? 0) + pay.amount));
      } else {
        unlinkedPool = roundMoney(unlinkedPool + pay.amount);
      }
    }

    for (const sale of sorted) {
      const linked = linkedBySale.get(sale.id) ?? 0;
      let unpaid = Math.max(0, roundMoney(sale.totalAmount - sale.paidAmount - linked));
      if (unlinkedPool > 0 && unpaid > 0) {
        const applied = Math.min(unpaid, unlinkedPool);
        unpaid = roundMoney(unpaid - applied);
        unlinkedPool = roundMoney(unlinkedPool - applied);
      }
      result.set(sale.id, unpaid);
    }
  }

  return result;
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
  sales = sales.filter((s) => !isOpeningDebt(s.invoiceNumber));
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

/** Manual opening debts are balances owed, not sales or purchases. */
export function isOpeningDebt(number: string): boolean {
  return number.startsWith('DEBT-');
}

/** Weighted average cost per base unit after receiving new stock. */
export function averageCost(stock: number, cost: number, inQty: number, inValue: number): number {
  const have = Math.max(0, stock);
  if (have + inQty <= 0) return roundMoney(cost);
  return roundMoney((have * cost + inValue) / (have + inQty));
}
