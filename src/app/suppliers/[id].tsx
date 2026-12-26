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
  calculateSupplierPayable,
  formatCurrency,
  formatDateTime,
  getPurchaseUnpaidBalances,
  roundMoney,
} from '@/utils/format';

type DirectMethod = Exclude<PaymentMethod, 'credit'>;

export default function SupplierDetailScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();

  const supplier = usePrototypeStore((s) => s.suppliers.find((x) => x.id === id));
  const purchases = usePrototypeStore((s) => s.purchases);
  const payments = usePrototypeStore((s) => s.payments);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const recordPayment = usePrototypeStore((s) => s.recordPayment);
  const recordSupplierDebt = usePrototypeStore((s) => s.recordSupplierDebt);

  const [payOpen, setPayOpen] = useState(false);
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | undefined>();
  const [debtOpen, setDebtOpen] = useState(false);
  const [debtAmountText, setDebtAmountText] = useState('');
  const [debtError, setDebtError] = useState<string | undefined>();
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
  const unpaidMap = useMemo(
    () => getPurchaseUnpaidBalances(supplierPurchases, supplierPayments),
    [supplierPurchases, supplierPayments]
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
    const maxPayable = selectedPurchaseId
      ? Math.min(payable, unpaidMap.get(selectedPurchaseId) ?? payable)
      : payable;
    if (roundMoney(amount) > maxPayable) {
      setError(
        t('validation.exceedsBalance', { max: formatCurrency(maxPayable, currency) })
      );
      return;
    }
    recordPayment({
      counterpartyType: 'supplier',
      counterpartyId: supplier.id,
      purchaseId: selectedPurchaseId,
      amount: roundMoney(amount),
      paymentMethod: method,
      notes: notes.trim() || undefined,
    });
    setAmountText('');
    setNotes('');
    setSelectedPurchaseId(undefined);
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
    recordSupplierDebt({
      supplierId: supplier.id,
      amount: roundMoney(amount),
    });
    setDebtAmountText('');
    setDebtError(undefined);
    setDebtOpen(false);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={supplier.name} subtitle={supplier.phone} showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <AppCard style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>{t('suppliers.payableBalance')}</Text>
          <Text style={styles.balanceVal}>{formatCurrency(payable, currency)}</Text>
          <View style={styles.actionRow}>
            <View style={styles.actionCol}>
              <AppButton
                title={t('suppliers.recordPayment')}
                disabled={payable <= 0}
                onPress={() => {
                  setSelectedPurchaseId(undefined);
                  setAmountText(payable > 0 ? String(payable) : '');
                  setError(undefined);
                  setPayOpen(true);
                }}
              />
            </View>
            <View style={styles.actionCol}>
              <AppButton
                title={t('suppliers.recordDebt')}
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

        <Text style={styles.sectionTitle}>{t('suppliers.purchaseHistory')}</Text>
        {supplierPurchases.length === 0 ? (
          <AppCard>
            <Text style={styles.muted}>{t('common.noData')}</Text>
          </AppCard>
        ) : (
          supplierPurchases.map((p) => {
            const unpaid = unpaidMap.get(p.id) ?? 0;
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
                onPress={
                  unpaid > 0
                    ? () => {
                        setSelectedPurchaseId(p.id);
                        setAmountText(String(unpaid));
                        setNotes(p.purchaseNumber);
                        setError(undefined);
                        setPayOpen(true);
                      }
                    : undefined
                }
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
        onClose={() => {
          setPayOpen(false);
          setSelectedPurchaseId(undefined);
          setError(undefined);
        }}>
        <AppInput
          label={t('suppliers.paymentAmount')}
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
        title={t('suppliers.recordDebt')}
        onClose={() => {
          setDebtOpen(false);
          setDebtError(undefined);
        }}>
        <AppInput
          label={t('suppliers.debtAmount')}
          value={debtAmountText}
          onChangeText={(v) => {
            setDebtAmountText(v);
            if (debtError) setDebtError(undefined);
          }}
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
  balanceCard: { gap: Spacing.md },
  balanceLabel: { ...Typography.caption },
  balanceVal: { ...Typography.h1, color: Colors.error },
  actionRow: { flexDirection: 'row', gap: Spacing.sm },
  actionCol: { flex: 1 },
  sectionTitle: { ...Typography.h3, marginTop: Spacing.sm },
  muted: { ...Typography.caption, textAlign: 'center' },
});
