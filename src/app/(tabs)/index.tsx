import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SummaryCard } from '@/components/cards/SummaryCard';
import { TransactionRow } from '@/components/cards/TransactionRow';
import { AppCard } from '@/components/ui/AppCard';
import { Badge } from '@/components/ui/Badge';
import { resolveCategoryDef, resolveFeatureConfig } from '@/constants/businessCategories';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { APP_CONFIG } from '@/constants/config';
import { getRemainingFreeUses } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import {
  calculateSalesFinancials,
  calculateTotalCustomerReceivables,
  calculateTotalSupplierPayables,
  formatCurrency,
  formatDateTime,
  formatShortDate,
  getStockStatus,
  isSameLocalDay,
} from '@/utils/format';

export default function DashboardScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  const shop = usePrototypeStore((s) => s.shop);
  const products = usePrototypeStore((s) => s.products);
  const productVariants = usePrototypeStore((s) => s.productVariants);
  const productUnits = usePrototypeStore((s) => s.productUnits);
  const productSerials = usePrototypeStore((s) => s.productSerials);
  const customers = usePrototypeStore((s) => s.customers);

  const categoryDef = resolveCategoryDef(shop.businessType);
  const featureConfig = resolveFeatureConfig(shop.businessType, shop.featureConfig);
  const expiringCount = products.filter((p) => Boolean(p.expiryDate)).length;
  const inStockSerialsCount = productSerials.filter((s) => s.status === 'in_stock').length;
  const wholesaleReadyCount = products.filter((p) => p.wholesalePrice !== undefined).length;
  const suppliers = usePrototypeStore((s) => s.suppliers);
  const sales = usePrototypeStore((s) => s.sales);
  const purchases = usePrototypeStore((s) => s.purchases);
  const payments = usePrototypeStore((s) => s.payments);
  const expenses = usePrototypeStore((s) => s.expenses);
  const pendingSyncCount = usePrototypeStore((s) => s.pendingSyncCount);
  const license = usePrototypeStore((s) => s.license);
  const freeUsesUsed = usePrototypeStore((s) => s.freeUsesUsed);
  const freeUseLimit = usePrototypeStore((s) => s.remoteLicenseConfig.freeUseLimit);
  const remainingFreeUses = getRemainingFreeUses(license, freeUsesUsed);

  const todaySalesList = sales.filter((s) => isSameLocalDay(s.createdAt));
  const todayPurchasesList = purchases.filter((p) => isSameLocalDay(p.createdAt));
  const todayExpensesList = expenses.filter((e) => isSameLocalDay(e.expenseDate));

  const todaySalesTotal = todaySalesList.reduce((sum, s) => sum + s.totalAmount, 0);
  const todayPurchasesTotal = todayPurchasesList.reduce((sum, p) => sum + p.totalAmount, 0);
  const todayExpensesTotal = todayExpensesList.reduce((sum, e) => sum + e.amount, 0);
  const customerDebts = calculateTotalCustomerReceivables(customers, sales, payments);
  const supplierDebts = calculateTotalSupplierPayables(suppliers, purchases, payments);
  const { netProfit } = calculateSalesFinancials(todaySalesList, todayExpensesList);

  const lowStockProducts = products.filter(
    (p) => p.isActive && getStockStatus(p) !== 'ok'
  );

  const quickActions: Array<{
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    route: string;
  }> = [
    { label: t('dashboard.recordSale'), icon: 'cart-outline', route: '/(tabs)/sales' },
    { label: t('dashboard.recordPurchase'), icon: 'bag-add-outline', route: '/purchases' },
    { label: t('dashboard.addProduct'), icon: 'add-circle-outline', route: '/products/form' },
    { label: t('dashboard.addCustomer'), icon: 'person-add-outline', route: '/(tabs)/customers' },
    { label: t('dashboard.addExpense'), icon: 'wallet-outline', route: '/expenses' },
    { label: t('dashboard.recordPayment'), icon: 'cash-outline', route: '/debts' },
  ];

  const recentFeed = [
    ...sales.slice(0, 3).map((s) => ({
      id: s.id,
      icon: 'receipt-outline' as const,
      iconBg: Colors.primarySoft,
      iconColor: Colors.primaryDark,
      title: `${s.invoiceNumber} • ${s.items.length} items`,
      subtitle: formatDateTime(s.createdAt),
      amount: formatCurrency(s.totalAmount, shop.currency),
      badgeLabel: t(`sales.${s.paymentMethod}`),
      badgeTone: (s.paidAmount < s.totalAmount ? 'warning' : 'success') as 'warning' | 'success',
      route: '/(tabs)/sales',
    })),
    ...purchases.slice(0, 2).map((p) => ({
      id: p.id,
      icon: 'cube-outline' as const,
      iconBg: Colors.infoSoft,
      iconColor: Colors.info,
      title: p.purchaseNumber,
      subtitle: formatDateTime(p.createdAt),
      amount: formatCurrency(p.totalAmount, shop.currency),
      badgeLabel: t('purchases.title'),
      badgeTone: 'info' as const,
      route: '/purchases',
    })),
  ];

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.topBanner}>
          <View style={styles.bannerTopRow}>
            <View style={styles.shopTitleWrap}>
              <Text style={styles.shopName}>{shop.name}</Text>
              <Text style={styles.greeting}>
                {t('dashboard.greeting', { name: shop.ownerName })}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push('/settings')}
              style={styles.settingsBtn}
              accessibilityRole="button"
              accessibilityLabel={t('settings.title')}>
              <Ionicons name="settings-outline" size={20} color={Colors.textOnPrimary} />
            </Pressable>
          </View>

          <View style={styles.statusRow}>
            <View style={styles.statusPill}>
              <Ionicons name="cloud-offline-outline" size={14} color={Colors.primaryDark} />
              <Text style={styles.statusPillText}>{t('app.offlineReady')}</Text>
            </View>
            <Text style={styles.dateText}>{formatShortDate(new Date().toISOString())}</Text>
          </View>
        </View>

        <View style={styles.body}>
          {license.status !== 'active' ? (
            <Pressable
              onPress={() => router.push('/upgrade' as never)}
              style={styles.planBanner}
              accessibilityRole="button">
              <Ionicons name="sparkles-outline" size={18} color={Colors.primaryDark} />
              <Text style={styles.planBannerText}>
                {remainingFreeUses > 0 && license.status !== 'free_basic'
                  ? t('upgrade.dashboardTrialBanner', {
                      remaining: remainingFreeUses,
                      limit: freeUseLimit,
                    })
                  : t('upgrade.dashboardFreeBanner', { limit: freeUseLimit })}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.primaryDark} />
            </Pressable>
          ) : null}

          {products.length === 0 || sales.length === 0 ? (
            <AppCard style={styles.gettingStartedCard}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>{t('dashboard.gettingStartedTitle')}</Text>
                <Badge
                  label={t('dashboard.gettingStartedProgress', {
                    done: (products.length > 0 ? 1 : 0) + (sales.length > 0 ? 1 : 0),
                    total: 2,
                  })}
                  tone="primary"
                />
              </View>
              <Text style={styles.emptyNote}>{t('dashboard.gettingStartedSubtitle')}</Text>
              <View style={styles.checklist}>
                {[
                  {
                    done: products.length > 0,
                    label: t('dashboard.stepAddProduct'),
                    route: '/products/form',
                  },
                  {
                    done: sales.length > 0,
                    label: t('dashboard.stepRecordSale'),
                    route: '/(tabs)/sales',
                  },
                  {
                    done: customers.length > 0,
                    label: t('dashboard.stepAddCustomer'),
                    route: '/(tabs)/customers',
                  },
                ].map((step) => (
                  <Pressable
                    key={step.label}
                    accessibilityRole="button"
                    accessibilityState={{ checked: step.done }}
                    onPress={() => router.push(step.route as never)}
                    style={({ pressed }) => [styles.checkRow, pressed && styles.quickPressed]}>
                    <Ionicons
                      name={step.done ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={step.done ? Colors.success : Colors.primary}
                    />
                    <Text style={[styles.checkLabel, step.done && styles.checkLabelDone]}>
                      {step.label}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                  </Pressable>
                ))}
              </View>
            </AppCard>
          ) : null}

          <View style={styles.kpiGrid}>
            <SummaryCard
              title={t('dashboard.todaySales')}
              value={formatCurrency(todaySalesTotal, shop.currency)}
              icon="trending-up-outline"
              tone="success"
              onPress={() => router.push('/(tabs)/sales')}
            />
            <SummaryCard
              title={t('dashboard.todayPurchases')}
              value={formatCurrency(todayPurchasesTotal, shop.currency)}
              icon="bag-handle-outline"
              tone="info"
              onPress={() => router.push('/purchases')}
            />
            <SummaryCard
              title={t('dashboard.customerDebts')}
              value={formatCurrency(customerDebts, shop.currency)}
              icon="people-outline"
              tone="warning"
              onPress={() => router.push('/debts')}
            />
            <SummaryCard
              title={t('dashboard.supplierDebts')}
              value={formatCurrency(supplierDebts, shop.currency)}
              icon="business-outline"
              tone="error"
              onPress={() => router.push('/suppliers')}
            />
            <SummaryCard
              title={t('dashboard.todayExpenses')}
              value={formatCurrency(todayExpensesTotal, shop.currency)}
              icon="wallet-outline"
              tone="warning"
              onPress={() => router.push('/expenses')}
            />
            <SummaryCard
              title={t('dashboard.estimatedProfit')}
              value={formatCurrency(netProfit, shop.currency)}
              icon="stats-chart-outline"
              tone="primary"
              onPress={() => router.push('/reports')}
            />
          </View>

          <AppCard>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>{categoryDef.name}</Text>
              <Badge label={shop.businessSubcategoryKey?.replace(/_/g, ' ') || 'Active'} tone="primary" />
            </View>
            {featureConfig.enableExpiry ? (
              <Text style={styles.emptyNote}>
                {t('dashboard.expiryTracking', { count: expiringCount })}
              </Text>
            ) : null}
            {featureConfig.enableVariants ? (
              <Text style={styles.emptyNote}>
                {t('dashboard.variantsActive', { count: productVariants.length })}
              </Text>
            ) : null}
            {featureConfig.enableSerialImei ? (
              <Text style={styles.emptyNote}>
                {t('dashboard.serialStock', { count: inStockSerialsCount })}
              </Text>
            ) : null}
            {featureConfig.enableWholesalePricing ? (
              <Text style={styles.emptyNote}>
                {t('dashboard.wholesaleBulk', {
                  wholesaleCount: wholesaleReadyCount,
                  unitCount: productUnits.length,
                })}
              </Text>
            ) : null}
            {featureConfig.enableWeightLength ? (
              <Text style={styles.emptyNote}>
                {t('dashboard.weightLengthEnabled')}
              </Text>
            ) : null}
          </AppCard>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('dashboard.quickActions')}</Text>
            <View style={styles.quickGrid}>
              {quickActions.map((act) => (
                <Pressable
                  key={act.label}
                  onPress={() => router.push(act.route as never)}
                  style={({ pressed }) => [styles.quickBtn, pressed && styles.quickPressed]}>
                  <View style={styles.quickIconWrap}>
                    <Ionicons name={act.icon} size={20} color={Colors.primaryDark} />
                  </View>
                  <Text style={styles.quickLabel} numberOfLines={2}>
                    {act.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>{t('dashboard.lowStockAlerts')}</Text>
              <Pressable onPress={() => router.push('/inventory')}>
                <Text style={styles.linkText}>{t('common.viewAll')}</Text>
              </Pressable>
            </View>
            {products.length === 0 ? (
              <AppCard onPress={() => router.push('/products/form')}>
                <Text style={styles.emptyNote}>{t('dashboard.noProductsYet')}</Text>
              </AppCard>
            ) : lowStockProducts.length === 0 ? (
              <AppCard>
                <Text style={styles.emptyNote}>{t('dashboard.allStockHealthy')}</Text>
              </AppCard>
            ) : (
              <View style={styles.listGap}>
                {lowStockProducts.slice(0, 3).map((p) => {
                  const status = getStockStatus(p);
                  return (
                    <AppCard
                      key={p.id}
                      onPress={() => router.push(`/products/${p.id}`)}
                      style={styles.alertCard}>
                      <View style={styles.alertRow}>
                        <View style={styles.alertInfo}>
                          <Text style={styles.alertName}>{p.name}</Text>
                          <Text style={styles.alertMeta}>
                            {t('dashboard.stockMinRatio', {
                              current: p.currentStock,
                              min: p.minimumStock,
                              unit: p.unit,
                            })}
                          </Text>
                        </View>
                        <Badge
                          label={status === 'out' ? t('products.outOfStock') : t('products.lowStock')}
                          tone={status === 'out' ? 'error' : 'warning'}
                        />
                      </View>
                    </AppCard>
                  );
                })}
              </View>
            )}
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>{t('dashboard.recentTransactions')}</Text>
              <Pressable onPress={() => router.push('/reports')}>
                <Text style={styles.linkText}>{t('reports.title')}</Text>
              </Pressable>
            </View>
            {recentFeed.length === 0 ? (
              <AppCard>
                <Text style={styles.emptyNote}>{t('dashboard.noTransactions')}</Text>
              </AppCard>
            ) : (
              <View style={styles.listGap}>
                {recentFeed.map((item) => (
                  <TransactionRow
                    key={item.id}
                    icon={item.icon}
                    iconBg={item.iconBg}
                    iconColor={item.iconColor}
                    title={item.title}
                    subtitle={item.subtitle}
                    amount={item.amount}
                    badgeLabel={item.badgeLabel}
                    badgeTone={item.badgeTone}
                    onPress={() => router.push(item.route as never)}
                  />
                ))}
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.primary,
  },
  scroll: {
    backgroundColor: Colors.background,
    paddingBottom: Spacing.xxl,
  },
  topBanner: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xl,
    borderBottomLeftRadius: Radius.xl,
    borderBottomRightRadius: Radius.xl,
    gap: Spacing.md,
  },
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  shopTitleWrap: {
    flex: 1,
    gap: 2,
  },
  shopName: {
    fontSize: 21,
    fontWeight: '800',
    color: Colors.textOnPrimary,
  },
  greeting: {
    fontSize: 13,
    color: '#D1FAE5',
    fontWeight: '500',
  },
  settingsBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.full,
    flexShrink: 1,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primaryDark,
    flexShrink: 1,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ECFDF5',
  },
  body: {
    padding: Spacing.lg,
    gap: Spacing.xl,
  },
  planBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  planBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  section: {
    gap: Spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  sectionTitle: {
    ...Typography.h3,
    flex: 1,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  quickBtn: {
    width: '31%',
    minWidth: 84,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  quickPressed: {
    backgroundColor: Colors.primarySoft,
  },
  quickIconWrap: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.text,
    textAlign: 'center',
  },
  listGap: {
    gap: Spacing.sm,
  },
  alertCard: {
    padding: Spacing.md,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  alertInfo: {
    flex: 1,
    gap: 2,
  },
  alertName: {
    ...Typography.bodyMedium,
    fontSize: 14,
  },
  alertMeta: {
    ...Typography.caption,
    fontSize: 12,
  },
  gettingStartedCard: {
    gap: Spacing.sm,
    borderColor: Colors.primaryBorder,
    backgroundColor: Colors.primarySoft,
  },
  checklist: {
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  checkLabel: {
    flex: 1,
    ...Typography.bodyMedium,
    fontSize: 14,
  },
  checkLabelDone: {
    textDecorationLine: 'line-through',
    color: Colors.textMuted,
  },
  emptyNote: {
    ...Typography.caption,
    textAlign: 'center',
  },
});
