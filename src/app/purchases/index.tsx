import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { TransactionRow } from '@/components/cards/TransactionRow';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { EmptyState } from '@/components/ui/StateViews';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { canPerformFreeAction } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { Product } from '@/types/domain';
import { formatCurrency, formatDateTime, roundMoney } from '@/utils/format';

interface PurchaseDraftLine {
  product: Product;
  quantity: number;
  unitCost: number;
}

export default function PurchasesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const suppliers = usePrototypeStore((s) => s.suppliers);
  const products = usePrototypeStore((s) => s.products);
  const purchases = usePrototypeStore((s) => s.purchases);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const license = usePrototypeStore((s) => s.license);
  const freeUsesUsed = usePrototypeStore((s) => s.freeUsesUsed);
  const recordPurchase = usePrototypeStore((s) => s.recordPurchase);

  const [tab, setTab] = useState<'new' | 'history'>('new');
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [lines, setLines] = useState<PurchaseDraftLine[]>([]);
  const [paidText, setPaidText] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [limitReached, setLimitReached] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | undefined>();

  const supplierMap = useMemo(
    () => new Map(suppliers.map((s) => [s.id, s.name])),
    [suppliers]
  );

  const totalAmount = useMemo(
    () => roundMoney(lines.reduce((sum, l) => sum + l.quantity * l.unitCost, 0)),
    [lines]
  );
  const paidAmount =
    paidText.trim() === '' ? totalAmount : Math.min(totalAmount, Math.max(0, Number(paidText) || 0));
  const unpaidBalance = Math.max(0, roundMoney(totalAmount - paidAmount));

  const addProductLine = (product: Product) => {
    setSavedMsg(undefined);
    setError(undefined);
    setLines((prev) => {
      if (prev.some((l) => l.product.id === product.id)) {
        return prev.map((l) =>
          l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [...prev, { product, quantity: 5, unitCost: product.buyingPrice }];
    });
  };

  const updateLine = (productId: string, field: 'quantity' | 'unitCost', raw: string) => {
    const val = Math.max(0, Number(raw) || 0);
    setLines((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, [field]: val } : l))
    );
  };

  const handleSave = () => {
    const allowed = canPerformFreeAction(license, freeUsesUsed);
    if (!allowed.ok) {
      setLimitReached(true);
      setError(allowed.error.message);
      return;
    }
    setLimitReached(false);
    if (!supplierId) {
      setError(t('purchases.supplierRequired'));
      return;
    }
    const validLines = lines.filter((l) => l.quantity > 0);
    if (validLines.length === 0) {
      setError(t('purchases.itemsRequired'));
      return;
    }

    recordPurchase({
      supplierId,
      items: validLines,
      discount: 0,
      paidAmount,
    });
    setLines([]);
    setPaidText('');
    setError(undefined);
    setSavedMsg(t('purchases.purchaseSaved'));
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('purchases.title')} showBack />

      <View style={styles.segBar}>
        <View style={styles.seg}>
          <Pressable
            onPress={() => setTab('new')}
            style={[styles.segBtn, tab === 'new' && styles.segActive]}>
            <Text style={[styles.segTxt, tab === 'new' && styles.segTxtActive]} numberOfLines={1}>
              {t('purchases.newPurchase')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTab('history')}
            style={[styles.segBtn, tab === 'history' && styles.segActive]}>
            <Text style={[styles.segTxt, tab === 'history' && styles.segTxtActive]} numberOfLines={1}>
              {t('purchases.history')}
            </Text>
          </Pressable>
        </View>
      </View>

      {tab === 'history' ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          {purchases.length === 0 ? (
            <EmptyState icon="bag-handle-outline" title={t('common.noData')} />
          ) : (
            purchases.map((p) => {
              const unpaid = roundMoney(p.totalAmount - p.paidAmount);
              return (
                <TransactionRow
                  key={p.id}
                  icon="bag-handle-outline"
                  iconBg={Colors.infoSoft}
                  iconColor={Colors.info}
                  title={`${p.purchaseNumber} • ${supplierMap.get(p.supplierId) ?? ''}`}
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
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>{t('purchases.selectSupplier')}</Text>
          <ChipSelector
            selected={supplierId}
            onSelect={setSupplierId}
            options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
          />

          <Text style={styles.label}>{t('purchases.addItem')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.prodStrip}>
            {products
              .filter((p) => p.isActive)
              .map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => addProductLine(p)}
                  style={styles.prodChip}>
                  <Text style={styles.prodName} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={styles.prodCost}>
                    {formatCurrency(p.buyingPrice, currency)} / {p.unit}
                  </Text>
                </Pressable>
              ))}
          </ScrollView>

          {lines.map((line) => (
            <AppCard key={line.product.id} style={styles.lineCard}>
              <View style={styles.lineTop}>
                <Text style={styles.lineTitle}>{line.product.name}</Text>
                <Pressable
                  onPress={() =>
                    setLines((prev) => prev.filter((x) => x.product.id !== line.product.id))
                  }>
                  <Text style={styles.removeTxt}>{t('common.delete')}</Text>
                </Pressable>
              </View>
              <View style={styles.rowInputs}>
                <AppInput
                  label={t('purchases.quantity')}
                  value={String(line.quantity)}
                  onChangeText={(v) => updateLine(line.product.id, 'quantity', v)}
                  keyboardType="numeric"
                  containerStyle={styles.half}
                />
                <AppInput
                  label={t('purchases.unitCost')}
                  value={String(line.unitCost)}
                  onChangeText={(v) => updateLine(line.product.id, 'unitCost', v)}
                  keyboardType="numeric"
                  containerStyle={styles.half}
                />
              </View>
            </AppCard>
          ))}

          <AppInput
            label={t('purchases.amountPaid')}
            value={paidText}
            onChangeText={setPaidText}
            placeholder={String(totalAmount)}
            keyboardType="numeric"
          />

          <AppCard style={styles.summaryCard}>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{t('common.total')}</Text>
              <Text style={styles.sumVal}>{formatCurrency(totalAmount, currency)}</Text>
            </View>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{t('purchases.unpaidBalance')}</Text>
              <Text style={[styles.sumVal, unpaidBalance > 0 && { color: Colors.warning }]}>
                {formatCurrency(unpaidBalance, currency)}
              </Text>
            </View>
          </AppCard>

          {error ? <Text style={styles.errorTxt}>{error}</Text> : null}
          {limitReached ? (
            <AppButton
              title={t('settings.upgradeToPremium')}
              variant="secondary"
              onPress={() => router.push('/(tabs)/pay' as never)}
            />
          ) : null}
          {savedMsg ? <Text style={styles.successTxt}>{savedMsg}</Text> : null}

          <AppButton title={t('purchases.savePurchase')} onPress={handleSave} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  segBar: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  seg: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.md,
    padding: 4,
  },
  segBtn: {
    flex: 1,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segActive: { backgroundColor: Colors.primary },
  segTxt: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, textAlign: 'center' },
  segTxtActive: { color: Colors.textOnPrimary },
  scroll: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  label: { ...Typography.captionMedium, color: Colors.text },
  prodStrip: { gap: Spacing.sm },
  prodChip: {
    minWidth: 136,
    maxWidth: 180,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
  },
  prodName: { ...Typography.bodyMedium, fontSize: 13 },
  prodCost: { ...Typography.caption, fontSize: 12 },
  lineCard: { gap: Spacing.sm },
  lineTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  lineTitle: { ...Typography.bodyMedium, flex: 1 },
  removeTxt: { color: Colors.error, fontSize: 12, fontWeight: '700' },
  rowInputs: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  half: { flex: 1, minWidth: 130 },
  summaryCard: { gap: Spacing.xs },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  sumLabel: { ...Typography.caption, flex: 1 },
  sumVal: { ...Typography.h3 },
  errorTxt: {
    backgroundColor: Colors.errorSoft,
    color: Colors.error,
    padding: Spacing.md,
    borderRadius: Radius.md,
    fontWeight: '600',
  },
  successTxt: {
    backgroundColor: Colors.successSoft,
    color: Colors.success,
    padding: Spacing.md,
    borderRadius: Radius.md,
    fontWeight: '600',
  },
});
