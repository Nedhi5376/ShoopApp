import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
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
import { EmptyState } from '@/components/ui/StateViews';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import {
  calculateSupplierPayable,
  calculateTotalSupplierPayables,
  formatCurrency,
} from '@/utils/format';

const supplierSchema = z.object({
  name: z.string().trim().min(2),
  phone: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
  openingDebt: z.string().optional(),
});

type SupplierForm = z.infer<typeof supplierSchema>;

export default function SuppliersScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  const suppliers = usePrototypeStore((s) => s.suppliers);
  const purchases = usePrototypeStore((s) => s.purchases);
  const payments = usePrototypeStore((s) => s.payments);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const addSupplier = usePrototypeStore((s) => s.addSupplier);
  const recordSupplierDebt = usePrototypeStore((s) => s.recordSupplierDebt);

  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SupplierForm>({
    resolver: zodResolver(supplierSchema),
    defaultValues: { name: '', phone: '', address: '', notes: '', openingDebt: '' },
  });

  const totalPayables = useMemo(
    () => calculateTotalSupplierPayables(suppliers, purchases, payments),
    [suppliers, purchases, payments]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return suppliers.filter(
      (s) =>
        q.length === 0 ||
        s.name.toLowerCase().includes(q) ||
        (s.phone && s.phone.toLowerCase().includes(q))
    );
  }, [suppliers, query]);

  const onSave = (values: SupplierForm) => {
    const { openingDebt, ...supplierData } = values;
    const created = addSupplier(supplierData);
    const debtAmount = Number(openingDebt);
    if (Number.isFinite(debtAmount) && debtAmount > 0) {
      recordSupplierDebt({ supplierId: created.id, amount: debtAmount });
    }
    reset();
    setModalOpen(false);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t('suppliers.title')}
        showBack
        rightSlot={
          <Pressable onPress={() => setModalOpen(true)} style={styles.addBtn}>
            <Ionicons name="add" size={22} color={Colors.textOnPrimary} />
          </Pressable>
        }
      />

      <View style={styles.topSection}>
        <AppCard style={styles.banner}>
          <Text style={styles.bannerLabel}>{t('debts.totalPayables')}</Text>
          <Text style={styles.bannerVal}>{formatCurrency(totalPayables, currency)}</Text>
        </AppCard>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={t('suppliers.searchPlaceholder')}
        />
      </View>

      {filtered.length === 0 ? (
        <EmptyState
          icon="business-outline"
          title={t('suppliers.emptyTitle')}
          description={t('suppliers.emptyDesc')}
          actionLabel={t('suppliers.addSupplier')}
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
              balance={calculateSupplierPayable(item.id, purchases, payments)}
              balanceLabel={t('suppliers.payableBalance')}
              settledLabel={t('customers.settled')}
              currency={currency}
              balanceTone="error"
              onPress={() => router.push(`/suppliers/${item.id}`)}
            />
          )}
        />
      )}

      <ModalSheet
        visible={modalOpen}
        title={t('suppliers.addSupplier')}
        onClose={() => setModalOpen(false)}>
        <Controller
          control={control}
          name="name"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('suppliers.title')}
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
            <AppInput label={t('common.address')} value={value ?? ''} onChangeText={onChange} />
          )}
        />
        <Controller
          control={control}
          name="openingDebt"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('suppliers.openingDebt')}
              value={value ?? ''}
              onChangeText={onChange}
              keyboardType="numeric"
              placeholder="0"
            />
          )}
        />
        <AppButton title={t('common.save')} onPress={handleSubmit(onSave)} />
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topSection: { padding: Spacing.lg, paddingBottom: Spacing.sm, gap: Spacing.md },
  banner: {
    backgroundColor: Colors.errorSoft,
    borderColor: '#FECACA',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  bannerLabel: { ...Typography.captionMedium, color: Colors.error, flex: 1 },
  bannerVal: { ...Typography.h2, color: Colors.error },
  listContent: { padding: Spacing.lg, paddingTop: Spacing.sm },
  sep: { height: Spacing.sm },
});
