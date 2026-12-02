import React, { useMemo, useState } from 'react';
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
import { Colors, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { Product } from '@/types/domain';
import { formatCurrency, formatDateTime, getStockStatus, roundMoney } from '@/utils/format';

export default function InventoryScreen() {
  const { t } = useTranslation();

  const products = usePrototypeStore((s) => s.products);
  const stockMovements = usePrototypeStore((s) => s.stockMovements);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const adjustStock = usePrototypeStore((s) => s.adjustStock);

  const [filter, setFilter] = useState<'all' | 'low'>('all');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [deltaText, setDeltaText] = useState('');
  const [noteText, setNoteText] = useState('');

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

  const handleAdjust = () => {
    if (!selectedProduct) return;
    const delta = Number(deltaText);
    if (!Number.isFinite(delta) || delta === 0) return;
    adjustStock(selectedProduct.id, delta, noteText.trim() || undefined);
    setSelectedProduct(null);
    setDeltaText('');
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
                  setDeltaText('');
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
        onClose={() => setSelectedProduct(null)}>
        <AppInput
          label={t('inventory.newStockQty')}
          value={deltaText}
          onChangeText={setDeltaText}
          placeholder="e.g. +10 or -2"
          keyboardType="numbers-and-punctuation"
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

const styles = StyleSheet.create({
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
