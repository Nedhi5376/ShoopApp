import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { AppCard } from '@/components/ui/AppCard';
import { Badge } from '@/components/ui/Badge';
import { Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import type { Product } from '@/types/domain';
import { formatCurrency, getStockStatus } from '@/utils/format';

interface ProductCardProps {
  product: Product;
  categoryName?: string;
  currency: string;
  onPress: () => void;
}

export function ProductCard({
  product,
  categoryName,
  currency,
  onPress,
}: ProductCardProps) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();
  const status = getStockStatus(product);

  const badgeTone =
    !product.isActive
      ? 'neutral'
      : status === 'out'
        ? 'error'
        : status === 'low'
          ? 'warning'
          : 'success';

  const badgeLabel = !product.isActive
    ? t('products.archived')
    : status === 'out'
      ? t('products.outOfStock')
      : status === 'low'
        ? t('products.lowStock')
        : t('products.inStock');

  return (
    <AppCard onPress={onPress} style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={styles.name} numberOfLines={1}>
            {product.name}
          </Text>
          {categoryName ? <Text style={styles.category}>{categoryName}</Text> : null}
        </View>
        <Badge label={badgeLabel} tone={badgeTone} />
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>{t('products.sellingPrice')}</Text>
          <Text style={styles.sellingPrice}>
            {formatCurrency(product.sellingPrice, currency)}
          </Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>{t('products.buyingPrice')}</Text>
          <Text style={styles.metricVal}>{formatCurrency(product.buyingPrice, currency)}</Text>
        </View>
        <View style={styles.metricRight}>
          <Text style={styles.metricLabel}>{t('products.currentStock')}</Text>
          <Text
            style={[
              styles.stockVal,
              status === 'out' && styles.stockOut,
              status === 'low' && styles.stockLow,
            ]}>
            {product.currentStock} {product.unit}
          </Text>
        </View>
      </View>
    </AppCard>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  card: {
    gap: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...Typography.h3,
    fontSize: 16,
  },
  category: {
    ...Typography.caption,
  },
  metricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceMuted,
  },
  metric: {
    gap: 2,
    flexShrink: 1,
  },
  metricRight: {
    alignItems: 'flex-end',
    gap: 2,
    flexShrink: 1,
  },
  metricLabel: {
    ...Typography.small,
  },
  sellingPrice: {
    ...Typography.numeric,
    fontSize: 15,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  metricVal: {
    ...Typography.numeric,
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  stockVal: {
    ...Typography.numeric,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  stockLow: {
    color: Colors.warning,
  },
  stockOut: {
    color: Colors.error,
  },
});
