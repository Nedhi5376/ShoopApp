import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SummaryCard } from '@/components/cards/SummaryCard';
import { TransactionRow } from '@/components/cards/TransactionRow';
import { useDrawer } from '@/components/navigation/AppDrawer';
import { AppCard } from '@/components/ui/AppCard';
import { Badge } from '@/components/ui/Badge';
import { resolveCategoryDef, resolveFeatureConfig } from '@/constants/businessCategories';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { getEffectiveNowMs, getRemainingTrialDays } from '@/services/licensePolicy';
import {
  fetchPaymentAccounts,
  syncRemotePaymentStatusInBackground,
} from '@/services/manualPaymentService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import {
  calculateSalesFinancials,
  calculateTotalCustomerReceivables,
  calculateTotalSupplierPayables,
  formatCurrency,
  formatDateTime,
  formatShortDate,
  getStockStatus,
  isOpeningDebt,
  isSameLocalDay,
} from '@/utils/format';

export default function DashboardScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { openDrawer } = useDrawer();
  const { colors, typography: Typography } = useAppTheme();
  const Colors = colors;
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const [refreshing, setRefreshing] = useState(false);

  const shop = usePrototypeStore((s) => s.shop);
  const syncRemoteLicenseStatus = usePrototypeStore((s) => s.syncRemoteLicenseStatus);
  const products = usePrototypeStore((s) => s.products);
  const productVariants = usePrototypeStore((s) => s.productVariants);
  const productUnits = usePrototypeStore((s) => s.productUnits);
  const productSerials = usePrototypeStore((s) => s.productSerials);
  const customers = usePrototypeStore((s) => s.customers);
  const suppliers = usePrototypeStore((s) => s.suppliers);
  const sales = usePrototypeStore((s) => s.sales);
  const purchases = usePrototypeStore((s) => s.purchases);
  const payments = usePrototypeStore((s) => s.payments);
  const expenses = usePrototypeStore((s) => s.expenses);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);

  const categoryDef = resolveCategoryDef(shop.businessType);
  const featureConfig = resolveFeatureConfig(shop.businessType, shop.featureConfig);
  const expiringCount = products.filter((p) => Boolean(p.expiryDate)).length;
  const inStockSerialsCount = productSerials.filter((s) => s.status === 'in_stock').length;
  const wholesaleReadyCount = products.filter((p) => p.wholesalePrice !== undefined).length;
  const remainingTrialDays = getRemainingTrialDays(license, getEffectiveNowMs(lastSeenTimestamp));

  const todaySalesList = sales.filter(
    (s) => isSameLocalDay(s.createdAt) && !isOpeningDebt(s.invoiceNumber)
  );
  const todayPurchasesList = purchases.filter(
    (p) => isSameLocalDay(p.createdAt) && !isOpeningDebt(p.purchaseNumber)
  );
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
    tintBg: string;
    tintColor: string;
    route: string | { pathname: string; params?: Record<string, string> };
  }> = [
    {
      label: t('dashboard.recordSale'),
      icon: 'cart-outline',
      tintBg: Colors.primarySoft,
      tintColor: Colors.primaryDark,
      route: '/(tabs)/sales',
    },
    {
      label: t('dashboard.recordPurchase'),
      icon: 'bag-add-outline',
      tintBg: Colors.infoSoft,
      tintColor: Colors.info,
      route: '/purchases',
    },
    {
      label: t('dashboard.addProduct'),
      icon: 'add-circle-outline',
      tintBg: Colors.primarySoft,
      tintColor: Colors.primaryDark,
      route: '/products/form',
    },
    {
      label: t('dashboard.addCustomer'),
      icon: 'person-add-outline',
      tintBg: Colors.surfaceMuted,
      tintColor: Colors.text,
      route: { pathname: '/customers', params: { action: 'add' } },
    },
    {
      label: t('dashboard.addExpense'),
      icon: 'wallet-outline',
      tintBg: Colors.warningSoft,
      tintColor: Colors.warning,
      route: '/expenses',
    },
    {
      label: t('dashboard.recordPayment'),
      icon: 'cash-outline',
      tintBg: Colors.successSoft,
      tintColor: Colors.success,
      route: '/debts',
    },
  ];

  const recentFeed = [
    ...sales.slice(0, 5).map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      icon: 'receipt-outline' as const,
      iconBg: Colors.primarySoft,
      iconColor: Colors.primaryDark,
      title: `${s.invoiceNumber} • ${t('dashboard.itemsCount', { count: s.items.length })}`,
      subtitle: formatDateTime(s.createdAt),
      amount: formatCurrency(s.totalAmount, shop.currency),
      badgeLabel: t(`sales.${s.paymentMethod}`),
      badgeTone: (s.paidAmount < s.totalAmount ? 'warning' : 'success') as 'warning' | 'success',
      route: { pathname: '/(tabs)/sales', params: { tab: 'history' } },
    })),
    ...purchases.slice(0, 5).map((p) => ({
      id: p.id,
      createdAt: p.createdAt,
      icon: 'cube-outline' as const,
      iconBg: Colors.infoSoft,
      iconColor: Colors.info,
      title: p.purchaseNumber,
      subtitle: formatDateTime(p.createdAt),
      amount: formatCurrency(p.totalAmount, shop.currency),
      badgeLabel: t('purchases.title'),
      badgeTone: 'info' as const,
      route: { pathname: '/purchases', params: { tab: 'history' } },
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);

  const featureTags: string[] = [];
  if (featureConfig.enableExpiry) {
    featureTags.push(t('dashboard.expiryTracking', { count: expiringCount }));
  }
  if (featureConfig.enableVariants) {
    featureTags.push(t('dashboard.variantsActive', { count: productVariants.length }));
  }
  if (featureConfig.enableSerialImei) {
    featureTags.push(t('dashboard.serialStock', { count: inStockSerialsCount }));
  }
  if (featureConfig.enableWholesalePricing) {
    featureTags.push(
      t('dashboard.wholesaleBulk', {
        wholesaleCount: wholesaleReadyCount,
        unitCount: productUnits.length,
      })
    );
  }
  if (featureConfig.enableWeightLength) {
    featureTags.push(t('dashboard.weightLengthEnabled'));
  }

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchPaymentAccounts();
      await syncRemotePaymentStatusInBackground(
        (remote) => {
          syncRemoteLicenseStatus(
            remote.subscriptionStatus,
            remote.subscriptionFee,
            remote.currency,
            remote.trialEndsAt,
            remote.serverTime ? Date.parse(remote.serverTime) : undefined
          );
        },
        undefined,
        shop.id
      );
    } finally {
      setRefreshing(false);
    }
  }, [shop.id, syncRemoteLicenseStatus]);

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <StatusBar style="light" />
      <ScrollView
        style={[styles.scrollView, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={Colors.textOnPrimary}
            colors={[Colors.primary]}
          />
        }>
        {/* Original rich Emerald brand header with top-left hamburger menu */}
        <View style={styles.topBanner}>
          <View style={styles.headerTop}>
            <Pressable
              onPress={openDrawer}
              hitSlop={6}
              testID="header-menu-btn"
              style={({ pressed }) => [styles.menuBtn, pressed && styles.btnPressed]}
              accessibilityRole="button"
              accessibilityLabel={t('drawer.openMenu', { defaultValue: 'Open menu' })}>
              <Ionicons name="menu" size={22} color={Colors.textOnPrimary} />
            </Pressable>
            <View style={styles.shopTitleWrap}>
              <Text style={styles.shopName} numberOfLines={1}>
                {shop.name}
              </Text>
              <Text style={styles.greeting} numberOfLines={1}>
                {t('dashboard.greeting', { name: shop.ownerName })}
              </Text>
            </View>
          </View>

          <View style={styles.statusRow}>
            <View style={styles.datePill}>
              <Ionicons name="calendar-outline" size={12} color={Colors.onPrimaryMuted} />
              <Text style={styles.dateText} numberOfLines={1}>
                {formatShortDate(new Date().toISOString())}
              </Text>
            </View>

            <Pressable
              onPress={() => router.push('/sync' as never)}
              accessibilityRole="button"
              accessibilityLabel={t('app.offlineReady')}
              style={({ pressed }) => [styles.statusPill, pressed && styles.btnPressed]}>
              <Ionicons name="cloud-offline-outline" size={13} color={Colors.primaryDark} />
              <Text style={styles.statusPillText} numberOfLines={1}>
                {t('app.offlineReady')}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.body}>
          {/* Tier 1: Elevated Daily Financial Overview overlapping emerald header */}
          <AppCard padded={false} style={styles.heroCard}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(tabs)/sales')}
              style={({ pressed }) => [styles.heroTop, pressed && styles.rowPressed]}>
              <View style={styles.heroAccent} />
              <View style={styles.heroMain}>
                <View style={styles.heroLabelRow}>
                  <Text style={styles.heroLabel}>{t('dashboard.todaySales')}</Text>
                  <Badge
                    label={`${todaySalesList.length} ${t('sales.title')}`}
                    tone="primary"
                  />
                </View>
                <Text style={styles.heroValue} numberOfLines={1} adjustsFontSizeToFit>
                  {formatCurrency(todaySalesTotal, shop.currency)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
            </Pressable>

            <View style={styles.hairline} />

            <View style={styles.heroSubRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/reports')}
                style={({ pressed }) => [styles.heroSubCell, pressed && styles.rowPressed]}>
                <View style={styles.heroSubHeader}>
                  <View style={[styles.heroMiniIcon, { backgroundColor: Colors.primarySoft }]}>
                    <Ionicons name="stats-chart-outline" size={12} color={Colors.primaryDark} />
                  </View>
                  <Text style={styles.heroSubLabel} numberOfLines={1}>
                    {t('dashboard.estimatedProfit')}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.heroSubValue,
                    { color: netProfit >= 0 ? Colors.success : Colors.error },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {formatCurrency(netProfit, shop.currency)}
                </Text>
              </Pressable>

              <View style={styles.verticalDivider} />

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/expenses')}
                style={({ pressed }) => [styles.heroSubCell, pressed && styles.rowPressed]}>
                <View style={styles.heroSubHeader}>
                  <View style={[styles.heroMiniIcon, { backgroundColor: Colors.warningSoft }]}>
                    <Ionicons name="wallet-outline" size={12} color={Colors.warning} />
                  </View>
                  <Text style={styles.heroSubLabel} numberOfLines={1}>
                    {t('dashboard.todayExpenses')}
                  </Text>
                </View>
                <Text
                  style={[styles.heroSubValue, { color: Colors.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {formatCurrency(todayExpensesTotal, shop.currency)}
                </Text>
              </Pressable>
            </View>
          </AppCard>

          {license.status !== 'active' ? (
            <Pressable
              onPress={() => router.push('/upgrade' as never)}
              style={({ pressed }) => [styles.planBanner, pressed && styles.planBannerPressed]}
              accessibilityRole="button">
              <View style={styles.planIconWrap}>
                <Ionicons name="sparkles-outline" size={15} color={Colors.primaryDark} />
              </View>
              <Text style={styles.planBannerText}>
                {remainingTrialDays > 0 && license.status !== 'free_basic'
                  ? t('upgrade.dashboardTrialBanner', {
                      remaining: remainingTrialDays,
                      limit: trialDays,
                    })
                  : t('upgrade.dashboardFreeBanner', { limit: trialDays })}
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
                    done:
                      (products.length > 0 ? 1 : 0) +
                      (sales.length > 0 ? 1 : 0) +
                      (customers.length > 0 ? 1 : 0),
                    total: 3,
                  })}
                  tone="primary"
                />
              </View>
              <Text style={styles.checklistSubtitle}>{t('dashboard.gettingStartedSubtitle')}</Text>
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
                    route: { pathname: '/customers', params: { action: 'add' } },
                  },
                ].map((step) => (
                  <Pressable
                    key={step.label}
                    accessibilityRole="button"
                    accessibilityState={{ checked: step.done }}
                    onPress={() => router.push(step.route as never)}
                    style={({ pressed }) => [styles.checkRow, pressed && styles.rowPressed]}>
                    <Ionicons
                      name={step.done ? 'checkmark-circle' : 'ellipse-outline'}
                      size={21}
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

        {/* Tier 2: Balances & Today's Purchases */}
        <View style={styles.kpiSection}>
          <View style={styles.kpiRow}>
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
          </View>

          <AppCard
            onPress={() => router.push('/purchases')}
            style={styles.purchaseStripCard}>
            <View style={styles.purchaseStripLeft}>
              <View style={[styles.stripIcon, { backgroundColor: Colors.infoSoft }]}>
                <Ionicons name="bag-handle-outline" size={18} color={Colors.info} />
              </View>
              <View style={styles.purchaseStripMeta}>
                <Text style={styles.stripTitle}>{t('dashboard.todayPurchases')}</Text>
                <Text style={styles.stripSub}>
                  {todayPurchasesList.length} {t('purchases.title')}
                </Text>
              </View>
            </View>
            <View style={styles.purchaseStripRight}>
              <Text style={styles.stripValue} numberOfLines={1}>
                {formatCurrency(todayPurchasesTotal, shop.currency)}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
            </View>
          </AppCard>
        </View>

        {/* Quick Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('dashboard.quickActions')}</Text>
          <View style={styles.quickGrid}>
            {quickActions.map((act) => (
              <Pressable
                key={act.label}
                accessibilityRole="button"
                onPress={() => router.push(act.route as never)}
                style={({ pressed }) => [styles.quickBtn, pressed && styles.rowPressed]}>
                <View style={[styles.quickIconWrap, { backgroundColor: act.tintBg }]}>
                  <Ionicons name={act.icon} size={19} color={act.tintColor} />
                </View>
                <Text style={styles.quickLabel} numberOfLines={2}>
                  {act.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Low Stock Alerts */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWrap}>
              <Text style={styles.sectionTitle}>{t('dashboard.lowStockAlerts')}</Text>
              {lowStockProducts.length > 0 ? (
                <Badge label={String(lowStockProducts.length)} tone="warning" />
              ) : null}
            </View>
            <Pressable
              hitSlop={8}
              onPress={() =>
                router.push({ pathname: '/inventory', params: { filter: 'low' } } as never)
              }>
              <Text style={styles.linkText}>{t('common.viewAll')}</Text>
            </Pressable>
          </View>
          {products.length === 0 ? (
            <AppCard onPress={() => router.push('/products/form')}>
              <Text style={styles.emptyNote}>{t('dashboard.noProductsYet')}</Text>
            </AppCard>
          ) : lowStockProducts.length === 0 ? (
            <AppCard style={styles.healthyCard}>
              <Ionicons name="checkmark-circle-outline" size={18} color={Colors.success} />
              <Text style={styles.healthyText}>{t('dashboard.allStockHealthy')}</Text>
            </AppCard>
          ) : (
            <View style={styles.listGap}>
              {lowStockProducts.slice(0, 3).map((p) => {
                const status = getStockStatus(p);
                const isOut = status === 'out';
                return (
                  <AppCard
                    key={p.id}
                    padded={false}
                    onPress={() => router.push(`/products/${p.id}`)}
                    style={styles.alertCard}>
                    <View
                      style={[
                        styles.alertBar,
                        { backgroundColor: isOut ? Colors.error : Colors.warning },
                      ]}
                    />
                    <View style={styles.alertInner}>
                      <View style={styles.alertInfo}>
                        <Text style={styles.alertName} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={styles.alertMeta}>
                          {t('dashboard.stockMinRatio', {
                            current: p.currentStock,
                            min: p.minimumStock,
                            unit: p.unit,
                          })}
                        </Text>
                      </View>
                      <Badge
                        label={isOut ? t('products.outOfStock') : t('products.lowStock')}
                        tone={isOut ? 'error' : 'warning'}
                      />
                    </View>
                  </AppCard>
                );
              })}
            </View>
          )}
        </View>

        {/* Recent Transactions */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>{t('dashboard.recentTransactions')}</Text>
            <Pressable
              hitSlop={8}
              onPress={() =>
                router.push({ pathname: '/(tabs)/sales', params: { tab: 'history' } } as never)
              }>
              <Text style={styles.linkText}>{t('common.viewAll')}</Text>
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

        {/* Compact Business Profile & Active Features */}
        <AppCard style={styles.profileCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.profileTitleRow}>
              <Ionicons name="storefront-outline" size={16} color={Colors.primaryDark} />
              <Text style={styles.profileTitle} numberOfLines={1}>
                {categoryDef.name}
              </Text>
            </View>
            <Badge
              label={shop.businessSubcategoryKey?.replace(/_/g, ' ') || 'Active'}
              tone="neutral"
            />
          </View>
          {featureTags.length > 0 ? (
            <View style={styles.featureList}>
              {featureTags.map((tag) => (
                <View key={tag} style={styles.featureRow}>
                  <View style={styles.featureDot} />
                  <Text style={styles.featureText}>{tag}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </AppCard>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.primary,
  },
  scrollView: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    paddingBottom: Spacing.xxl,
  },
  topBanner: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: 42,
    borderBottomLeftRadius: Radius.xl + 4,
    borderBottomRightRadius: Radius.xl + 4,
    gap: Spacing.md,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
  },
  shopTitleWrap: {
    flex: 1,
    gap: 2,
  },
  shopName: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: Colors.textOnPrimary,
  },
  greeting: {
    fontSize: 13,
    color: Colors.onPrimaryMuted,
    fontWeight: '500',
  },
  menuBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPressed: {
    opacity: 0.78,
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
    gap: 5,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.full,
    flexShrink: 1,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Colors.primaryDark,
    flexShrink: 1,
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryDark,
  },
  dateText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Colors.primarySoft,
  },
  body: {
    paddingHorizontal: Spacing.lg,
    marginTop: -28,
    gap: Spacing.lg,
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
  planBannerPressed: {
    backgroundColor: Colors.onPrimaryMuted,
  },
  planIconWrap: {
    width: 28,
    height: 28,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  gettingStartedCard: {
    gap: Spacing.sm,
    borderLeftWidth: 3,
    borderLeftColor: Colors.primary,
  },
  checklistSubtitle: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  checklist: {
    gap: Spacing.xs,
    marginTop: 2,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rowPressed: {
    backgroundColor: Colors.surfaceMuted,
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
  heroCard: {
    overflow: 'hidden',
    borderColor: Colors.primaryBorder,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.lg,
    paddingRight: Spacing.md,
    gap: Spacing.md,
  },
  heroAccent: {
    width: 4,
    alignSelf: 'stretch',
    backgroundColor: Colors.primary,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  heroMain: {
    flex: 1,
    gap: 4,
  },
  heroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  heroLabel: {
    ...Typography.captionMedium,
    color: Colors.textSecondary,
  },
  heroValue: {
    ...Typography.numeric,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: Colors.primaryDark,
  },
  hairline: {
    height: 1,
    backgroundColor: Colors.border,
  },
  heroSubRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: Colors.background,
  },
  heroSubCell: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    gap: 5,
  },
  verticalDivider: {
    width: 1,
    backgroundColor: Colors.border,
  },
  heroSubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroMiniIcon: {
    width: 22,
    height: 22,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSubLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
    flexShrink: 1,
  },
  heroSubValue: {
    ...Typography.numeric,
    fontSize: 16,
    fontWeight: '700',
  },
  kpiSection: {
    gap: Spacing.sm,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  purchaseStripCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  purchaseStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
    flex: 1,
  },
  stripIcon: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  purchaseStripMeta: {
    flex: 1,
    gap: 1,
  },
  stripTitle: {
    ...Typography.bodyMedium,
    fontSize: 14,
  },
  stripSub: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  purchaseStripRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  stripValue: {
    ...Typography.numeric,
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  section: {
    gap: Spacing.sm + 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  sectionTitle: {
    ...Typography.h3,
    fontSize: 15,
    color: Colors.text,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  quickBtn: {
    width: '31%',
    minWidth: 84,
    flexGrow: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xs + 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 82,
  },
  quickIconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.text,
    textAlign: 'center',
    lineHeight: 15,
  },
  listGap: {
    gap: Spacing.sm,
  },
  healthyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.successSoft,
    borderColor: Colors.successBorder,
  },
  healthyText: {
    ...Typography.captionMedium,
    color: Colors.success,
    flex: 1,
  },
  alertCard: {
    flexDirection: 'row',
    overflow: 'hidden',
  },
  alertBar: {
    width: 4,
  },
  alertInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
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
    ...Typography.numeric,
    fontSize: 12,
    color: Colors.textMuted,
  },
  profileCard: {
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
  },
  profileTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  profileTitle: {
    ...Typography.bodyMedium,
    fontSize: 14,
    flexShrink: 1,
  },
  featureList: {
    gap: 4,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  featureDot: {
    width: 5,
    height: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
  },
  featureText: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    flex: 1,
  },
  emptyNote: {
    ...Typography.caption,
    textAlign: 'center',
    color: Colors.textMuted,
  },
});
