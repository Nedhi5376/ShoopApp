import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { Badge } from '@/components/ui/Badge';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { EmptyState } from '@/components/ui/StateViews';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatCurrency, formatDateTime, getStockStatus, roundMoney } from '@/utils/format';

export default function ProductDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();

  const product = usePrototypeStore((s) => s.products.find((p) => p.id === id));
  const categories = usePrototypeStore((s) => s.categories);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const toggleArchiveProduct = usePrototypeStore((s) => s.toggleArchiveProduct);

  if (!product) {
    return (
      <View style={styles.container}>
        <ScreenHeader title={t('products.productDetails')} showBack />
        <EmptyState title={t('products.emptyTitle')} />
      </View>
    );
  }

  const category = categories.find((c) => c.id === product.categoryId);
  const stockStatus = getStockStatus(product);
  const unitMargin = roundMoney(product.sellingPrice - product.buyingPrice);

  return (
    <View style={styles.container}>
      <ScreenHeader title={t('products.productDetails')} showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <AppCard style={styles.card}>
          <View style={styles.topRow}>
            <View style={styles.titleWrap}>
              <Text style={styles.name}>{product.name}</Text>
              <Text style={styles.cat}>{category?.name ?? '-'}</Text>
            </View>
            <Badge
              label={
                !product.isActive
                  ? t('products.archived')
                  : stockStatus === 'out'
                    ? t('products.outOfStock')
                    : stockStatus === 'low'
                      ? t('products.lowStock')
                      : t('products.inStock')
              }
              tone={
                !product.isActive
                  ? 'neutral'
                  : stockStatus === 'out'
                    ? 'error'
                    : stockStatus === 'low'
                      ? 'warning'
                      : 'success'
              }
            />
          </View>

          {product.description ? (
            <Text style={styles.desc}>{product.description}</Text>
          ) : null}

          <View style={styles.divider} />

          <View style={styles.row}>
            <Text style={styles.label}>{t('products.buyingPrice')}</Text>
            <Text style={styles.val}>{formatCurrency(product.buyingPrice, currency)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('products.sellingPrice')}</Text>
            <Text style={styles.valPrimary}>{formatCurrency(product.sellingPrice, currency)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('products.margin')}</Text>
            <Text style={styles.val}>{formatCurrency(unitMargin, currency)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('products.currentStock')}</Text>
            <Text style={styles.val}>
              {product.currentStock} {product.unit}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('products.minimumStock')}</Text>
            <Text style={styles.val}>
              {product.minimumStock} {product.unit}
            </Text>
          </View>
          {product.barcode ? (
            <View style={styles.row}>
              <Text style={styles.label}>{t('products.barcode')}</Text>
              <Text style={styles.val}>{product.barcode}</Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.label}>{t('common.date')}</Text>
            <Text style={styles.val}>{formatDateTime(product.updatedAt)}</Text>
          </View>
        </AppCard>

        <View style={styles.actions}>
          <AppButton
            title={t('products.editProduct')}
            onPress={() => router.push({ pathname: '/products/form', params: { id: product.id } })}
          />
          <AppButton
            title={t('inventory.adjustStock')}
            variant="secondary"
            onPress={() => router.push('/inventory')}
          />
          <AppButton
            title={product.isActive ? t('common.archive') : t('common.restore')}
            variant="outline"
            onPress={() => toggleArchiveProduct(product.id)}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  card: {
    gap: Spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  titleWrap: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...Typography.h2,
  },
  cat: {
    ...Typography.caption,
  },
  desc: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    ...Typography.caption,
  },
  val: {
    ...Typography.bodyMedium,
  },
  valPrimary: {
    ...Typography.bodyMedium,
    color: Colors.primaryDark,
  },
  actions: {
    gap: Spacing.sm,
  },
});
