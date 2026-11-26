import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { SummaryCard } from '@/components/cards/SummaryCard';
import { AppCard } from '@/components/ui/AppCard';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import {
  calculateSalesFinancials,
  calculateTotalCustomerReceivables,
  calculateTotalSupplierPayables,
  formatCurrency,
  isSameLocalDay,
  isWithinDays,
  roundMoney,
} from '@/utils/format';

type DateRangeKey = 'today' | 'week' | 'month' | 'all';

export default function ReportsScreen() {
  const { t } = useTranslation();

  const sales = usePrototypeStore((s) => s.sales);
  const purchases = usePrototypeStore((s) => s.purchases);
  const expenses = usePrototypeStore((s) => s.expenses);
  const customers = usePrototypeStore((s) => s.customers);
  const suppliers = usePrototypeStore((s) => s.suppliers);
  const payments = usePrototypeStore((s) => s.payments);
  const products = usePrototypeStore((s) => s.products);
  const currency = usePrototypeStore((s) => s.shop.currency);

  const [range, setRange] = useState<DateRangeKey>('month');

  const inRange = (iso: string) => {
    if (range === 'today') return isSameLocalDay(iso);
    if (range === 'week') return isWithinDays(iso, 7);
    if (range === 'month') return isWithinDays(iso, 30);
    return true;
  };

  const filteredSales = useMemo(() => sales.filter((s) => inRange(s.createdAt)), [sales, range]);
  const filteredPurchases = useMemo(
    () => purchases.filter((p) => inRange(p.createdAt)),
    [purchases, range]
  );
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => inRange(e.expenseDate)),
    [expenses, range]
  );

  const financials = calculateSalesFinancials(filteredSales, filteredExpenses);
  const totalPurchases = roundMoney(filteredPurchases.reduce((s, p) => s + p.totalAmount, 0));
  const receivables = calculateTotalCustomerReceivables(customers, sales, payments);
  const payables = calculateTotalSupplierPayables(suppliers, purchases, payments);
  const inventoryValuation = roundMoney(
    products.filter((p) => p.isActive).reduce((s, p) => s + p.currentStock * p.buyingPrice, 0)
  );

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('reports.title')} showBack />

      <ScrollView contentContainerStyle={styles.content}>
        <ChipSelector<DateRangeKey>
          selected={range}
          onSelect={setRange}
          options={[
            { value: 'today', label: t('reports.today') },
            { value: 'week', label: t('reports.week') },
            { value: 'month', label: t('reports.month') },
            { value: 'all', label: t('reports.allTime') },
          ]}
        />

        <View style={styles.grid}>
          <SummaryCard
            title={t('reports.salesRevenue')}
            value={formatCurrency(financials.revenue, currency)}
            icon="trending-up-outline"
            tone="success"
          />
          <SummaryCard
            title={t('reports.totalPurchases')}
            value={formatCurrency(totalPurchases, currency)}
            icon="bag-handle-outline"
            tone="info"
          />
          <SummaryCard
            title={t('reports.grossProfit')}
            value={formatCurrency(financials.grossProfit, currency)}
            icon="cash-outline"
            tone="primary"
          />
          <SummaryCard
            title={t('reports.netProfit')}
            value={formatCurrency(financials.netProfit, currency)}
            icon="stats-chart-outline"
            tone={financials.netProfit >= 0 ? 'success' : 'error'}
          />
        </View>

        <AppCard style={styles.ledgerCard}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.salesRevenue')}</Text>
            <Text style={styles.val}>{formatCurrency(financials.revenue, currency)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.cogs')}</Text>
            <Text style={styles.val}>-{formatCurrency(financials.cogs, currency)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.labelBold}>{t('reports.grossProfit')}</Text>
            <Text style={styles.valBold}>{formatCurrency(financials.grossProfit, currency)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.operatingExpenses')}</Text>
            <Text style={styles.val}>-{formatCurrency(financials.totalExpenses, currency)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.labelBold}>{t('reports.netProfit')}</Text>
            <Text style={[styles.valBold, { color: Colors.primaryDark }]}>
              {formatCurrency(financials.netProfit, currency)}
            </Text>
          </View>
        </AppCard>

        <AppCard style={styles.ledgerCard}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.customerReceivables')}</Text>
            <Text style={[styles.valBold, { color: Colors.warning }]}>
              {formatCurrency(receivables, currency)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.supplierPayables')}</Text>
            <Text style={[styles.valBold, { color: Colors.error }]}>
              {formatCurrency(payables, currency)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.inventorySummary')}</Text>
            <Text style={styles.valBold}>{formatCurrency(inventoryValuation, currency)}</Text>
          </View>
        </AppCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  ledgerCard: { gap: Spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { ...Typography.caption },
  labelBold: { ...Typography.bodyMedium },
  val: { ...Typography.bodyMedium },
  valBold: { ...Typography.h3 },
  divider: { height: 1, backgroundColor: Colors.border },
});
