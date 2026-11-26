import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { TransactionRow } from '@/components/cards/TransactionRow';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { EmptyState } from '@/components/ui/StateViews';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { PaymentMethod } from '@/types/domain';
import {
  calculateSupplierPayable,
  formatCurrency,
  formatDateTime,
} from '@/utils/format';

type DirectMethod = Exclude<PaymentMethod, 'credit'>;

export default function SupplierDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();

  const supplier = usePrototypeStore((s) => s.suppliers.find((x) => x.id === id));
  const purchases = usePrototypeStore((s) => s.purchases);
  const payments = usePrototypeStore((s) => s.payments);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const recordPayment = usePrototypeStore((s) => s.recordPayment);

  const [payOpen, setPayOpen] = useState(false);
  const [amountText, setAmountText] = useState('');
  const [method, setMethod] = useState<DirectMethod>('cash');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | undefined>();

  const supplierPurchases = useMemo(
    () => purchases.filter((p) => p.supplierId === id),
    [purchases, id]
  );
  const supplierPayments = useMemo(
    () =>
      payments.filter(
        (p) => p.counterpartyType === 'supplier' && p.counterpartyId === id
      ),
    [payments, id]
  );
  const payable = useMemo(
    () => (id ? calculateSupplierPayable(id, purchases, payments) : 0),
    [id, purchases, payments]
  );

  if (!supplier) {
    return (
      <View style={styles.container}>
        <ScreenHeader title={t('suppliers.details')} showBack />
        <EmptyState title={t('suppliers.emptyTitle')} />
      </View>
    );
  }

  const handlePay = () => {
    const amount = Number(amountText);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('validation.positive'));
      return;
    }
    recordPayment({
      counterpartyType: 'supplier',
      counterpartyId: supplier.id,
      amount,
      paymentMethod: method,
      notes: notes.trim() || undefined,
    });
    setAmountText('');
    setNotes('');
    setError(undefined);
    setPayOpen(false);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={supplier.name} subtitle={supplier.phone} showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <AppCard style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>{t('suppliers.payableBalance')}</Text>
          <Text style={styles.balanceVal}>{formatCurrency(payable, currency)}</Text>
          <AppButton
            title={t('suppliers.recordPayment')}
            onPress={() => {
              setAmountText(payable > 0 ? String(payable) : '');
              setPayOpen(true);
            }}
          />
        </AppCard>

        <Text style={styles.sectionTitle}>{t('suppliers.purchaseHistory')}</Text>
        {supplierPurchases.length === 0 ? (
          <AppCard>
            <Text style={styles.muted}>{t('common.noData')}</Text>
          </AppCard>
        ) : (
          supplierPurchases.map((p) => {
            const unpaid = p.totalAmount - p.paidAmount;
            return (
              <TransactionRow
                key={p.id}
                icon="bag-handle-outline"
                iconBg={Colors.infoSoft}
                iconColor={Colors.info}
                title={p.purchaseNumber}
                subtitle={formatDateTime(p.createdAt)}
                amount={formatCurrency(p.totalAmount, currency)}
                badgeLabel={
                  unpaid > 0
                    ? `${t('common.balance')}: ${formatCurrency(unpaid, currency)}`
                    : t('common.paid')
                }
                badgeTone={unpaid > 0 ? 'warning' : 'success'}
              />
            );
          })
        )}

        <Text style={styles.sectionTitle}>{t('suppliers.paymentHistory')}</Text>
        {supplierPayments.length === 0 ? (
          <AppCard>
            <Text style={styles.muted}>{t('common.noData')}</Text>
          </AppCard>
        ) : (
          supplierPayments.map((p) => (
            <TransactionRow
              key={p.id}
              icon="cash-outline"
              iconBg={Colors.successSoft}
              iconColor={Colors.success}
              title={t(`sales.${p.paymentMethod}`)}
              subtitle={`${formatDateTime(p.paymentDate)}${p.notes ? ` • ${p.notes}` : ''}`}
              amount={`-${formatCurrency(p.amount, currency)}`}
              badgeLabel={t('common.paid')}
              badgeTone="success"
            />
          ))
        )}
      </ScrollView>

      <ModalSheet
        visible={payOpen}
        title={t('suppliers.recordPayment')}
        onClose={() => setPayOpen(false)}>
        <AppInput
          label={t('suppliers.paymentAmount')}
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="numeric"
          required
          error={error}
        />
        <ChipSelector<DirectMethod>
          selected={method}
          onSelect={setMethod}
          options={[
            { value: 'cash', label: t('sales.cash') },
            { value: 'mobile_money', label: t('sales.mobile_money') },
            { value: 'bank_transfer', label: t('sales.bank_transfer') },
          ]}
        />
        <AppInput
          label={`${t('common.notes')} (${t('common.optional')})`}
          value={notes}
          onChangeText={setNotes}
        />
        <AppButton title={t('common.save')} onPress={handlePay} />
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  balanceCard: { gap: Spacing.md },
  balanceLabel: { ...Typography.caption },
  balanceVal: { ...Typography.h1, color: Colors.error },
  sectionTitle: { ...Typography.h3, marginTop: Spacing.sm },
  muted: { ...Typography.caption, textAlign: 'center' },
});
