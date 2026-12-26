import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { SummaryCard } from '@/components/cards/SummaryCard';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { getEffectiveNowMs, isPremiumOrTrial } from '@/services/licensePolicy';
import {
  formatReportShareText,
  generateFinancialReport,
  type ReportRangeKey,
} from '@/services/reportService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatCurrency } from '@/utils/format';

export default function ReportsScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { t } = useTranslation();

  const shop = usePrototypeStore((s) => s.shop);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const sales = usePrototypeStore((s) => s.sales);
  const purchases = usePrototypeStore((s) => s.purchases);
  const expenses = usePrototypeStore((s) => s.expenses);
  const customers = usePrototypeStore((s) => s.customers);
  const suppliers = usePrototypeStore((s) => s.suppliers);
  const payments = usePrototypeStore((s) => s.payments);
  const products = usePrototypeStore((s) => s.products);
  const currency = shop.currency;

  const hasFullAnalytics = isPremiumOrTrial(license, getEffectiveNowMs(lastSeenTimestamp));
  const [range, setRange] = useState<ReportRangeKey>(hasFullAnalytics ? 'month' : 'today');
  const activeRange: ReportRangeKey = hasFullAnalytics ? range : 'today';

  const report = useMemo(
    () =>
      generateFinancialReport({
        range: activeRange,
        sales,
        purchases,
        expenses,
        payments,
        products,
        customers,
        suppliers,
      }),
    [activeRange, sales, purchases, expenses, payments, products, customers, suppliers]
  );

  const handleShare = async () => {
    const message = formatReportShareText(report, shop.name, currency);
    await Share.share({ message });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('reports.title')} showBack />

      <ScrollView contentContainerStyle={styles.content}>
        <ChipSelector<ReportRangeKey>
          selected={activeRange}
          onSelect={(val) => {
            if (!hasFullAnalytics && val !== 'today') {
              router.push('/upgrade' as never);
              return;
            }
            setRange(val);
          }}
          options={[
            { value: 'today', label: t('reports.today') },
            { value: 'week', label: t('reports.week') },
            { value: 'month', label: t('reports.month') },
            { value: 'all', label: t('reports.allTime') },
          ]}
        />

        {!hasFullAnalytics ? (
          <AppCard style={styles.freeHintCard}>
            <Text style={styles.freeHintText}>{t('reports.freeRangeHint')}</Text>
            <AppButton
              title={t('settings.upgradeToPremium')}
              variant="secondary"
              compact
              onPress={() => router.push('/upgrade' as never)}
            />
          </AppCard>
        ) : null}

        <View style={styles.grid}>
          <SummaryCard
            title={t('reports.salesRevenue')}
            value={formatCurrency(report.revenue, currency)}
            icon="trending-up-outline"
            tone="success"
          />
          <SummaryCard
            title={t('reports.totalPurchases')}
            value={formatCurrency(report.totalPurchases, currency)}
            icon="bag-handle-outline"
            tone="info"
          />
          <SummaryCard
            title={t('reports.grossProfit')}
            value={formatCurrency(report.grossProfit, currency)}
            icon="cash-outline"
            tone="primary"
          />
          <SummaryCard
            title={t('reports.netProfit')}
            value={formatCurrency(report.netProfit, currency)}
            icon="stats-chart-outline"
            tone={report.netProfit >= 0 ? 'success' : 'error'}
          />
        </View>

        <AppCard style={styles.ledgerCard}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.salesRevenue')}</Text>
            <Text style={styles.val}>{formatCurrency(report.revenue, currency)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.cogs')}</Text>
            <Text style={styles.val}>-{formatCurrency(report.cogs, currency)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.grossMargin')}</Text>
            <Text style={styles.val}>{report.grossMarginPct}%</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.labelBold}>{t('reports.grossProfit')}</Text>
            <Text style={styles.valBold}>{formatCurrency(report.grossProfit, currency)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.operatingExpenses')}</Text>
            <Text style={styles.val}>-{formatCurrency(report.totalExpenses, currency)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.labelBold}>{t('reports.netProfit')}</Text>
            <Text style={[styles.valBold, { color: Colors.primaryDark }]}>
              {formatCurrency(report.netProfit, currency)}
            </Text>
          </View>
        </AppCard>

        <AppCard style={styles.ledgerCard}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.cashCollected')}</Text>
            <Text style={[styles.valBold, { color: Colors.success }]}>
              {formatCurrency(report.cashCollected, currency)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.cashPaidOut')}</Text>
            <Text style={[styles.valBold, { color: Colors.error }]}>
              {formatCurrency(report.cashPaidOut, currency)}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.customerReceivables')}</Text>
            <Text style={[styles.valBold, { color: Colors.warning }]}>
              {formatCurrency(report.receivables, currency)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.supplierPayables')}</Text>
            <Text style={[styles.valBold, { color: Colors.error }]}>
              {formatCurrency(report.payables, currency)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('reports.inventorySummary')}</Text>
            <Text style={styles.valBold}>{formatCurrency(report.inventoryCostValue, currency)}</Text>
          </View>
        </AppCard>

        {report.topProducts.length > 0 ? (
          <AppCard style={styles.ledgerCard}>
            <Text style={styles.sectionHeading}>{t('reports.topProducts')}</Text>
            {report.topProducts.map((item) => (
              <View key={item.productId} style={styles.row}>
                <Text style={styles.label}>
                  {item.productName} ({item.quantitySold})
                </Text>
                <Text style={styles.val}>{formatCurrency(item.revenue, currency)}</Text>
              </View>
            ))}
          </AppCard>
        ) : null}

        {report.expenseBreakdown.length > 0 ? (
          <AppCard style={styles.ledgerCard}>
            <Text style={styles.sectionHeading}>{t('reports.expenseBreakdown')}</Text>
            {report.expenseBreakdown.map((item) => (
              <View key={item.category} style={styles.row}>
                <Text style={styles.label}>{item.category}</Text>
                <Text style={styles.val}>{formatCurrency(item.amount, currency)}</Text>
              </View>
            ))}
          </AppCard>
        ) : null}

        <AppButton title={t('reports.shareReport')} variant="secondary" onPress={handleShare} />
      </ScrollView>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  freeHintCard: {
    backgroundColor: Colors.warningSoft,
    borderColor: Colors.warning,
    borderRadius: Radius.md,
    gap: Spacing.sm,
  },
  freeHintText: { fontSize: 13, fontWeight: '600', color: Colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  ledgerCard: { gap: Spacing.sm },
  sectionHeading: { ...Typography.h3, fontSize: 15 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  label: { ...Typography.caption, flex: 1 },
  labelBold: { ...Typography.bodyMedium, flex: 1 },
  val: { ...Typography.bodyMedium },
  valBold: { ...Typography.h3 },
  divider: { height: 1, backgroundColor: Colors.border },
});
