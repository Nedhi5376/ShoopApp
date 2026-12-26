import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { TransactionRow } from '@/components/cards/TransactionRow';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { canPerformFreeAction, getEffectiveNowMs } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { Product } from '@/types/domain';
import { formatCurrency, formatDateTime, getStockStatus, roundMoney } from '@/utils/format';

export default function InventoryScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();
  const { filter: filterParam, productId } = useLocalSearchParams<{
    filter?: string;
    productId?: string;
  }>();

  const products = usePrototypeStore((s) => s.products);
  const stockMovements = usePrototypeStore((s) => s.stockMovements);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const adjustStock = usePrototypeStore((s) => s.adjustStock);

  const [filter, setFilter] = useState<'all' | 'low'>(
    filterParam === 'low' ? 'low' : 'all'
  );
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'remove'>('add');
  const [qtyText, setQtyText] = useState('');
  const [adjustError, setAdjustError] = useState<string | undefined>();
  const [noteText, setNoteText] = useState('');

  useEffect(() => {
    if (filterParam === 'low' || filterParam === 'all') {
      setFilter(filterParam);
    }
  }, [filterParam]);

  useEffect(() => {
    if (!productId) return;
    const match = products.find((p) => p.id === productId && p.isActive);
    if (match) {
      setSelectedProduct(match);
      setAdjustMode('add');
      setQtyText('');
      setAdjustError(undefined);
      setNoteText('');
    }
  }, [productId, products]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p.name])),
    [products]
  );

  const activeProducts = products.filter((p) => p.isActive);
  const visible =
    filter === 'low'
      ? activeProducts.filter((p) => getStockStatus(p) !== 'ok')
      : activeProducts;

  const stockCostValue = roundMoney(
    activeProducts.reduce((sum, p) => sum + p.currentStock * p.buyingPrice, 0)
  );

  const parsedQty = Number(qtyText);
  const validQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;
  const computedDelta = adjustMode === 'add' ? validQty : -validQty;
  const previewStock = selectedProduct
    ? Math.max(0, selectedProduct.currentStock + computedDelta)
    : 0;

  const handleAdjust = () => {
    if (!selectedProduct) return;
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
    if (!allowed.ok) {
      setAdjustError(allowed.error.message);
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setAdjustError(t('validation.positive'));
      return;
    }
    adjustStock(selectedProduct.id, computedDelta, noteText.trim() || undefined);
    setSelectedProduct(null);
    setQtyText('');
    setAdjustError(undefined);
    setNoteText('');
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('inventory.title')} showBack />

      <ScrollView contentContainerStyle={styles.content}>
        <AppCard style={styles.banner}>
          <Text style={styles.bannerLabel}>{t('inventory.stockValue')}</Text>
          <Text style={styles.bannerVal}>{formatCurrency(stockCostValue, currency)}</Text>
        </AppCard>

        <ChipSelector<'all' | 'low'>
          selected={filter}
          onSelect={setFilter}
          options={[
            { value: 'all', label: t('inventory.allItems') },
            { value: 'low', label: t('inventory.lowOnly') },
          ]}
        />

        {visible.map((p) => {
          const st = getStockStatus(p);
          return (
            <AppCard key={p.id} style={styles.itemCard}>
              <View style={styles.itemRow}>
                <View style={styles.itemInfo}>
                  <Text style={styles.itemName}>{p.name}</Text>
                  <Text style={styles.itemMeta}>
                    {p.currentStock} {p.unit} • min {p.minimumStock} {p.unit}
                  </Text>
                </View>
                <Badge
                  label={
                    st === 'out'
                      ? t('products.outOfStock')
                      : st === 'low'
                        ? t('products.lowStock')
                        : t('products.inStock')
                  }
                  tone={st === 'out' ? 'error' : st === 'low' ? 'warning' : 'success'}
                />
              </View>
              <AppButton
                title={t('inventory.adjustStock')}
                variant="secondary"
                compact
                onPress={() => {
                  setSelectedProduct(p);
                  setAdjustMode('add');
                  setQtyText('');
                  setAdjustError(undefined);
                  setNoteText('');
                }}
              />
            </AppCard>
          );
        })}

        <Text style={styles.sectionTitle}>{t('inventory.movementHistory')}</Text>
        {stockMovements.slice(0, 12).map((m) => (
          <TransactionRow
            key={m.id}
            icon={m.quantityDelta >= 0 ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'}
            iconBg={m.quantityDelta >= 0 ? Colors.successSoft : Colors.warningSoft}
            iconColor={m.quantityDelta >= 0 ? Colors.success : Colors.warning}
            title={productMap.get(m.productId) ?? m.productId}
            subtitle={`${formatDateTime(m.createdAt)}${m.note ? ` • ${m.note}` : ''}`}
            amount={`${m.quantityDelta > 0 ? '+' : ''}${m.quantityDelta}`}
            badgeLabel={m.movementType}
            badgeTone="neutral"
          />
        ))}
      </ScrollView>

      <ModalSheet
        visible={Boolean(selectedProduct)}
        title={`${t('inventory.adjustStock')}: ${selectedProduct?.name ?? ''}`}
        onClose={() => {
          setSelectedProduct(null);
          setAdjustError(undefined);
        }}>
        <ChipSelector<'add' | 'remove'>
          selected={adjustMode}
          onSelect={(mode) => {
            setAdjustMode(mode);
            if (adjustError) setAdjustError(undefined);
          }}
          options={[
            { value: 'add', label: `+ ${t('common.add')}` },
            { value: 'remove', label: `- ${t('products.remove')}` },
          ]}
        />
        <AppInput
          label={t('purchases.quantity')}
          value={qtyText}
          onChangeText={(v) => {
            setQtyText(v);
            if (adjustError) setAdjustError(undefined);
          }}
          placeholder="0"
          keyboardType="numeric"
          required
          error={adjustError}
          helperText={
            selectedProduct
              ? `${selectedProduct.currentStock} ${selectedProduct.unit} → ${previewStock} ${selectedProduct.unit}`
              : undefined
          }
        />
        <AppInput
          label={t('inventory.reason')}
          value={noteText}
          onChangeText={setNoteText}
        />
        <AppButton title={t('common.save')} onPress={handleAdjust} />
      </ModalSheet>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  bannerLabel: { ...Typography.captionMedium, flex: 1 },
  bannerVal: { ...Typography.h2, color: Colors.primaryDark },
  itemCard: { gap: Spacing.sm },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md },
  itemInfo: { flex: 1, gap: 2 },
  itemName: { ...Typography.bodyMedium },
  itemMeta: { ...Typography.caption },
  sectionTitle: { ...Typography.h3, marginTop: Spacing.sm },
});
