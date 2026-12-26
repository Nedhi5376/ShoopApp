import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { Badge } from '@/components/ui/Badge';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { EmptyState } from '@/components/ui/StateViews';
import { Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { canPerformFreeAction, getEffectiveNowMs } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatCurrency, formatDateTime, getStockStatus, roundMoney } from '@/utils/format';

export default function ProductDetailScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();

  const product = usePrototypeStore((s) => s.products.find((p) => p.id === id));
  const categories = usePrototypeStore((s) => s.categories);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const allVariants = usePrototypeStore((s) => s.productVariants);
  const allUnits = usePrototypeStore((s) => s.productUnits);
  const allSerials = usePrototypeStore((s) => s.productSerials);
  const variants = useMemo(
    () => allVariants.filter((v) => v.productId === id),
    [allVariants, id]
  );
  const units = useMemo(
    () => allUnits.filter((u) => u.productId === id),
    [allUnits, id]
  );
  const serials = useMemo(
    () => allSerials.filter((sn) => sn.productId === id),
    [allSerials, id]
  );
  const toggleArchiveProduct = usePrototypeStore((s) => s.toggleArchiveProduct);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const [limitError, setLimitError] = useState<string | undefined>();

  const ensureWriteAllowed = () => {
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
    if (!allowed.ok) {
      setLimitError(allowed.error.message);
      return false;
    }
    setLimitError(undefined);
    return true;
  };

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

          {product.imageUris && product.imageUris.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.imageRow}>
              {product.imageUris.map((uri, idx) => (
                <Image key={`${uri}-${idx}`} source={{ uri }} style={styles.imageThumb} />
              ))}
            </ScrollView>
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
          {product.wholesalePrice !== undefined ? (
            <View style={styles.row}>
              <Text style={styles.label}>{t('products.wholesalePrice')}</Text>
              <Text style={styles.val}>
                {formatCurrency(product.wholesalePrice, currency)}
                {product.minWholesaleQty ? ` (min ${product.minWholesaleQty})` : ''}
              </Text>
            </View>
          ) : null}
          {product.expiryDate ? (
            <View style={styles.row}>
              <Text style={styles.label}>{t('products.expiryDate')}</Text>
              <Text style={styles.val}>{product.expiryDate}</Text>
            </View>
          ) : null}
          {product.warrantyMonths ? (
            <View style={styles.row}>
              <Text style={styles.label}>{t('products.warrantyMonths')}</Text>
              <Text style={styles.val}>{product.warrantyMonths}</Text>
            </View>
          ) : null}
          {product.weightUnit || product.lengthUnit ? (
            <View style={styles.row}>
              <Text style={styles.label}>{t('products.specs')}</Text>
              <Text style={styles.val}>
                {[product.weightUnit, product.lengthUnit].filter(Boolean).join(' • ')}
              </Text>
            </View>
          ) : null}
          {variants.length > 0 ? (
            <View style={styles.row}>
              <Text style={styles.label}>{t('products.variants')}</Text>
              <Text style={styles.val}>
                {variants.map((v) => `${v.variantName} (${v.currentStock})`).join(', ')}
              </Text>
            </View>
          ) : null}
          {units.length > 0 ? (
            <View style={styles.row}>
              <Text style={styles.label}>{t('products.units')}</Text>
              <Text style={styles.val}>
                {units.map((u) => `1 ${u.unitName} = ${u.conversionFactor} ${product.unit}`).join(', ')}
              </Text>
            </View>
          ) : null}
          {serials.length > 0 ? (
            <View style={styles.row}>
              <Text style={styles.label}>{t('products.inStockSerials')}</Text>
              <Text style={styles.val}>
                {serials.filter((s) => s.status === 'in_stock').length} / {serials.length}
              </Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.label}>{t('common.date')}</Text>
            <Text style={styles.val}>{formatDateTime(product.updatedAt)}</Text>
          </View>
        </AppCard>

        <View style={styles.actions}>
          {limitError ? (
            <AppCard style={styles.limitBanner}>
              <Text style={styles.limitBannerText}>{limitError}</Text>
              <AppButton
                title={t('settings.upgradeToPremium')}
                variant="secondary"
                compact
                onPress={() => router.push('/upgrade' as never)}
              />
            </AppCard>
          ) : null}
          <AppButton
            title={t('products.editProduct')}
            onPress={() => {
              if (!ensureWriteAllowed()) return;
              router.push({ pathname: '/products/form', params: { id: product.id } });
            }}
          />
          <AppButton
            title={t('inventory.adjustStock')}
            variant="secondary"
            onPress={() => {
              if (!ensureWriteAllowed()) return;
              router.push({ pathname: '/inventory', params: { productId: product.id } } as never);
            }}
          />
          <AppButton
            title={product.isActive ? t('common.archive') : t('common.restore')}
            variant="outline"
            onPress={() => {
              if (!ensureWriteAllowed()) return;
              toggleArchiveProduct(product.id);
            }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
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
    gap: Spacing.md,
  },
  label: {
    ...Typography.caption,
    flexShrink: 1,
  },
  val: {
    ...Typography.bodyMedium,
    flexShrink: 1,
    textAlign: 'right',
  },
  valPrimary: {
    ...Typography.bodyMedium,
    color: Colors.primaryDark,
    flexShrink: 1,
    textAlign: 'right',
  },
  actions: {
    gap: Spacing.sm,
  },
  limitBanner: {
    backgroundColor: Colors.errorSoft,
    gap: Spacing.xs,
  },
  limitBannerText: {
    ...Typography.caption,
    color: Colors.error,
    fontWeight: '600',
  },
  imageRow: {
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  imageThumb: {
    width: 72,
    height: 72,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
