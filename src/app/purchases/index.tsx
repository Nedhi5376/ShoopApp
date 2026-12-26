import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TransactionRow } from '@/components/cards/TransactionRow';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { OptionChips } from '@/components/ui/OptionChips';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SearchBar } from '@/components/ui/SearchBar';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { EmptyState } from '@/components/ui/StateViews';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { canPerformFreeAction, getEffectiveNowMs } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { PaymentMethod, Product, Purchase } from '@/types/domain';
import { formatCurrency, formatDateTime, getPurchaseUnpaidBalances, roundMoney } from '@/utils/format';

type DirectMethod = Exclude<PaymentMethod, 'credit'>;

interface PurchaseDraftLine {
  product: Product;
  quantityText: string;
  unitCostText: string;
  unitName?: string;
  variantId?: string;
  serialText?: string;
  expiryDate?: string;
}

export default function PurchasesScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const suppliers = usePrototypeStore((s) => s.suppliers);
  const products = usePrototypeStore((s) => s.products);
  const categories = usePrototypeStore((s) => s.categories);
  const purchases = usePrototypeStore((s) => s.purchases);
  const payments = usePrototypeStore((s) => s.payments);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const recordPurchase = usePrototypeStore((s) => s.recordPurchase);
  const productUnits = usePrototypeStore((s) => s.productUnits);
  const productVariants = usePrototypeStore((s) => s.productVariants);
  const recordPayment = usePrototypeStore((s) => s.recordPayment);
  const addSupplier = usePrototypeStore((s) => s.addSupplier);
  const recordSupplierDebt = usePrototypeStore((s) => s.recordSupplierDebt);

  const [tab, setTab] = useState<'new' | 'history'>(
    tabParam === 'history' ? 'history' : 'new'
  );

  useEffect(() => {
    if (tabParam === 'history' || tabParam === 'new') {
      setTab(tabParam);
    }
  }, [tabParam]);
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [productSearch, setProductSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [lines, setLines] = useState<PurchaseDraftLine[]>([]);
  const [discountText, setDiscountText] = useState('');
  const [payMode, setPayMode] = useState<'full' | 'credit'>('full');
  const [paidText, setPaidText] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [limitReached, setLimitReached] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | undefined>();

  // Inline Add Supplier modal state
  const [addSupOpen, setAddSupOpen] = useState(false);
  const [newSupName, setNewSupName] = useState('');
  const [newSupPhone, setNewSupPhone] = useState('');
  const [newSupAddress, setNewSupAddress] = useState('');
  const [newSupDebt, setNewSupDebt] = useState('');
  const [newSupError, setNewSupError] = useState<string | undefined>();

  // History quick-pay modal state
  const [payingPurchase, setPayingPurchase] = useState<Purchase | null>(null);
  const [payAmountText, setPayAmountText] = useState('');
  const [payMethod, setPayMethod] = useState<DirectMethod>('cash');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState<string | undefined>();

  useEffect(() => {
    if (suppliers.length > 0 && !suppliers.some((s) => s.id === supplierId)) {
      setSupplierId(suppliers[0].id);
    }
  }, [suppliers, supplierId]);

  const supplierMap = useMemo(
    () => new Map(suppliers.map((s) => [s.id, s.name])),
    [suppliers]
  );

  const unpaidMap = useMemo(
    () => getPurchaseUnpaidBalances(purchases, payments),
    [purchases, payments]
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.isActive) return false;
      const matchesCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
      const matchesQuery =
        q.length === 0 ||
        p.name.toLowerCase().includes(q) ||
        Boolean(p.barcode && p.barcode.toLowerCase().includes(q));
      return matchesCat && matchesQuery;
    });
  }, [products, productSearch, selectedCategory]);

  const subtotal = useMemo(
    () =>
      roundMoney(
        lines.reduce((sum, l) => {
          const q = Number(l.quantityText);
          const c = Number(l.unitCostText);
          if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(c) || c < 0) return sum;
          return sum + q * c;
        }, 0)
      ),
    [lines]
  );

  const parsedDiscount = discountText.trim() === '' ? 0 : Number(discountText);
  const safeDiscount = Number.isFinite(parsedDiscount) && parsedDiscount > 0 ? Math.min(subtotal, roundMoney(parsedDiscount)) : 0;
  const totalAmount = Math.max(0, roundMoney(subtotal - safeDiscount));

  const paidAmount = useMemo(() => {
    if (payMode === 'full') return totalAmount;
    if (paidText.trim() === '') return 0;
    const n = Number(paidText);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(totalAmount, roundMoney(n));
  }, [payMode, paidText, totalAmount]);

  const unpaidBalance = Math.max(0, roundMoney(totalAmount - paidAmount));

  const addProductLine = (product: Product) => {
    setSavedMsg(undefined);
    setError(undefined);
    setLines((prev) => {
      if (prev.some((l) => l.product.id === product.id)) {
        return prev.map((l) => {
          if (l.product.id !== product.id) return l;
          const nextQty = (Number(l.quantityText) || 0) + 1;
          return { ...l, quantityText: String(nextQty) };
        });
      }
      return [
        ...prev,
        { product, quantityText: '1', unitCostText: String(product.buyingPrice) },
      ];
    });
  };

  const updateLine = (productId: string, field: 'quantityText' | 'unitCostText', raw: string) => {
    setLines((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, [field]: raw } : l))
    );
  };

  const patchLine = (productId: string, patch: Partial<PurchaseDraftLine>) => {
    setError(undefined);
    setLines((prev) => prev.map((l) => (l.product.id === productId ? { ...l, ...patch } : l)));
  };

  const handleSave = () => {
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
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
    if (lines.length === 0) {
      setError(t('purchases.itemsRequired'));
      return;
    }

    const parsedLines: Parameters<typeof recordPurchase>[0]['items'] = [];
    for (const l of lines) {
      const q = Number(l.quantityText);
      const c = Number(l.unitCostText);
      if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(c) || c < 0) {
        setError(t('purchases.invalidLineNumber'));
        return;
      }
      const variants = productVariants.filter((v) => v.productId === l.product.id && v.isActive);
      if (variants.length > 0 && !l.variantId) {
        setError(`${t('fix.chooseVariant')}: ${l.product.name}`);
        return;
      }
      const expiry = l.expiryDate?.trim();
      if (expiry && (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || Number.isNaN(Date.parse(expiry)))) {
        setError(`${t('fix.badDate')}: ${l.product.name}`);
        return;
      }
      const unit = productUnits.find((u) => u.productId === l.product.id && u.unitName === l.unitName);
      const factor = unit && unit.conversionFactor > 0 ? unit.conversionFactor : 1;
      const serials = (l.serialText ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      if (new Set(serials).size !== serials.length || serials.length > q * factor) {
        setError(`${t('fix.badSerial')}: ${l.product.name}`);
        return;
      }
      parsedLines.push({
        product: l.product,
        quantity: q,
        unitCost: roundMoney(c),
        unit: l.unitName ?? l.product.unit,
        conversionFactor: factor,
        variantId: l.variantId,
        variantLabel: variants.find((v) => v.id === l.variantId)?.variantName,
        serialNumbers: serials,
        expiryDate: expiry || undefined,
      });
    }

    if (discountText.trim() !== '') {
      const disc = Number(discountText);
      if (!Number.isFinite(disc) || disc < 0) {
        setError(t('validation.nonNegative'));
        return;
      }
      if (disc > subtotal) {
        setError(t('purchases.discountExceedsSubtotal'));
        return;
      }
    }

    let finalPaid = totalAmount;
    if (payMode === 'credit') {
      const rawPaid = paidText.trim() === '' ? 0 : Number(paidText);
      if (!Number.isFinite(rawPaid) || rawPaid < 0) {
        setError(t('validation.nonNegative'));
        return;
      }
      if (rawPaid > totalAmount) {
        setError(t('purchases.paidExceedsTotal'));
        return;
      }
      finalPaid = roundMoney(rawPaid);
    }

    recordPurchase({
      supplierId,
      items: parsedLines,
      discount: safeDiscount,
      paidAmount: finalPaid,
    });
    setLines([]);
    setDiscountText('');
    setPayMode('full');
    setPaidText('');
    setError(undefined);
    setSavedMsg(t('purchases.purchaseSaved'));
  };

  const openPayModal = (purchase: Purchase) => {
    const unpaid = unpaidMap.get(purchase.id) ?? 0;
    if (unpaid <= 0) return;
    setPayingPurchase(purchase);
    setPayAmountText(String(unpaid));
    setPayMethod('cash');
    setPayNotes('');
    setPayError(undefined);
  };

  const handlePayPurchase = () => {
    if (!payingPurchase) return;
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
    if (!allowed.ok) {
      setPayError(allowed.error.message);
      return;
    }
    const maxPayable = unpaidMap.get(payingPurchase.id) ?? 0;
    const amount = Number(payAmountText);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError(t('validation.positive'));
      return;
    }
    if (roundMoney(amount) > maxPayable) {
      setPayError(
        t('validation.exceedsBalance', { max: formatCurrency(maxPayable, currency) })
      );
      return;
    }
    recordPayment({
      counterpartyType: 'supplier',
      counterpartyId: payingPurchase.supplierId,
      purchaseId: payingPurchase.id,
      amount: roundMoney(amount),
      paymentMethod: payMethod,
      notes: payNotes.trim() || payingPurchase.purchaseNumber,
    });
    setPayingPurchase(null);
    setPayAmountText('');
    setPayNotes('');
    setPayError(undefined);
  };

  const openAddSupplierModal = () => {
    setNewSupName('');
    setNewSupPhone('');
    setNewSupAddress('');
    setNewSupDebt('');
    setNewSupError(undefined);
    setAddSupOpen(true);
  };

  const handleAddSupplier = () => {
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
    if (!allowed.ok) {
      setNewSupError(allowed.error.message);
      return;
    }
    const trimmedName = newSupName.trim();
    if (trimmedName.length < 2) {
      setNewSupError(t('validation.minChars', { count: 2 }));
      return;
    }
    if (newSupDebt.trim() !== '') {
      const debt = Number(newSupDebt);
      if (!Number.isFinite(debt) || debt < 0) {
        setNewSupError(t('validation.nonNegative'));
        return;
      }
    }
    const created = addSupplier({
      name: trimmedName,
      phone: newSupPhone.trim() || undefined,
      address: newSupAddress.trim() || undefined,
    });
    const debtAmount = Number(newSupDebt);
    if (Number.isFinite(debtAmount) && debtAmount > 0) {
      recordSupplierDebt({ supplierId: created.id, amount: roundMoney(debtAmount) });
    }
    setSupplierId(created.id);
    setError(undefined);
    setAddSupOpen(false);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('purchases.title')} showBack />

      <View style={styles.segBar}>
        <SegmentedTabs<'new' | 'history'>
          selected={tab}
          onSelect={setTab}
          options={[
            { value: 'new', label: t('purchases.newPurchase') },
            { value: 'history', label: t('purchases.history') },
          ]}
        />
      </View>

      {tab === 'history' ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          {purchases.length === 0 ? (
            <EmptyState icon="bag-handle-outline" title={t('common.noData')} />
          ) : (
            purchases.map((p) => {
              const unpaid = unpaidMap.get(p.id) ?? 0;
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
                  onPress={unpaid > 0 ? () => openPayModal(p) : undefined}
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
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.label}>{t('purchases.selectSupplier')}</Text>
            <Pressable onPress={openAddSupplierModal} style={styles.inlineAddBtn}>
              <Text style={styles.inlineAddTxt}>+ {t('suppliers.addSupplier')}</Text>
            </Pressable>
          </View>
          {suppliers.length === 0 ? (
            <AppButton
              title={t('suppliers.addSupplier')}
              variant="secondary"
              onPress={openAddSupplierModal}
            />
          ) : (
            <ChipSelector
              selected={supplierId}
              onSelect={setSupplierId}
              options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
            />
          )}

          <Text style={styles.label}>{t('purchases.addItem')}</Text>
          <SearchBar
            value={productSearch}
            onChangeText={setProductSearch}
            placeholder={t('products.searchPlaceholder')}
          />
          {categories.length > 0 ? (
            <ChipSelector
              selected={selectedCategory}
              onSelect={setSelectedCategory}
              options={[
                { value: 'all', label: t('common.all') },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.prodStrip}>
            {filteredProducts.map((p) => (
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
                <Text style={styles.prodStock}>
                  {t('products.currentStock')}: {p.currentStock} {p.unit}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {lines.map((line) => {
            const latestProduct =
              products.find((p) => p.id === line.product.id) ?? line.product;
            return (
              <AppCard key={line.product.id} style={styles.lineCard}>
                <View style={styles.lineTop}>
                  <View style={styles.lineInfo}>
                    <Text style={styles.lineTitle}>{latestProduct.name}</Text>
                    <Text style={styles.lineStock}>
                      {t('products.currentStock')}: {latestProduct.currentStock} {latestProduct.unit}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() =>
                      setLines((prev) => prev.filter((x) => x.product.id !== line.product.id))
                    }>
                    <Text style={styles.removeTxt}>{t('common.delete')}</Text>
                  </Pressable>
                </View>
              {productUnits.some((u) => u.productId === line.product.id) ? (
                <OptionChips
                  options={[line.product.unit, ...productUnits.filter((u) => u.productId === line.product.id && u.unitName !== line.product.unit).map((u) => u.unitName)].map((u) => ({ id: u, label: u }))}
                  selected={line.unitName ?? line.product.unit}
                  onSelect={(unitName) => {
                    const factor = productUnits.find((u) => u.productId === line.product.id && u.unitName === unitName)?.conversionFactor || 1;
                    patchLine(line.product.id, { unitName, unitCostText: String(roundMoney(line.product.buyingPrice * factor)) });
                  }}
                />
              ) : null}
              <OptionChips
                options={productVariants.filter((v) => v.productId === line.product.id && v.isActive).map((v) => ({ id: v.id, label: v.variantName }))}
                selected={line.variantId}
                onSelect={(variantId) => patchLine(line.product.id, { variantId })}
              />
              {line.product.trackSerials ? (
                <AppInput
                  label={t('fix.serials')}
                  value={line.serialText ?? ''}
                  onChangeText={(serialText) => patchLine(line.product.id, { serialText })}
                />
              ) : null}
              {line.product.expiryDate ? (
                <AppInput
                  label={t('products.expiryDate')}
                  placeholder="YYYY-MM-DD"
                  value={line.expiryDate ?? ''}
                  onChangeText={(expiryDate) => patchLine(line.product.id, { expiryDate })}
                />
              ) : null}
              <View style={styles.rowInputs}>
                <AppInput
                  label={t('purchases.quantity')}
                  value={line.quantityText}
                  onChangeText={(v) => updateLine(line.product.id, 'quantityText', v)}
                  keyboardType="numeric"
                  containerStyle={styles.half}
                />
                <AppInput
                  label={t('purchases.unitCost')}
                  value={line.unitCostText}
                  onChangeText={(v) => updateLine(line.product.id, 'unitCostText', v)}
                  keyboardType="numeric"
                  containerStyle={styles.half}
                />
              </View>
            </AppCard>
            );
          })}

          <AppInput
            label={`${t('common.discount')} (${t('common.optional')})`}
            value={discountText}
            onChangeText={setDiscountText}
            placeholder="0"
            keyboardType="numeric"
          />

          <Text style={styles.label}>{t('purchases.paymentMode')}</Text>
          <ChipSelector<'full' | 'credit'>
            selected={payMode}
            onSelect={(m) => {
              setPayMode(m);
              if (m === 'credit' && paidText.trim() === '') {
                setPaidText('0');
              } else if (m === 'full') {
                setPaidText('');
              }
            }}
            options={[
              { value: 'full', label: t('purchases.paidInFull') },
              { value: 'credit', label: t('purchases.creditOrPartial') },
            ]}
          />

          {payMode === 'credit' ? (
            <AppInput
              label={t('purchases.amountPaid')}
              value={paidText}
              onChangeText={setPaidText}
              placeholder="0"
              keyboardType="numeric"
            />
          ) : null}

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
          </ScrollView>

          <View style={[styles.saveBar, { paddingBottom: Math.max(insets.bottom, Spacing.sm) }]}>
            {error ? <Text style={styles.errorTxt}>{error}</Text> : null}
            {limitReached ? (
              <AppButton
                title={t('settings.upgradeToPremium')}
                variant="secondary"
                compact
                onPress={() => router.push('/pay' as never)}
              />
            ) : null}
            {savedMsg ? <Text style={styles.successTxt}>{savedMsg}</Text> : null}
            <View style={styles.saveRow}>
              <View style={styles.saveTotalWrap}>
                <Text style={styles.saveMeta}>
                  {lines.length} {t('products.title')}
                </Text>
                <Text style={styles.saveTotal}>{formatCurrency(totalAmount, currency)}</Text>
              </View>
              <AppButton
                title={t('purchases.savePurchase')}
                onPress={handleSave}
                style={styles.saveBtn}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      )}

      <ModalSheet
        visible={Boolean(payingPurchase)}
        title={t('purchases.payBalance')}
        onClose={() => {
          setPayingPurchase(null);
          setPayError(undefined);
        }}>
        {payingPurchase ? (
          <Text style={styles.label}>
            {payingPurchase.purchaseNumber} • {supplierMap.get(payingPurchase.supplierId) ?? ''}
          </Text>
        ) : null}
        <AppInput
          label={t('suppliers.paymentAmount')}
          value={payAmountText}
          onChangeText={(v) => {
            setPayAmountText(v);
            if (payError) setPayError(undefined);
          }}
          keyboardType="numeric"
          required
          error={payError}
        />
        <ChipSelector<DirectMethod>
          selected={payMethod}
          onSelect={setPayMethod}
          options={[
            { value: 'cash', label: t('sales.cash') },
            { value: 'mobile_money', label: t('sales.mobile_money') },
            { value: 'bank_transfer', label: t('sales.bank_transfer') },
          ]}
        />
        <AppInput
          label={`${t('common.notes')} (${t('common.optional')})`}
          value={payNotes}
          onChangeText={setPayNotes}
        />
        <AppButton title={t('common.save')} onPress={handlePayPurchase} />
      </ModalSheet>

      <ModalSheet
        visible={addSupOpen}
        title={t('suppliers.addSupplier')}
        onClose={() => {
          setAddSupOpen(false);
          setNewSupError(undefined);
        }}>
        <AppInput
          label={t('suppliers.title')}
          value={newSupName}
          onChangeText={(v) => {
            setNewSupName(v);
            if (newSupError) setNewSupError(undefined);
          }}
          required
          error={newSupError}
        />
        <AppInput
          label={t('common.phone')}
          value={newSupPhone}
          onChangeText={setNewSupPhone}
          keyboardType="phone-pad"
        />
        <AppInput
          label={t('common.address')}
          value={newSupAddress}
          onChangeText={setNewSupAddress}
        />
        <AppInput
          label={t('suppliers.openingDebt')}
          value={newSupDebt}
          onChangeText={(v) => {
            setNewSupDebt(v);
            if (newSupError) setNewSupError(undefined);
          }}
          keyboardType="numeric"
          placeholder="0"
        />
        <AppButton title={t('common.save')} onPress={handleAddSupplier} />
      </ModalSheet>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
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
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  inlineAddBtn: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
  },
  inlineAddTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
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
  prodStock: { fontSize: 11, color: Colors.textMuted },
  lineCard: { gap: Spacing.sm },
  lineTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  lineInfo: { flex: 1, gap: 2 },
  lineTitle: { ...Typography.bodyMedium },
  lineStock: { fontSize: 12, color: Colors.textMuted },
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
  saveBar: {
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  saveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  saveTotalWrap: {
    flexShrink: 0,
  },
  saveMeta: {
    fontSize: 11,
    color: Colors.textMuted,
    fontWeight: '600',
  },
  saveTotal: {
    ...Typography.h2,
    color: Colors.primaryDark,
  },
  saveBtn: {
    flex: 1,
  },
});
