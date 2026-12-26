import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { TransactionRow } from '@/components/cards/TransactionRow';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { OptionChips } from '@/components/ui/OptionChips';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SearchBar } from '@/components/ui/SearchBar';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { EmptyState } from '@/components/ui/StateViews';
import { resolveFeatureConfig } from '@/constants/businessCategories';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import {
  canCreateCustomer,
  canPerformFreeAction,
  getEffectiveNowMs,
} from '@/services/licensePolicy';
import { resolveEffectiveLinePrice } from '@/services/pricingService';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { PaymentMethod, Product, Sale } from '@/types/domain';
import { formatCurrency, formatDateTime, roundMoney } from '@/utils/format';

interface CartLine {
  product: Product;
  quantity: number;
  unitName?: string;
  variantId?: string;
  serialText?: string;
}

const splitSerials = (text?: string) =>
  (text ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export default function SalesScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();
  const router = useRouter();
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();

  const shop = usePrototypeStore((s) => s.shop);
  const currency = shop.currency;
  const shopName = shop.name;
  const featureConfig = resolveFeatureConfig(shop.businessType, shop.featureConfig);
  const products = usePrototypeStore((s) => s.products);
  const categories = usePrototypeStore((s) => s.categories);
  const productUnits = usePrototypeStore((s) => s.productUnits);
  const customerPrices = usePrototypeStore((s) => s.customerPrices);
  const customers = usePrototypeStore((s) => s.customers);
  const sales = usePrototypeStore((s) => s.sales);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const recordSale = usePrototypeStore((s) => s.recordSale);
  const productVariants = usePrototypeStore((s) => s.productVariants);
  const productSerials = usePrototypeStore((s) => s.productSerials);
  const addCustomer = usePrototypeStore((s) => s.addCustomer);

  const [tab, setTab] = useState<'new' | 'history'>(
    tabParam === 'history' ? 'history' : 'new'
  );

  useEffect(() => {
    if (tabParam === 'history' || tabParam === 'new') {
      setTab(tabParam);
    }
  }, [tabParam]);
  const [preferWholesale, setPreferWholesale] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [customerQuery, setCustomerQuery] = useState('');
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [quickCustomerError, setQuickCustomerError] = useState<string | undefined>();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountText, setDiscountText] = useState('0');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('walkin');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [amountPaidText, setAmountPaidText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | undefined>();
  const [limitReached, setLimitReached] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);

  const activeProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.isActive) return false;
      const matchesCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
      const matchesQuery =
        q.length === 0 ||
        p.name.toLowerCase().includes(q) ||
        Boolean(p.barcode && p.barcode.toLowerCase().includes(q));
      return matchesCat && matchesQuery;
    });
  }, [products, search, selectedCategory]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.id === selectedCustomerId ||
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q))
    );
  }, [customers, customerQuery, selectedCustomerId]);

  const handleQuickAddCustomer = () => {
    const trimmedName = newCustomerName.trim();
    if (trimmedName.length < 2) {
      setQuickCustomerError(t('validation.minChars', { count: 2 }));
      return;
    }
    const allowed = canCreateCustomer(
      license,
      customers.length,
      getEffectiveNowMs(lastSeenTimestamp),
      trialDays
    );
    if (!allowed.ok) {
      setQuickCustomerError(allowed.error.message);
      return;
    }
    const created = addCustomer({
      name: trimmedName,
      phone: newCustomerPhone.trim() || undefined,
    });
    setSelectedCustomerId(created.id);
    setNewCustomerName('');
    setNewCustomerPhone('');
    setQuickCustomerError(undefined);
    setQuickCustomerOpen(false);
  };

  const resolvedCartLines = useMemo(() => {
    const activeCustomerId = selectedCustomerId === 'walkin' ? undefined : selectedCustomerId;
    return cart.map((line) => {
      const resolved = resolveEffectiveLinePrice({
        product: line.product,
        quantity: line.quantity,
        productUnits,
        unitName: line.unitName,
        variant: productVariants.find((v) => v.id === line.variantId),
        customerId: activeCustomerId,
        customerPrices: featureConfig.enableCustomerPricing ? customerPrices : [],
        preferWholesale: featureConfig.enableWholesalePricing && preferWholesale,
      });
      return { ...line, ...resolved };
    });
  }, [cart, selectedCustomerId, productVariants, productUnits, customerPrices, featureConfig.enableCustomerPricing, featureConfig.enableWholesalePricing, preferWholesale]);

  const subtotal = useMemo(
    () => roundMoney(resolvedCartLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)),
    [resolvedCartLines]
  );
  const discount = Math.max(0, Number(discountText) || 0);
  const totalAmount = Math.max(0, roundMoney(subtotal - discount));
  const effectivePaid =
    paymentMethod === 'credit'
      ? Math.min(totalAmount, Math.max(0, Number(amountPaidText) || 0))
      : amountPaidText.trim() === ''
        ? totalAmount
        : Math.min(totalAmount, Math.max(0, Number(amountPaidText) || 0));
  const remainingDebt = Math.max(0, roundMoney(totalAmount - effectivePaid));

  const variantsOf = (productId: string) =>
    productVariants.filter((v) => v.productId === productId && v.isActive);

  /** Largest quantity of the chosen unit that the stock can cover. */
  const maxQty = (line: CartLine) => {
    const variant = productVariants.find((v) => v.id === line.variantId);
    const unit = productUnits.find(
      (u) => u.productId === line.product.id && u.unitName === (line.unitName ?? line.product.unit)
    );
    const stock = variant ? variant.currentStock : line.product.currentStock;
    const factor = unit && unit.conversionFactor > 0 ? unit.conversionFactor : 1;
    return Math.floor((stock / factor) * 100) / 100;
  };

  const patchLine = (productId: string, patch: Partial<CartLine>) => {
    setErrorMsg(undefined);
    setCart((prev) => prev.map((c) => (c.product.id === productId ? { ...c, ...patch } : c)));
  };

  const addToCart = (product: Product) => {
    setErrorMsg(undefined);
    if (product.currentStock <= 0) {
      setErrorMsg(t('sales.insufficientStock', { name: product.name }));
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.quantity + 1 > maxQty(existing)) {
          setErrorMsg(t('sales.insufficientStock', { name: product.name }));
          return prev;
        }
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setErrorMsg(undefined);
    setQtyDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          const next = c.quantity + delta;
          if (delta > 0 && next > maxQty(c)) {
            setErrorMsg(t('sales.insufficientStock', { name: c.product.name }));
            return c;
          }
          return { ...c, quantity: next };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  const handleQtyTextChange = (productId: string, text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setQtyDrafts((prev) => ({ ...prev, [productId]: cleaned }));
    if (cleaned === '') return;

    const parsed = parseInt(cleaned, 10);
    if (!Number.isFinite(parsed)) return;
    setErrorMsg(undefined);
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          if (parsed > maxQty(c)) {
            setErrorMsg(t('sales.insufficientStock', { name: c.product.name }));
            return { ...c, quantity: Math.floor(maxQty(c)) };
          }
          return { ...c, quantity: parsed };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  const handleQtyBlur = (productId: string) => {
    setQtyDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const handleCompleteSale = () => {
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
    if (!allowed.ok) {
      setLimitReached(true);
      setErrorMsg(allowed.error.message);
      return;
    }
    setLimitReached(false);
    if (cart.length === 0) {
      setErrorMsg(t('sales.cartEmpty'));
      return;
    }
    if ((paymentMethod === 'credit' || remainingDebt > 0) && selectedCustomerId === 'walkin') {
      setErrorMsg(t('sales.creditCustomerRequired'));
      return;
    }

    for (const line of resolvedCartLines) {
      const name = line.product.name;
      if (variantsOf(line.product.id).length > 0 && !line.variantId) {
        setErrorMsg(`${t('fix.chooseVariant')}: ${name}`);
        return;
      }
      if (line.quantity > maxQty(line)) {
        setErrorMsg(t('sales.insufficientStock', { name }));
        return;
      }
      const serials = splitSerials(line.serialText);
      const known = serials.every((sn) =>
        productSerials.some(
          (s) =>
            s.productId === line.product.id &&
            s.status === 'in_stock' &&
            (s.serialNumber === sn || s.imei === sn)
        )
      );
      if (!known || new Set(serials).size !== serials.length || serials.length > line.quantity * line.conversionFactor) {
        setErrorMsg(`${t('fix.badSerial')}: ${name}`);
        return;
      }
    }

    const sale = recordSale({
      customerId: selectedCustomerId === 'walkin' ? undefined : selectedCustomerId,
      items: resolvedCartLines.map((line) => ({
        product: line.product,
        quantity: line.quantity,
        unit: line.unitName,
        unitPrice: line.unitPrice,
        priceTier: line.priceTier,
        conversionFactor: line.conversionFactor,
        variantId: line.variantId,
        variantLabel: productVariants.find((v) => v.id === line.variantId)?.variantName,
        serialNumbers: splitSerials(line.serialText),
      })),
      discount,
      paidAmount: effectivePaid,
      paymentMethod,
    });
    setCart([]);
    setQtyDrafts({});
    setDiscountText('0');
    setAmountPaidText('');
    setSelectedCustomerId('walkin');
    setPaymentMethod('cash');
    setErrorMsg(undefined);
    setReceiptSale(sale);
  };

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c.name])),
    [customers]
  );

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('sales.title')} showMenu />

      <View style={styles.segmentBar}>
        <SegmentedTabs<'new' | 'history'>
          selected={tab}
          onSelect={setTab}
          options={[
            { value: 'new', label: t('sales.newSale') },
            { value: 'history', label: t('sales.history') },
          ]}
        />
      </View>

      {tab === 'history' ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          {sales.length === 0 ? (
            <EmptyState icon="receipt-outline" title={t('common.noData')} />
          ) : (
            sales.map((sale) => (
              <TransactionRow
                key={sale.id}
                icon="receipt-outline"
                title={`${sale.invoiceNumber} • ${
                  sale.customerId ? customerMap.get(sale.customerId) ?? '' : t('sales.walkInCustomer')
                }`}
                subtitle={formatDateTime(sale.createdAt)}
                amount={formatCurrency(sale.totalAmount, currency)}
                badgeLabel={
                  sale.paidAmount < sale.totalAmount
                    ? `${t('common.balance')}: ${formatCurrency(
                        sale.totalAmount - sale.paidAmount,
                        currency
                      )}`
                    : t(`sales.${sale.paymentMethod}`)
                }
                badgeTone={sale.paidAmount < sale.totalAmount ? 'warning' : 'success'}
                onPress={() => setReceiptSale(sale)}
              />
            ))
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
          <SearchBar
            value={search}
            onChangeText={setSearch}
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

          <Text style={styles.sectionLabel}>{t('sales.selectProducts')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.prodStrip}>
            {activeProducts.map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${formatCurrency(p.sellingPrice, currency)}, ${p.currentStock} ${p.unit}`}
                onPress={() => addToCart(p)}
                style={({ pressed }) => [
                  styles.prodChipCard,
                  p.currentStock <= 0 && styles.prodChipOut,
                  pressed && styles.prodChipPressed,
                ]}>
                <Text style={styles.prodChipName} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={styles.prodChipPrice}>
                  {formatCurrency(p.sellingPrice, currency)}
                </Text>
                <Text style={styles.prodChipStock}>
                  {p.currentStock} {p.unit}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <AppCard style={styles.cartCard}>
            {featureConfig.enableWholesalePricing ? (
              <View style={styles.customerHeaderRow}>
                <Text style={[styles.sectionLabel, styles.customerHeaderLabel]}>
                  {t('products.wholesalePrice')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: preferWholesale }}
                  onPress={() => setPreferWholesale((prev) => !prev)}
                  style={[
                    styles.quickAddBtn,
                    preferWholesale && { backgroundColor: Colors.primary },
                  ]}>
                  <Text
                    style={[
                      styles.quickAddText,
                      preferWholesale && { color: Colors.textOnPrimary },
                    ]}>
                    {preferWholesale ? t('common.confirm') : t('products.wholesalePrice')}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {resolvedCartLines.length === 0 ? (
              <Text style={styles.emptyCart}>{t('sales.cartEmpty')}</Text>
            ) : (
              <View style={styles.cartList}>
                {resolvedCartLines.map((line) => (
                  <View key={line.product.id}>
                  {productUnits.some((u) => u.productId === line.product.id) ? (
                    <OptionChips
                      options={[line.product.unit, ...productUnits.filter((u) => u.productId === line.product.id && u.unitName !== line.product.unit).map((u) => u.unitName)].map((u) => ({ id: u, label: u }))}
                      selected={line.unitName}
                      onSelect={(unitName) => patchLine(line.product.id, { unitName, quantity: 1 })}
                    />
                  ) : null}
                  {variantsOf(line.product.id).length > 0 ? (
                    <OptionChips
                      options={variantsOf(line.product.id).map((v) => ({ id: v.id, label: `${v.variantName} (${v.currentStock})` }))}
                      selected={line.variantId}
                      onSelect={(variantId) => patchLine(line.product.id, { variantId, quantity: 1 })}
                    />
                  ) : null}
                  {line.product.trackSerials ? (
                    <AppInput
                      label={t('fix.serials')}
                      value={line.serialText ?? ''}
                      onChangeText={(serialText) => patchLine(line.product.id, { serialText })}
                    />
                  ) : null}
                  <View style={styles.cartRow}>
                    <View style={styles.cartInfo}>
                      <Text style={styles.cartName}>{line.product.name}</Text>
                      <Text style={styles.cartUnitPrice}>
                        {formatCurrency(line.unitPrice, currency)} × {line.quantity}{' '}
                        {line.unitName}
                      </Text>
                    </View>
                    <View style={styles.qtyControls}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Decrease ${line.product.name} quantity`}
                        onPress={() => updateQty(line.product.id, -1)}
                        style={styles.qtyBtn}>
                        <Ionicons name="remove" size={18} color={Colors.text} />
                      </Pressable>
                      <TextInput
                        value={qtyDrafts[line.product.id] ?? String(line.quantity)}
                        onChangeText={(txt) => handleQtyTextChange(line.product.id, txt)}
                        onBlur={() => handleQtyBlur(line.product.id)}
                        keyboardType="numeric"
                        selectTextOnFocus
                        style={styles.qtyInput}
                        accessibilityLabel={`${line.product.name} quantity`}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Increase ${line.product.name} quantity`}
                        onPress={() => updateQty(line.product.id, 1)}
                        style={styles.qtyBtn}>
                        <Ionicons name="add" size={18} color={Colors.text} />
                      </Pressable>
                    </View>
                    <Text style={styles.lineTotal}>
                      {formatCurrency(line.unitPrice * line.quantity, currency)}
                    </Text>
                  </View>
                  </View>
                ))}
              </View>
            )}
          </AppCard>

          <View style={styles.fieldBlock}>
            <View style={styles.customerHeaderRow}>
              <Text style={[styles.sectionLabel, styles.customerHeaderLabel]}>
                {t('sales.selectCustomer')}
              </Text>
              <Pressable
                onPress={() => {
                  setQuickCustomerError(undefined);
                  setQuickCustomerOpen(true);
                }}
                style={styles.quickAddBtn}>
                <Text style={styles.quickAddText}>{t('sales.quickAddCustomer')}</Text>
              </Pressable>
            </View>
            {customers.length > 4 ? (
              <SearchBar
                value={customerQuery}
                onChangeText={setCustomerQuery}
                placeholder={t('sales.searchCustomerPlaceholder')}
              />
            ) : null}
            <ChipSelector
              selected={selectedCustomerId}
              onSelect={setSelectedCustomerId}
              options={[
                { value: 'walkin', label: t('sales.walkInCustomer') },
                ...filteredCustomers.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.sectionLabel}>{t('sales.paymentMethod')}</Text>
            <ChipSelector<PaymentMethod>
              selected={paymentMethod}
              onSelect={(m) => {
                setPaymentMethod(m);
                if (m === 'credit') setAmountPaidText('0');
                else setAmountPaidText('');
              }}
              options={[
                { value: 'cash', label: t('sales.cash') },
                { value: 'mobile_money', label: t('sales.mobile_money') },
                { value: 'bank_transfer', label: t('sales.bank_transfer') },
                { value: 'credit', label: t('sales.credit') },
              ]}
            />
          </View>

          <View style={styles.rowInputs}>
            <AppInput
              label={t('common.discount')}
              value={discountText}
              onChangeText={setDiscountText}
              keyboardType="numeric"
              containerStyle={styles.halfInput}
            />
            <AppInput
              label={t('sales.amountPaid')}
              value={amountPaidText}
              onChangeText={setAmountPaidText}
              placeholder={String(totalAmount)}
              keyboardType="numeric"
              containerStyle={styles.halfInput}
            />
          </View>

          <AppCard style={styles.summaryBox}>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{t('common.subtotal')}</Text>
              <Text style={styles.sumVal}>{formatCurrency(subtotal, currency)}</Text>
            </View>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{t('common.discount')}</Text>
              <Text style={styles.sumVal}>-{formatCurrency(discount, currency)}</Text>
            </View>
            <View style={styles.sumRow}>
              <Text style={styles.sumTotalLabel}>{t('common.total')}</Text>
              <Text style={styles.sumTotalVal}>{formatCurrency(totalAmount, currency)}</Text>
            </View>
            {remainingDebt > 0 ? (
              <View style={styles.sumRow}>
                <Text style={styles.debtLabel}>{t('sales.creditRemaining')}</Text>
                <Text style={styles.debtVal}>{formatCurrency(remainingDebt, currency)}</Text>
              </View>
            ) : null}
          </AppCard>
          </ScrollView>

          <View style={styles.checkoutBar}>
            {errorMsg ? (
              <Text accessibilityLiveRegion="polite" style={styles.errorBanner}>
                {errorMsg}
              </Text>
            ) : null}
            {limitReached ? (
              <AppButton
                title={t('settings.upgradeToPremium')}
                variant="secondary"
                compact
                onPress={() => router.push('/pay' as never)}
              />
            ) : null}
            <View style={styles.checkoutRow}>
              <View style={styles.checkoutTotalWrap}>
                <Text style={styles.checkoutMeta}>
                  {cart.reduce((sum, line) => sum + line.quantity, 0)} {t('products.units')}
                </Text>
                <Text style={styles.checkoutTotal}>{formatCurrency(totalAmount, currency)}</Text>
              </View>
              <AppButton
                title={t('sales.completeSale')}
                onPress={handleCompleteSale}
                style={styles.checkoutBtn}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      )}

      <ModalSheet
        visible={Boolean(receiptSale)}
        title={t('sales.receiptTitle')}
        onClose={() => setReceiptSale(null)}>
        {receiptSale ? (
          <View style={styles.receiptBox}>
            <Text style={styles.receiptShop}>{shopName}</Text>
            <Text style={styles.receiptMeta}>
              {t('sales.invoiceNumber')}: {receiptSale.invoiceNumber}
            </Text>
            <Text style={styles.receiptMeta}>{formatDateTime(receiptSale.createdAt)}</Text>
            <Badge label={t('sales.saleRecorded')} tone="success" />

            <View style={styles.receiptDivider} />
            {receiptSale.items.map((item) => (
              <View key={item.id} style={styles.sumRow}>
                <Text style={styles.sumLabel}>
                  {item.productName} ({item.quantity} {item.unit})
                </Text>
                <Text style={styles.sumVal}>{formatCurrency(item.total, currency)}</Text>
              </View>
            ))}
            <View style={styles.receiptDivider} />
            <View style={styles.sumRow}>
              <Text style={styles.sumTotalLabel}>{t('common.total')}</Text>
              <Text style={styles.sumTotalVal}>
                {formatCurrency(receiptSale.totalAmount, currency)}
              </Text>
            </View>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{t('common.paid')}</Text>
              <Text style={styles.sumVal}>{formatCurrency(receiptSale.paidAmount, currency)}</Text>
            </View>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{t('common.balance')}</Text>
              <Text style={styles.sumVal}>
                {formatCurrency(receiptSale.totalAmount - receiptSale.paidAmount, currency)}
              </Text>
            </View>
            <AppButton title={t('common.close')} onPress={() => setReceiptSale(null)} />
          </View>
        ) : null}
      </ModalSheet>

      <ModalSheet
        visible={quickCustomerOpen}
        title={t('customers.addCustomer')}
        onClose={() => setQuickCustomerOpen(false)}>
        <AppInput
          label={t('customers.title')}
          value={newCustomerName}
          onChangeText={setNewCustomerName}
          required
          error={quickCustomerError}
        />
        <AppInput
          label={`${t('common.phone')} (${t('common.optional')})`}
          value={newCustomerPhone}
          onChangeText={setNewCustomerPhone}
          keyboardType="phone-pad"
        />
        <AppButton title={t('common.save')} onPress={handleQuickAddCustomer} />
      </ModalSheet>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  customerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  customerHeaderLabel: {
    flex: 1,
    flexShrink: 1,
  },
  quickAddBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    flexShrink: 0,
  },
  quickAddText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  segmentBar: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    padding: 4,
    borderRadius: Radius.md,
  },
  segBtn: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: Colors.primary,
  },
  segText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  segTextActive: {
    color: Colors.textOnPrimary,
  },
  scroll: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxl,
  },
  sectionLabel: {
    ...Typography.captionMedium,
    color: Colors.text,
  },
  prodStrip: {
    gap: Spacing.sm,
    paddingVertical: 2,
  },
  prodChipCard: {
    minWidth: 136,
    maxWidth: 180,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
  },
  prodChipOut: {
    opacity: 0.5,
  },
  prodChipPressed: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  prodChipName: {
    ...Typography.bodyMedium,
    fontSize: 13,
  },
  prodChipPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  prodChipStock: {
    fontSize: 11,
    color: Colors.textMuted,
  },
  cartCard: {
    padding: Spacing.md,
  },
  emptyCart: {
    ...Typography.caption,
    textAlign: 'center',
    paddingVertical: Spacing.sm,
  },
  cartList: {
    gap: Spacing.md,
  },
  cartRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  cartInfo: {
    flex: 1,
    minWidth: 120,
  },
  cartName: {
    ...Typography.bodyMedium,
    fontSize: 14,
  },
  cartUnitPrice: {
    ...Typography.caption,
    fontSize: 12,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  qtyBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyVal: {
    minWidth: 22,
    textAlign: 'center',
    fontWeight: '700',
  },
  qtyInput: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surface,
    textAlign: 'center',
    fontWeight: '700',
    fontSize: 15,
    color: Colors.text,
  },
  checkoutBar: {
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  checkoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  checkoutTotalWrap: {
    flexShrink: 0,
  },
  checkoutMeta: {
    fontSize: 11,
    color: Colors.textMuted,
    fontWeight: '600',
  },
  checkoutTotal: {
    ...Typography.h2,
    color: Colors.primaryDark,
  },
  checkoutBtn: {
    flex: 1,
  },
  lineTotal: {
    minWidth: 70,
    textAlign: 'right',
    fontWeight: '700',
    fontSize: 13,
  },
  fieldBlock: {
    gap: Spacing.xs,
  },
  rowInputs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  halfInput: {
    flex: 1,
    minWidth: 130,
  },
  summaryBox: {
    gap: Spacing.xs,
  },
  sumRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  sumLabel: {
    ...Typography.caption,
    flex: 1,
  },
  sumVal: {
    ...Typography.bodyMedium,
    fontSize: 14,
    flexShrink: 0,
  },
  sumTotalLabel: {
    ...Typography.h3,
  },
  sumTotalVal: {
    ...Typography.h2,
    color: Colors.primaryDark,
  },
  debtLabel: {
    ...Typography.captionMedium,
    color: Colors.warning,
  },
  debtVal: {
    fontWeight: '700',
    color: Colors.warning,
  },
  errorBanner: {
    backgroundColor: Colors.errorSoft,
    color: Colors.error,
    padding: Spacing.md,
    borderRadius: Radius.md,
    fontSize: 13,
    fontWeight: '600',
  },
  receiptBox: {
    gap: Spacing.sm,
  },
  receiptShop: {
    ...Typography.h2,
  },
  receiptMeta: {
    ...Typography.caption,
  },
  receiptDivider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: Spacing.xs,
  },
});
