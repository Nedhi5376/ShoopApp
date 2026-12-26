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
import { Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { canPerformFreeAction, getEffectiveNowMs } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { PaymentMethod } from '@/types/domain';
import {
  calculateCustomerDebt,
  formatCurrency,
  formatDateTime,
  getCustomerSaleUnpaidBalances,
  roundMoney,
} from '@/utils/format';

type DirectMethod = Exclude<PaymentMethod, 'credit'>;

export default function CustomerDetailScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();

  const customer = usePrototypeStore((s) => s.customers.find((c) => c.id === id));
  const sales = usePrototypeStore((s) => s.sales);
  const payments = usePrototypeStore((s) => s.payments);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const recordPayment = usePrototypeStore((s) => s.recordPayment);
  const recordCustomerDebt = usePrototypeStore((s) => s.recordCustomerDebt);

  const [payOpen, setPayOpen] = useState(false);
  const [debtOpen, setDebtOpen] = useState(false);
  const [debtAmountText, setDebtAmountText] = useState('');
  const [debtError, setDebtError] = useState<string | undefined>();
  const [amountText, setAmountText] = useState('');
  const [method, setMethod] = useState<DirectMethod>('cash');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | undefined>();

  const customerSales = useMemo(
    () => sales.filter((s) => s.customerId === id),
    [sales, id]
  );
  const customerPayments = useMemo(
    () =>
      payments.filter(
        (p) => p.counterpartyType === 'customer' && p.counterpartyId === id
      ),
    [payments, id]
  );
  const debt = useMemo(
    () => (id ? calculateCustomerDebt(id, sales, payments) : 0),
    [id, sales, payments]
  );
  const unpaidSaleMap = useMemo(
    () => getCustomerSaleUnpaidBalances(customerSales, customerPayments),
    [customerSales, customerPayments]
  );

  if (!customer) {
    return (
      <View style={styles.container}>
        <ScreenHeader title={t('customers.details')} showBack />
        <EmptyState title={t('customers.emptyTitle')} />
      </View>
    );
  }

  const handlePay = () => {
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
    if (!allowed.ok) {
      setError(allowed.error.message);
      return;
    }
    const amount = Number(amountText);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('validation.positive'));
      return;
    }
    if (roundMoney(amount) > debt) {
      setError(t('validation.exceedsBalance', { max: formatCurrency(debt, currency) }));
      return;
    }
    recordPayment({
      counterpartyType: 'customer',
      counterpartyId: customer.id,
      amount: roundMoney(amount),
      paymentMethod: method,
      notes: notes.trim() || undefined,
    });
    setAmountText('');
    setNotes('');
    setError(undefined);
    setPayOpen(false);
  };

  const handleRecordDebt = () => {
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
    if (!allowed.ok) {
      setDebtError(allowed.error.message);
      return;
    }
    const amount = Number(debtAmountText);
    if (!Number.isFinite(amount) || amount <= 0) {
      setDebtError(t('validation.positive'));
      return;
    }
    recordCustomerDebt({
      customerId: customer.id,
      amount,
    });
    setDebtAmountText('');
    setDebtError(undefined);
    setDebtOpen(false);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={customer.name} subtitle={customer.phone} showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <AppCard style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>{t('customers.outstandingDebt')}</Text>
          <Text style={styles.balanceVal}>{formatCurrency(debt, currency)}</Text>
          <View style={styles.actionRow}>
            <View style={styles.actionCol}>
              <AppButton
                title={t('customers.recordPayment')}
                disabled={debt <= 0}
                onPress={() => {
                  setAmountText(debt > 0 ? String(debt) : '');
                  setError(undefined);
                  setPayOpen(true);
                }}
              />
            </View>
            <View style={styles.actionCol}>
              <AppButton
                title={t('customers.recordDebt')}
                variant="secondary"
                onPress={() => {
                  setDebtAmountText('');
                  setDebtError(undefined);
                  setDebtOpen(true);
                }}
              />
            </View>
          </View>
        </AppCard>

        <Text style={styles.sectionTitle}>{t('customers.creditSales')}</Text>
        {customerSales.length === 0 ? (
          <AppCard>
            <Text style={styles.muted}>{t('common.noData')}</Text>
          </AppCard>
        ) : (
          customerSales.map((s) => {
            const unpaid = unpaidSaleMap.get(s.id) ?? 0;
            return (
              <TransactionRow
                key={s.id}
                icon="receipt-outline"
                title={s.invoiceNumber}
                subtitle={formatDateTime(s.createdAt)}
                amount={formatCurrency(s.totalAmount, currency)}
                badgeLabel={
                  unpaid > 0
                    ? `${t('common.balance')}: ${formatCurrency(unpaid, currency)}`
                    : t('common.paid')
                }
                badgeTone={unpaid > 0 ? 'warning' : 'success'}
                onPress={
                  unpaid > 0
                    ? () => {
                        setAmountText(String(Math.min(unpaid, debt)));
                        setNotes(s.invoiceNumber);
                        setError(undefined);
                        setPayOpen(true);
                      }
                    : undefined
                }
              />
            );
          })
        )}

        <Text style={styles.sectionTitle}>{t('customers.paymentHistory')}</Text>
        {customerPayments.length === 0 ? (
          <AppCard>
            <Text style={styles.muted}>{t('common.noData')}</Text>
          </AppCard>
        ) : (
          customerPayments.map((p) => (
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
        title={t('customers.recordPayment')}
        onClose={() => {
          setPayOpen(false);
          setError(undefined);
        }}>
        <AppInput
          label={t('customers.paymentAmount')}
          value={amountText}
          onChangeText={(v) => {
            setAmountText(v);
            if (error) setError(undefined);
          }}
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

      <ModalSheet
        visible={debtOpen}
        title={t('customers.recordDebt')}
        onClose={() => setDebtOpen(false)}>
        <AppInput
          label={t('customers.debtAmount')}
          value={debtAmountText}
          onChangeText={setDebtAmountText}
          keyboardType="numeric"
          required
          error={debtError}
        />
        <AppButton title={t('common.save')} onPress={handleRecordDebt} />
      </ModalSheet>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  balanceCard: { gap: Spacing.md, alignItems: 'stretch' },
  actionRow: { flexDirection: 'row', gap: Spacing.sm },
  actionCol: { flex: 1 },
  balanceLabel: { ...Typography.caption },
  balanceVal: { ...Typography.h1, color: Colors.warning },
  sectionTitle: { ...Typography.h3, marginTop: Spacing.sm },
  muted: { ...Typography.caption, textAlign: 'center' },
});
