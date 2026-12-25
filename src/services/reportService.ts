import type {
  Customer,
  Expense,
  Payment,
  Product,
  Purchase,
  Sale,
  Supplier,
} from '@/types/domain';
import {
  calculateSalesFinancials,
  calculateTotalCustomerReceivables,
  calculateTotalSupplierPayables,
  formatCurrency,
  getStockStatus,
  isOpeningDebt,
  isSameLocalDay,
  isWithinDays,
  roundMoney,
} from '@/utils/format';

export type ReportRangeKey = 'today' | 'week' | 'month' | 'all';

export interface TopProductStat {
  productId: string;
  productName: string;
  quantitySold: number;
  revenue: number;
}

export interface ExpenseCategoryStat {
  category: string;
  amount: number;
}

export interface FinancialReport {
  range: ReportRangeKey;
  revenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  totalExpenses: number;
  netProfit: number;
  totalPurchases: number;
  cashCollected: number;
  cashPaidOut: number;
  receivables: number;
  payables: number;
  inventoryCostValue: number;
  inventoryRetailValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  salesCount: number;
  purchasesCount: number;
  topProducts: TopProductStat[];
  expenseBreakdown: ExpenseCategoryStat[];
}

function isInRange(iso: string, range: ReportRangeKey): boolean {
  if (range === 'today') return isSameLocalDay(iso);
  if (range === 'week') return isWithinDays(iso, 7);
  if (range === 'month') return isWithinDays(iso, 30);
  return true;
}

/**
 * Computes comprehensive shop financial, cash-flow, inventory, and top-seller metrics.
 */
export function generateFinancialReport(input: {
  range: ReportRangeKey;
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  payments: Payment[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
}): FinancialReport {
  const { range, sales, purchases, expenses, payments, products, customers, suppliers } = input;

  const filteredSales = sales.filter(
    (s) => isInRange(s.createdAt, range) && !isOpeningDebt(s.invoiceNumber)
  );
  const filteredPurchases = purchases.filter(
    (p) => isInRange(p.createdAt, range) && !isOpeningDebt(p.purchaseNumber)
  );
  const filteredExpenses = expenses.filter((e) => isInRange(e.expenseDate, range));
  const filteredPayments = payments.filter((pay) => isInRange(pay.paymentDate, range));

  const financials = calculateSalesFinancials(filteredSales, filteredExpenses);
  const grossMarginPct =
    financials.revenue > 0
      ? roundMoney((financials.grossProfit / financials.revenue) * 100)
      : 0;

  const totalPurchases = roundMoney(filteredPurchases.reduce((sum, p) => sum + p.totalAmount, 0));

  const salesPaid = filteredSales.reduce((sum, s) => sum + s.paidAmount, 0);
  const inboundDebtPayments = filteredPayments
    .filter((p) => p.direction === 'inbound')
    .reduce((sum, p) => sum + p.amount, 0);
  const cashCollected = roundMoney(salesPaid + inboundDebtPayments);

  const purchasesPaid = filteredPurchases.reduce((sum, p) => sum + p.paidAmount, 0);
  const outboundDebtPayments = filteredPayments
    .filter((p) => p.direction === 'outbound')
    .reduce((sum, p) => sum + p.amount, 0);
  const cashPaidOut = roundMoney(purchasesPaid + outboundDebtPayments + financials.totalExpenses);

  const receivables = calculateTotalCustomerReceivables(customers, sales, payments);
  const payables = calculateTotalSupplierPayables(suppliers, purchases, payments);

  const activeProducts = products.filter((p) => p.isActive);
  const inventoryCostValue = roundMoney(
    activeProducts.reduce((sum, p) => sum + p.currentStock * p.buyingPrice, 0)
  );
  const inventoryRetailValue = roundMoney(
    activeProducts.reduce((sum, p) => sum + p.currentStock * p.sellingPrice, 0)
  );
  const lowStockCount = activeProducts.filter((p) => getStockStatus(p) === 'low').length;
  const outOfStockCount = activeProducts.filter((p) => getStockStatus(p) === 'out').length;

  const productMap = new Map<string, TopProductStat>();
  for (const sale of filteredSales) {
    for (const item of sale.items) {
      const prev = productMap.get(item.productId) ?? {
        productId: item.productId,
        productName: item.productName,
        quantitySold: 0,
        revenue: 0,
      };
      prev.quantitySold = roundMoney(prev.quantitySold + item.quantity);
      prev.revenue = roundMoney(prev.revenue + item.total);
      productMap.set(item.productId, prev);
    }
  }
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const expMap = new Map<string, number>();
  for (const exp of filteredExpenses) {
    expMap.set(exp.category, roundMoney((expMap.get(exp.category) ?? 0) + exp.amount));
  }
  const expenseBreakdown = Array.from(expMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  return {
    range,
    ...financials,
    grossMarginPct,
    totalPurchases,
    cashCollected,
    cashPaidOut,
    receivables,
    payables,
    inventoryCostValue,
    inventoryRetailValue,
    lowStockCount,
    outOfStockCount,
    salesCount: filteredSales.length,
    purchasesCount: filteredPurchases.length,
    topProducts,
    expenseBreakdown,
  };
}

/**
 * Formats a concise human-readable financial summary for sharing via SMS/WhatsApp/Telegram.
 */
export function formatReportShareText(
  report: FinancialReport,
  shopName: string,
  currency: string
): string {
  const lines = [
    `${shopName} — Financial Report (${report.range.toUpperCase()})`,
    `Sales Revenue: ${formatCurrency(report.revenue, currency)} (${report.salesCount} sales)`,
    `COGS: ${formatCurrency(report.cogs, currency)}`,
    `Gross Profit: ${formatCurrency(report.grossProfit, currency)} (${report.grossMarginPct}%)`,
    `Expenses: ${formatCurrency(report.totalExpenses, currency)}`,
    `Net Profit Estimate: ${formatCurrency(report.netProfit, currency)}`,
    `Cash In / Out: ${formatCurrency(report.cashCollected, currency)} / ${formatCurrency(report.cashPaidOut, currency)}`,
    `Customer Debts: ${formatCurrency(report.receivables, currency)}`,
    `Supplier Debts: ${formatCurrency(report.payables, currency)}`,
    `Inventory Cost Value: ${formatCurrency(report.inventoryCostValue, currency)}`,
  ];
  return lines.join('\n');
}
