import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PartyCard } from '@/components/cards/PartyCard';
import { AppCard } from '@/components/ui/AppCard';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { EmptyState } from '@/components/ui/StateViews';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import {
  calculateCustomerDebt,
  calculateSupplierPayable,
  calculateTotalCustomerReceivables,
  calculateTotalSupplierPayables,
  formatCurrency,
} from '@/utils/format';

export default function DebtsCenterScreen({ isTab = false }: { isTab?: boolean }) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const { t } = useTranslation();

  const customers = usePrototypeStore((s) => s.customers);
  const suppliers = usePrototypeStore((s) => s.suppliers);
  const sales = usePrototypeStore((s) => s.sales);
  const purchases = usePrototypeStore((s) => s.purchases);
  const payments = usePrototypeStore((s) => s.payments);
  const currency = usePrototypeStore((s) => s.shop.currency);

  const [tab, setTab] = useState<'receivables' | 'payables'>(
    tabParam === 'payables' ? 'payables' : 'receivables'
  );

  useEffect(() => {
    if (tabParam === 'payables' || tabParam === 'receivables') {
      setTab(tabParam);
    }
  }, [tabParam]);

  const totalReceivables = calculateTotalCustomerReceivables(customers, sales, payments);
  const totalPayables = calculateTotalSupplierPayables(suppliers, purchases, payments);

  const debtors = customers.filter((c) => calculateCustomerDebt(c.id, sales, payments) > 0);
  const creditors = suppliers.filter(
    (s) => calculateSupplierPayable(s.id, purchases, payments) > 0
  );

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('debts.title')} showBack={!isTab} showMenu={isTab} />

      <View style={styles.top}>
        <SegmentedTabs<'receivables' | 'payables'>
          selected={tab}
          onSelect={setTab}
          options={[
            { value: 'receivables', label: t('debts.receivablesTab') },
            { value: 'payables', label: t('debts.payablesTab') },
          ]}
        />

        <AppCard style={styles.banner}>
          <Text style={styles.bannerLabel}>
            {tab === 'receivables' ? t('debts.totalReceivables') : t('debts.totalPayables')}
          </Text>
          <Text
            style={[
              styles.bannerVal,
              { color: tab === 'receivables' ? Colors.warning : Colors.error },
            ]}>
            {formatCurrency(tab === 'receivables' ? totalReceivables : totalPayables, currency)}
          </Text>
        </AppCard>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {tab === 'receivables' ? (
          debtors.length === 0 ? (
            <EmptyState icon="checkmark-done-outline" title={t('debts.noDebts')} />
          ) : (
            debtors.map((c) => (
              <PartyCard
                key={c.id}
                name={c.name}
                phone={c.phone}
                address={c.address}
                balance={calculateCustomerDebt(c.id, sales, payments)}
                balanceLabel={t('customers.outstandingDebt')}
                settledLabel={t('customers.settled')}
                currency={currency}
                onPress={() => router.push(`/customers/${c.id}`)}
              />
            ))
          )
        ) : creditors.length === 0 ? (
          <EmptyState icon="checkmark-done-outline" title={t('debts.noDebts')} />
        ) : (
          creditors.map((s) => (
            <PartyCard
              key={s.id}
              name={s.name}
              phone={s.phone}
              address={s.address}
              balance={calculateSupplierPayable(s.id, purchases, payments)}
              balanceLabel={t('suppliers.payableBalance')}
              settledLabel={t('customers.settled')}
              currency={currency}
              balanceTone="error"
              onPress={() => router.push(`/suppliers/${s.id}`)}
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  top: { padding: Spacing.lg, paddingBottom: Spacing.sm, gap: Spacing.md },
  segRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    padding: 4,
    borderRadius: Radius.md,
  },
  segBtn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.sm,
  },
  segActive: { backgroundColor: Colors.primary },
  segTxt: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, textAlign: 'center' },
  segTxtActive: { color: Colors.textOnPrimary },
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  bannerLabel: { ...Typography.captionMedium, flex: 1 },
  bannerVal: { ...Typography.h2 },
  list: { padding: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.sm },
});
