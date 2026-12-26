import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { PartyCard } from '@/components/cards/PartyCard';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SearchBar } from '@/components/ui/SearchBar';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { EmptyState } from '@/components/ui/StateViews';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { canCreateCustomer, getEffectiveNowMs } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import {
  calculateCustomerDebt,
  calculateTotalCustomerReceivables,
  formatCurrency,
} from '@/utils/format';

const customerSchema = z.object({
  name: z.string().trim().min(2),
  phone: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
  openingDebt: z.string().optional(),
});

type CustomerForm = z.infer<typeof customerSchema>;

export default function CustomersScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { action } = useLocalSearchParams<{ action?: string }>();
  const { t } = useTranslation();

  const customers = usePrototypeStore((s) => s.customers);
  const sales = usePrototypeStore((s) => s.sales);
  const payments = usePrototypeStore((s) => s.payments);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const addCustomer = usePrototypeStore((s) => s.addCustomer);
  const recordCustomerDebt = usePrototypeStore((s) => s.recordCustomerDebt);

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'debtors'>('all');
  const [modalOpen, setModalOpen] = useState(action === 'add');
  const [limitError, setLimitError] = useState<string | undefined>();

  useEffect(() => {
    if (action === 'add') {
      setModalOpen(true);
    }
  }, [action]);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CustomerForm>({
    resolver: zodResolver(customerSchema),
    defaultValues: { name: '', phone: '', address: '', notes: '', openingDebt: '' },
  });

  const totalReceivables = useMemo(
    () => calculateTotalCustomerReceivables(customers, sales, payments),
    [customers, sales, payments]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      const matchesQuery =
        q.length === 0 ||
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q));
      if (!matchesQuery) return false;
      if (filterMode === 'debtors') {
        return calculateCustomerDebt(c.id, sales, payments) > 0;
      }
      return true;
    });
  }, [customers, query, filterMode, sales, payments]);

  const closeModal = () => {
    setLimitError(undefined);
    setModalOpen(false);
    if (action === 'add' && typeof router.setParams === 'function') {
      router.setParams({ action: undefined });
    }
  };

  const onSave = (values: CustomerForm) => {
    const allowed = canCreateCustomer(
      license,
      customers.length,
      getEffectiveNowMs(lastSeenTimestamp),
      trialDays
    );
    if (!allowed.ok) {
      setLimitError(allowed.error.message);
      return;
    }
    setLimitError(undefined);
    const { openingDebt, ...customerData } = values;
    const created = addCustomer(customerData);
    const debtText = openingDebt?.trim() ?? '';
    const debtAmount = debtText ? Number(debtText) : 0;
    if (Number.isFinite(debtAmount) && debtAmount > 0) {
      recordCustomerDebt({ customerId: created.id, amount: debtAmount });
    }
    reset();
    closeModal();
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t('customers.creditTabTitle')}
        showBack
        rightSlot={
          <Pressable
            onPress={() => {
              setLimitError(undefined);
              setModalOpen(true);
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('customers.addCustomer')}
            testID="add-customer-btn"
            style={styles.addBtn}>
            <Ionicons name="person-add-outline" size={20} color={Colors.textOnPrimary} />
          </Pressable>
        }
      />

      <View style={styles.topSection}>
        <AppCard style={styles.summaryBanner}>
          <View>
            <Text style={styles.bannerLabel}>{t('debts.totalReceivables')}</Text>
            <Text style={styles.bannerVal}>{formatCurrency(totalReceivables, currency)}</Text>
          </View>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/debts', params: { tab: 'payables' } } as never)
            }
            style={styles.supplierDebtPill}>
            <Text style={styles.supplierDebtPillText}>{t('customers.supplierDebtsLink')}</Text>
            <Ionicons name="chevron-forward" size={14} color={Colors.primaryDark} />
          </Pressable>
        </AppCard>
        <SegmentedTabs<'all' | 'debtors'>
          selected={filterMode}
          onSelect={setFilterMode}
          options={[
            { value: 'all', label: t('customers.filterAll') },
            { value: 'debtors', label: t('customers.filterDebtors') },
          ]}
        />
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={t('customers.searchPlaceholder')}
        />
      </View>

      {filtered.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={t('customers.emptyTitle')}
          description={t('customers.emptyDesc')}
          actionLabel={t('customers.addCustomer')}
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          renderItem={({ item }) => (
            <PartyCard
              name={item.name}
              phone={item.phone}
              address={item.address}
              balance={calculateCustomerDebt(item.id, sales, payments)}
              balanceLabel={t('customers.outstandingDebt')}
              settledLabel={t('customers.settled')}
              currency={currency}
              onPress={() => router.push(`/customers/${item.id}`)}
            />
          )}
        />
      )}

      <ModalSheet
        visible={modalOpen}
        title={t('customers.addCustomer')}
        onClose={closeModal}>
        {limitError ? (
          <View style={styles.limitBanner}>
            <Text style={styles.limitText}>{limitError}</Text>
            <AppButton
              title={t('settings.upgradeToPremium')}
              variant="secondary"
              compact
              onPress={() => {
                setModalOpen(false);
                router.push('/pay' as never);
              }}
            />
          </View>
        ) : null}
        <Controller
          control={control}
          name="name"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('customers.title')}
              value={value}
              onChangeText={onChange}
              required
              error={errors.name ? t('validation.minChars', { count: 2 }) : undefined}
            />
          )}
        />
        <Controller
          control={control}
          name="phone"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('common.phone')}
              value={value ?? ''}
              onChangeText={onChange}
              keyboardType="phone-pad"
            />
          )}
        />
        <Controller
          control={control}
          name="address"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('common.address')}
              value={value ?? ''}
              onChangeText={onChange}
            />
          )}
        />
        <Controller
          control={control}
          name="openingDebt"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('customers.openingDebt')}
              value={value ?? ''}
              onChangeText={onChange}
              keyboardType="numeric"
              placeholder="0"
            />
          )}
        />
        <Controller
          control={control}
          name="notes"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('common.notes')}
              value={value ?? ''}
              onChangeText={onChange}
              multiline
            />
          )}
        />
        <AppButton title={t('common.save')} onPress={handleSubmit(onSave)} />
      </ModalSheet>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topSection: {
    padding: Spacing.lg,
    paddingBottom: Spacing.sm,
    gap: Spacing.md,
  },
  summaryBanner: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primaryBorder,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  bannerLabel: {
    ...Typography.captionMedium,
    color: Colors.primaryDark,
    flex: 1,
  },
  bannerVal: {
    ...Typography.h2,
    color: Colors.primaryDark,
  },
  supplierDebtPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  supplierDebtPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primaryDark,
    flexShrink: 1,
  },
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
  segActive: {
    backgroundColor: Colors.primary,
  },
  segTxt: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  segTxtActive: {
    color: Colors.textOnPrimary,
  },
  listContent: {
    padding: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  sep: {
    height: Spacing.sm,
  },
  limitBanner: {
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: Colors.warning,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  limitText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
});
