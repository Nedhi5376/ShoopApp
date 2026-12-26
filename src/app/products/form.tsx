import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { getUnitsForBusinessType } from '@/constants/config';
import { resolveFeatureConfig } from '@/constants/businessCategories';
import { Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { canCreateProduct, getEffectiveNowMs } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';

const productSchema = z.object({
  name: z.string().trim().min(2),
  categoryId: z.string().min(1),
  buyingPrice: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().min(0),
  wholesalePrice: z.coerce.number().min(0).optional(),
  minWholesaleQty: z.coerce.number().min(0).optional(),
  unit: z.string().min(1),
  currentStock: z.coerce.number().min(0),
  minimumStock: z.coerce.number().min(0),
  barcode: z.string().optional(),
  expiryDate: z.string().optional(),
  warrantyMonths: z.coerce.number().int().min(0).optional(),
  lengthUnit: z.string().optional(),
  weightUnit: z.string().optional(),
  description: z.string().optional(),
});

type ProductFormValues = z.infer<typeof productSchema>;

export default function ProductFormScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation();

  const products = usePrototypeStore((s) => s.products);
  const categories = usePrototypeStore((s) => s.categories);
  const shop = usePrototypeStore((s) => s.shop);
  const businessType = shop.businessType;
  const featureConfig = resolveFeatureConfig(businessType, shop.featureConfig);
  const allVariants = usePrototypeStore((s) => s.productVariants);
  const allUnits = usePrototypeStore((s) => s.productUnits);
  const allSerials = usePrototypeStore((s) => s.productSerials);
  const allCustomerPrices = usePrototypeStore((s) => s.customerPrices);
  const customers = usePrototypeStore((s) => s.customers);
  const existingVariants = useMemo(
    () => (id ? allVariants.filter((v) => v.productId === id) : []),
    [allVariants, id]
  );
  const existingUnits = useMemo(
    () => (id ? allUnits.filter((u) => u.productId === id) : []),
    [allUnits, id]
  );
  const existingSerials = useMemo(
    () => (id ? allSerials.filter((sn) => sn.productId === id) : []),
    [allSerials, id]
  );
  const existingCustomerPrices = useMemo(
    () => (id ? allCustomerPrices.filter((cp) => cp.productId === id) : []),
    [allCustomerPrices, id]
  );
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const addCategory = usePrototypeStore((s) => s.addCategory);
  const deleteCategory = usePrototypeStore((s) => s.deleteCategory);
  const upsertProduct = usePrototypeStore((s) => s.upsertProduct);
  const upsertProductVariant = usePrototypeStore((s) => s.upsertProductVariant);
  const deleteProductVariant = usePrototypeStore((s) => s.deleteProductVariant);
  const upsertProductUnit = usePrototypeStore((s) => s.upsertProductUnit);
  const deleteProductUnit = usePrototypeStore((s) => s.deleteProductUnit);
  const upsertProductSerial = usePrototypeStore((s) => s.upsertProductSerial);
  const deleteProductSerial = usePrototypeStore((s) => s.deleteProductSerial);
  const upsertCustomerPrice = usePrototypeStore((s) => s.upsertCustomerPrice);
  const deleteCustomerPrice = usePrototypeStore((s) => s.deleteCustomerPrice);
  const [limitError, setLimitError] = useState<string | undefined>();

  const existing = id ? products.find((p) => p.id === id) : undefined;
  const [showMoreOptions, setShowMoreOptions] = useState<boolean>(() =>
    Boolean(
      existing &&
        (existing.barcode ||
          existing.expiryDate ||
          existing.warrantyMonths ||
          existing.wholesalePrice ||
          existing.description ||
          (existing.imageUris && existing.imageUris.length > 0))
    )
  );

  // Custom product category draft
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [unitPickerOpen, setUnitPickerOpen] = useState(false);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState<string | undefined>();

  // Images
  const [imageUris, setImageUris] = useState<string[]>(existing?.imageUris ?? []);

  // Optional category-specific drafts
  const [variantSize, setVariantSize] = useState('');
  const [variantColor, setVariantColor] = useState('');
  const [variantPrice, setVariantPrice] = useState('');
  const [variantStock, setVariantStock] = useState('0');
  const [draftVariants, setDraftVariants] = useState<
    Array<{ size: string; color: string; price?: number; stock: number }>
  >([]);

  const [unitNameDraft, setUnitNameDraft] = useState('carton');
  const [unitFactorDraft, setUnitFactorDraft] = useState('12');
  const [unitPriceDraft, setUnitPriceDraft] = useState('0');
  const [draftUnits, setDraftUnits] = useState<Array<{ unitName: string; conversionFactor: number; retailPrice: number }>>([]);

  const [serialDraft, setSerialDraft] = useState('');
  const [draftSerials, setDraftSerials] = useState<string[]>([]);

  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id ?? '');
  const [customerPriceDraft, setCustomerPriceDraft] = useState('');
  const [draftCustomerPrices, setDraftCustomerPrices] = useState<
    Array<{ customerId: string; customerName: string; customPrice: number }>
  >([]);

  const baseUnits = getUnitsForBusinessType(businessType);
  const availableUnits =
    existing && !baseUnits.includes(existing.unit)
      ? [existing.unit, ...baseUnits]
      : baseUnits;

  const totalVariantStock = useMemo(() => {
    const existingSum = existingVariants.reduce((sum, v) => sum + v.currentStock, 0);
    const draftSum = draftVariants.reduce((sum, v) => sum + v.stock, 0);
    return existingSum + draftSum;
  }, [existingVariants, draftVariants]);
  const hasAnyVariants = featureConfig.enableVariants && (existingVariants.length + draftVariants.length > 0);

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, dirtyFields },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema) as never,
    defaultValues: {
      name: existing?.name ?? '',
      categoryId: existing?.categoryId ?? categories[0]?.id ?? 'cat-1',
      buyingPrice: existing?.buyingPrice ?? 0,
      sellingPrice: existing?.sellingPrice ?? 0,
      wholesalePrice: existing?.wholesalePrice,
      minWholesaleQty: existing?.minWholesaleQty,
      unit: existing?.unit ?? availableUnits[0] ?? 'pcs',
      currentStock: existing?.currentStock ?? 0,
      minimumStock: existing?.minimumStock ?? 5,
      barcode: existing?.barcode ?? '',
      expiryDate: existing?.expiryDate ?? '',
      warrantyMonths: existing?.warrantyMonths,
      lengthUnit: existing?.lengthUnit ?? '',
      weightUnit: existing?.weightUnit ?? '',
      description: existing?.description ?? '',
    },
  });

  const handlePickImages = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t('common.error'), t('products.permissionDenied'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.7,
    });
    if (!result.canceled && result.assets.length > 0) {
      setImageUris((prev) => [...prev, ...result.assets.map((a) => a.uri)]);
    }
  };

  const handleAddCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setCategoryError(t('validation.required'));
      return;
    }
    setCategoryError(undefined);
    const created = addCategory(trimmed);
    setValue('categoryId', created.id, { shouldDirty: true, shouldValidate: true });
    setNewCategoryName('');
    setShowAddCategory(false);
  };

  const handleDeleteCategory = (categoryId: string) => {
    const targetCategory = categories.find((c) => c.id === categoryId);
    Alert.alert(
      t('common.delete'),
      t('products.deleteCategoryConfirm', {
        name: targetCategory?.name ?? '',
        defaultValue: `Delete category "${targetCategory?.name ?? ''}"?`,
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            const res = deleteCategory(categoryId);
            if (!res.ok) {
              Alert.alert(
                t('products.categoryInUseTitle'),
                res.reason === 'last_category'
                  ? t('products.cannotDeleteLastCategory')
                  : t('products.categoryInUse')
              );
              return;
            }
            const remaining = usePrototypeStore.getState().categories;
            if (watch('categoryId') === categoryId && remaining[0]) {
              setValue('categoryId', remaining[0].id, {
                shouldDirty: true,
                shouldValidate: true,
              });
            }
          },
        },
      ]
    );
  };

  const onSubmit = (values: ProductFormValues) => {
    const activeCount = products.filter((p) => p.isActive).length;
    const allowed = canCreateProduct(
      license,
      activeCount,
      getEffectiveNowMs(lastSeenTimestamp),
      trialDays
    );
    if (!allowed.ok) {
      setLimitError(allowed.error.message);
      return;
    }
    setLimitError(undefined);
    const barcode = values.barcode?.trim();
    if (barcode && products.some((p) => p.id !== existing?.id && p.isActive && p.barcode === barcode)) {
      setLimitError(t('fix.duplicateBarcode'));
      return;
    }
    const expiry = values.expiryDate?.trim();
    if (expiry && (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || Number.isNaN(Date.parse(expiry)))) {
      setLimitError(t('fix.badDate'));
      return;
    }
    // Existing stock is the truth: never rebuild it from old variant totals.
    const draftStock = draftVariants.reduce((sum, v) => sum + v.stock, 0);
    const effectiveStock = existing
      ? hasAnyVariants
        ? existing.currentStock + draftStock
        : dirtyFields.currentStock
          ? values.currentStock
          : existing.currentStock
      : hasAnyVariants
        ? totalVariantStock
        : values.currentStock;
    const saved = upsertProduct(
      {
        ...values,
        currentStock: effectiveStock,
        imageUris: featureConfig.enableMultipleImages ? imageUris : existing?.imageUris,
        hasVariants: hasAnyVariants,
        trackSerials: featureConfig.enableSerialImei && (draftSerials.length > 0 || existingSerials.length > 0),
      },
      existing?.id
    );

    for (const v of draftVariants) {
      upsertProductVariant({
        productId: saved.id,
        size: v.size || undefined,
        color: v.color || undefined,
        variantName: [v.size, v.color].filter(Boolean).join(' / ') || 'Default',
        buyingPrice: saved.buyingPrice,
        sellingPrice: v.price && v.price > 0 ? v.price : saved.sellingPrice,
        wholesalePrice: saved.wholesalePrice,
        currentStock: v.stock,
        minimumStock: saved.minimumStock,
        isActive: true,
      });
    }

    for (const u of draftUnits) {
      upsertProductUnit({
        productId: saved.id,
        unitName: u.unitName,
        conversionFactor: u.conversionFactor,
        isBaseUnit: false,
        retailPrice: u.retailPrice > 0 ? u.retailPrice : saved.sellingPrice * u.conversionFactor,
        wholesalePrice: saved.wholesalePrice ? saved.wholesalePrice * u.conversionFactor : undefined,
      });
    }

    for (const sn of draftSerials) {
      upsertProductSerial({
        productId: saved.id,
        serialNumber: sn,
        imei: sn,
        status: 'in_stock',
      });
    }

    for (const cp of draftCustomerPrices) {
      upsertCustomerPrice({
        customerId: cp.customerId,
        productId: saved.id,
        unitName: saved.unit,
        customPrice: cp.customPrice,
      });
    }

    router.back();
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <ScreenHeader
        title={existing ? t('products.editProduct') : t('products.addProduct')}
        showBack
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
        {Number(watch('sellingPrice')) < Number(watch('buyingPrice')) ? (
          <Text style={{ color: Colors.warning }}>{t('fix.belowCost')}</Text>
        ) : null}
        {limitError ? (
          <View style={styles.limitBanner}>
            <Text style={styles.limitText}>{limitError}</Text>
            <AppButton
              title={t('settings.upgradeToPremium')}
              variant="secondary"
              compact
              onPress={() => router.push('/pay' as never)}
            />
          </View>
        ) : null}
        <Controller
          control={control}
          name="name"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('products.name')}
              value={value}
              onChangeText={onChange}
              required
              error={errors.name ? t('validation.required') : undefined}
            />
          )}
        />

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('products.category')}</Text>
          <Controller
            control={control}
            name="categoryId"
            render={({ field: { value } }) => {
              const selectedCat = categories.find((c) => c.id === value);
              return (
                <Pressable
                  onPress={() => {
                    setCategoryError(undefined);
                    setCategoryPickerOpen(true);
                  }}
                  accessibilityRole="button"
                  style={styles.dropdownBtn}>
                  <Text style={styles.dropdownText} numberOfLines={1}>
                    {selectedCat?.name ?? t('products.category')}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color={Colors.textSecondary} />
                </Pressable>
              );
            }}
          />
        </View>

        <View style={styles.rowInputs}>
          <Controller
            control={control}
            name="buyingPrice"
            render={({ field: { value, onChange } }) => (
              <AppInput
                label={t('products.buyingPrice')}
                value={String(value)}
                onChangeText={onChange}
                keyboardType="numeric"
                required
                containerStyle={styles.half}
                error={errors.buyingPrice ? t('validation.nonNegative') : undefined}
              />
            )}
          />
          <Controller
            control={control}
            name="sellingPrice"
            render={({ field: { value, onChange } }) => (
              <AppInput
                label={t('products.sellingPrice')}
                value={String(value)}
                onChangeText={onChange}
                keyboardType="numeric"
                required
                containerStyle={styles.half}
                error={errors.sellingPrice ? t('validation.nonNegative') : undefined}
              />
            )}
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('products.unit')}</Text>
          <Controller
            control={control}
            name="unit"
            render={({ field: { value } }) => (
              <Pressable
                onPress={() => setUnitPickerOpen(true)}
                accessibilityRole="button"
                style={styles.dropdownBtn}>
                <Text style={styles.dropdownText} numberOfLines={1}>
                  {t(`units.${value}`, { defaultValue: value })}
                </Text>
                <Ionicons name="chevron-down" size={18} color={Colors.textSecondary} />
              </Pressable>
            )}
          />
        </View>

        <View style={styles.rowInputs}>
          <Controller
            control={control}
            name="currentStock"
            render={({ field: { value, onChange } }) => (
              <AppInput
                label={t('products.currentStock')}
                value={String(value)}
                onChangeText={onChange}
                keyboardType="numeric"
                required
                containerStyle={styles.half}
                error={errors.currentStock ? t('validation.nonNegative') : undefined}
              />
            )}
          />
          <Controller
            control={control}
            name="minimumStock"
            render={({ field: { value, onChange } }) => (
              <AppInput
                label={t('products.minimumStock')}
                value={String(value)}
                onChangeText={onChange}
                keyboardType="numeric"
                required
                containerStyle={styles.half}
                error={errors.minimumStock ? t('validation.nonNegative') : undefined}
              />
            )}
          />
        </View>

        <Pressable
          onPress={() => setShowMoreOptions((prev) => !prev)}
          accessibilityRole="button"
          style={styles.advancedToggle}>
          <Text style={styles.label}>
            {t('products.moreOptions', { defaultValue: 'More Details & Options (Optional)' })}
          </Text>
          <Ionicons
            name={showMoreOptions ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={Colors.textSecondary}
          />
        </Pressable>

        {showMoreOptions ? (
          <>
        {featureConfig.enableBarcode ? (
          <Controller
            control={control}
            name="barcode"
            render={({ field: { value, onChange } }) => (
              <AppInput
                label={`${t('products.barcode')} (${t('common.optional')})`}
                value={value ?? ''}
                onChangeText={onChange}
              />
            )}
          />
        ) : null}

        {featureConfig.enableMultipleImages ? (
          <View style={styles.fieldGroup}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.label}>
                {t('products.images')} ({imageUris.length})
              </Text>
              <AppButton
                title={t('products.addImages')}
                variant="secondary"
                compact
                onPress={() => {
                  void handlePickImages();
                }}
              />
            </View>
            {imageUris.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.imageRow}>
                {imageUris.map((uri, idx) => (
                  <View key={`${uri}-${idx}`} style={styles.imageWrap}>
                    <Image source={{ uri }} style={styles.imageThumb} />
                    <Pressable
                      style={styles.imageRemoveBtn}
                      onPress={() => setImageUris((prev) => prev.filter((_, i) => i !== idx))}>
                      <Text style={styles.imageRemoveText}>×</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            ) : null}
          </View>
        ) : null}

        {featureConfig.enableWholesalePricing ? (
          <View style={styles.rowInputs}>
            <Controller
              control={control}
              name="wholesalePrice"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label={t('products.wholesalePrice')}
                  value={value !== undefined ? String(value) : ''}
                  onChangeText={onChange}
                  keyboardType="numeric"
                  containerStyle={styles.half}
                />
              )}
            />
            <Controller
              control={control}
              name="minWholesaleQty"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label={t('products.minWholesaleQty')}
                  value={value !== undefined ? String(value) : ''}
                  onChangeText={onChange}
                  keyboardType="numeric"
                  containerStyle={styles.half}
                />
              )}
            />
          </View>
        ) : null}

        {featureConfig.enableExpiry ? (
          <Controller
            control={control}
            name="expiryDate"
            render={({ field: { value, onChange } }) => (
              <AppInput
                label={t('products.expiryDate')}
                value={value ?? ''}
                onChangeText={onChange}
                placeholder={t('products.expiryPlaceholder')}
              />
            )}
          />
        ) : null}

        {featureConfig.enableWarranty ? (
          <Controller
            control={control}
            name="warrantyMonths"
            render={({ field: { value, onChange } }) => (
              <AppInput
                label={t('products.warrantyMonths')}
                value={value !== undefined ? String(value) : ''}
                onChangeText={onChange}
                keyboardType="numeric"
                placeholder={t('products.warrantyPlaceholder')}
              />
            )}
          />
        ) : null}

        {featureConfig.enableWeightLength ? (
          <View style={styles.rowInputs}>
            <Controller
              control={control}
              name="weightUnit"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label={t('products.weightSpec')}
                  value={value ?? ''}
                  onChangeText={onChange}
                  containerStyle={styles.half}
                />
              )}
            />
            <Controller
              control={control}
              name="lengthUnit"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label={t('products.lengthSpec')}
                  value={value ?? ''}
                  onChangeText={onChange}
                  containerStyle={styles.half}
                />
              )}
            />
          </View>
        ) : null}

        {featureConfig.enableVariants ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              {t('products.variants')} ({existingVariants.length + draftVariants.length})
            </Text>
            {hasAnyVariants ? (
              <Text style={styles.syncNotice}>
                {t('products.variantStockSynced', { count: totalVariantStock })}
              </Text>
            ) : null}
            <View style={styles.rowInputs}>
              <AppInput
                label={t('products.size')}
                value={variantSize}
                onChangeText={setVariantSize}
                placeholder={t('products.sizePlaceholder')}
                containerStyle={styles.half}
              />
              <AppInput
                label={t('products.color')}
                value={variantColor}
                onChangeText={setVariantColor}
                placeholder={t('products.colorPlaceholder')}
                containerStyle={styles.half}
              />
            </View>
            <View style={styles.rowInputs}>
              <AppInput
                label={t('products.variantPrice')}
                value={variantPrice}
                onChangeText={setVariantPrice}
                keyboardType="numeric"
                containerStyle={styles.half}
              />
              <AppInput
                label={t('products.variantStock')}
                value={variantStock}
                onChangeText={setVariantStock}
                keyboardType="numeric"
                containerStyle={styles.half}
              />
            </View>
            <AppButton
              title={t('products.addVariant')}
              variant="secondary"
              compact
              onPress={() => {
                if (!variantSize.trim() && !variantColor.trim()) return;
                const parsedPrice = Number(variantPrice);
                setDraftVariants((prev) => [
                  ...prev,
                  {
                    size: variantSize.trim(),
                    color: variantColor.trim(),
                    price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : undefined,
                    stock: Math.max(0, Number(variantStock) || 0),
                  },
                ]);
                setVariantSize('');
                setVariantColor('');
                setVariantPrice('');
                setVariantStock('0');
              }}
            />
            {existingVariants.map((v) => (
              <View key={v.id} style={styles.subItemRow}>
                <Text style={styles.helperText}>
                  • {v.variantName} — {v.sellingPrice} ({v.currentStock})
                </Text>
                <Pressable onPress={() => deleteProductVariant(v.id)}>
                  <Text style={styles.removeLink}>{t('products.remove')}</Text>
                </Pressable>
              </View>
            ))}
            {draftVariants.map((v, idx) => (
              <View key={`${v.size}-${v.color}-${idx}`} style={styles.subItemRow}>
                <Text style={styles.helperText}>
                  • {[v.size, v.color].filter(Boolean).join(' / ')}
                  {v.price ? ` — ${v.price}` : ''} ({v.stock})
                </Text>
                <Pressable onPress={() => setDraftVariants((prev) => prev.filter((_, i) => i !== idx))}>
                  <Text style={styles.removeLink}>{t('products.remove')}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {featureConfig.enableUnitConversions ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              {t('products.unitConversions')} ({existingUnits.length + draftUnits.length})
            </Text>
            <View style={styles.rowInputs}>
              <AppInput
                label={t('products.packUnit')}
                value={unitNameDraft}
                onChangeText={setUnitNameDraft}
                placeholder={t('products.packUnitPlaceholder')}
                containerStyle={styles.half}
              />
              <AppInput
                label={t('products.baseUnitsInside')}
                value={unitFactorDraft}
                onChangeText={setUnitFactorDraft}
                keyboardType="numeric"
                containerStyle={styles.half}
              />
            </View>
            <View style={styles.rowInputs}>
              <AppInput
                label={t('products.unitPrice')}
                value={unitPriceDraft}
                onChangeText={setUnitPriceDraft}
                keyboardType="numeric"
                containerStyle={styles.half}
              />
              <View style={[styles.half, { justifyContent: 'flex-end' }]}>
                <AppButton
                  title={t('products.addUnit')}
                  variant="secondary"
                  compact
                  onPress={() => {
                    const factor = Number(unitFactorDraft);
                    if (!unitNameDraft.trim() || !Number.isFinite(factor) || factor <= 0) return;
                    setDraftUnits((prev) => [
                      ...prev,
                      {
                        unitName: unitNameDraft.trim(),
                        conversionFactor: factor,
                        retailPrice: Math.max(0, Number(unitPriceDraft) || 0),
                      },
                    ]);
                    setUnitNameDraft('');
                    setUnitFactorDraft('1');
                    setUnitPriceDraft('0');
                  }}
                />
              </View>
            </View>
            {existingUnits.map((u) => (
              <View key={u.id} style={styles.subItemRow}>
                <Text style={styles.helperText}>
                  • 1 {u.unitName} = {u.conversionFactor} {watch('unit')} ({u.retailPrice})
                </Text>
                <Pressable onPress={() => deleteProductUnit(u.id)}>
                  <Text style={styles.removeLink}>{t('products.remove')}</Text>
                </Pressable>
              </View>
            ))}
            {draftUnits.map((u, idx) => (
              <View key={`${u.unitName}-${idx}`} style={styles.subItemRow}>
                <Text style={styles.helperText}>
                  • 1 {u.unitName} = {u.conversionFactor} {watch('unit')}
                  {u.retailPrice > 0 ? ` (${u.retailPrice})` : ''}
                </Text>
                <Pressable onPress={() => setDraftUnits((prev) => prev.filter((_, i) => i !== idx))}>
                  <Text style={styles.removeLink}>{t('products.remove')}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {featureConfig.enableSerialImei ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              {t('products.serialsImei')} ({existingSerials.length + draftSerials.length})
            </Text>
            <View style={styles.rowInputs}>
              <AppInput
                label="Serial / IMEI"
                value={serialDraft}
                onChangeText={setSerialDraft}
                placeholder={t('products.serialPlaceholder')}
                containerStyle={styles.half}
              />
              <View style={[styles.half, { justifyContent: 'flex-end' }]}>
                <AppButton
                  title={t('products.addSerial')}
                  variant="secondary"
                  compact
                  onPress={() => {
                    if (!serialDraft.trim()) return;
                    setDraftSerials((prev) => [...prev, serialDraft.trim()]);
                    setSerialDraft('');
                  }}
                />
              </View>
            </View>
            {existingSerials.map((sn) => (
              <View key={sn.id} style={styles.subItemRow}>
                <Text style={styles.helperText}>
                  • {sn.serialNumber} ({sn.status})
                </Text>
                {sn.status === 'in_stock' ? (
                  <Pressable onPress={() => deleteProductSerial(sn.id)}>
                    <Text style={styles.removeLink}>{t('products.remove')}</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {draftSerials.map((sn, idx) => (
              <View key={`${sn}-${idx}`} style={styles.subItemRow}>
                <Text style={styles.helperText}>• {sn}</Text>
                <Pressable onPress={() => setDraftSerials((prev) => prev.filter((_, i) => i !== idx))}>
                  <Text style={styles.removeLink}>{t('products.remove')}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {featureConfig.enableCustomerPricing ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              {t('products.customerPricing')} ({existingCustomerPrices.length + draftCustomerPrices.length})
            </Text>
            {customers.length === 0 ? (
              <Text style={styles.helperText}>{t('products.noCustomers')}</Text>
            ) : (
              <>
                <ChipSelector
                  wrap
                  selected={selectedCustomerId}
                  onSelect={setSelectedCustomerId}
                  options={customers.map((c) => ({ value: c.id, label: c.name }))}
                />
                <View style={styles.inlineAddRow}>
                  <AppInput
                    label={t('products.customPrice')}
                    value={customerPriceDraft}
                    onChangeText={setCustomerPriceDraft}
                    keyboardType="numeric"
                    containerStyle={{ flex: 1 }}
                  />
                  <AppButton
                    title={t('products.addCustomerPrice')}
                    variant="secondary"
                    compact
                    onPress={() => {
                      const price = Number(customerPriceDraft);
                      const targetId = selectedCustomerId || customers[0]?.id;
                      const cust = customers.find((c) => c.id === targetId);
                      if (!cust || !Number.isFinite(price) || price <= 0) return;
                      setDraftCustomerPrices((prev) => [
                        ...prev.filter((item) => item.customerId !== cust.id),
                        { customerId: cust.id, customerName: cust.name, customPrice: price },
                      ]);
                      setCustomerPriceDraft('');
                    }}
                  />
                </View>
              </>
            )}
            {existingCustomerPrices.map((cp) => {
              const custName = customers.find((c) => c.id === cp.customerId)?.name ?? cp.customerId;
              return (
                <View key={cp.id} style={styles.subItemRow}>
                  <Text style={styles.helperText}>
                    • {custName}: {cp.customPrice} / {cp.unitName}
                  </Text>
                  <Pressable onPress={() => deleteCustomerPrice(cp.id)}>
                    <Text style={styles.removeLink}>{t('products.remove')}</Text>
                  </Pressable>
                </View>
              );
            })}
            {draftCustomerPrices.map((cp) => (
              <View key={cp.customerId} style={styles.subItemRow}>
                <Text style={styles.helperText}>
                  • {cp.customerName}: {cp.customPrice}
                </Text>
                <Pressable
                  onPress={() =>
                    setDraftCustomerPrices((prev) => prev.filter((item) => item.customerId !== cp.customerId))
                  }>
                  <Text style={styles.removeLink}>{t('products.remove')}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        <Controller
          control={control}
          name="description"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={`${t('products.description')} (${t('common.optional')})`}
              value={value ?? ''}
              onChangeText={onChange}
              multiline
            />
          )}
        />
          </>
        ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <AppButton title={t('common.save')} onPress={handleSubmit(onSubmit)} />
        </View>
      </KeyboardAvoidingView>

      <ModalSheet
        visible={categoryPickerOpen}
        title={t('products.category')}
        onClose={() => {
          setCategoryPickerOpen(false);
          setShowAddCategory(false);
          setCategoryError(undefined);
        }}>
        <View style={styles.pickerList}>
          {categories.map((cat) => {
            const active = watch('categoryId') === cat.id;
            return (
              <View key={cat.id} style={[styles.pickerRow, active && styles.pickerRowActive]}>
                <Pressable
                  onPress={() => {
                    setValue('categoryId', cat.id, { shouldDirty: true, shouldValidate: true });
                    setCategoryPickerOpen(false);
                  }}
                  style={styles.pickerMain}>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={active ? Colors.primary : Colors.textMuted}
                  />
                  <Text style={[styles.pickerLabel, active && styles.pickerLabelActive]}>
                    {cat.name}
                  </Text>
                </Pressable>
                {categories.length > 1 ? (
                  <Pressable
                    onPress={() => handleDeleteCategory(cat.id)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${cat.name}`}
                    style={styles.pickerDeleteBtn}>
                    <Ionicons name="trash-outline" size={18} color={Colors.error} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>

        {showAddCategory ? (
          <View style={styles.inlineAddRow}>
            <AppInput
              value={newCategoryName}
              onChangeText={(text) => {
                setNewCategoryName(text);
                if (categoryError) setCategoryError(undefined);
              }}
              placeholder={t('products.addCategoryPlaceholder')}
              error={categoryError}
              containerStyle={{ flex: 1 }}
            />
            <AppButton
              title={t('common.add')}
              variant="secondary"
              compact
              style={{ flexShrink: 0 }}
              onPress={() => {
                handleAddCategory();
                if (newCategoryName.trim()) {
                  setCategoryPickerOpen(false);
                }
              }}
            />
          </View>
        ) : (
          <AppButton
            title={`+ ${t('common.add')} ${t('products.category')}`}
            variant="secondary"
            compact
            onPress={() => {
              setCategoryError(undefined);
              setShowAddCategory(true);
            }}
          />
        )}
      </ModalSheet>

      <ModalSheet
        visible={unitPickerOpen}
        title={t('products.unit')}
        onClose={() => setUnitPickerOpen(false)}>
        <View style={styles.pickerList}>
          {availableUnits.map((u) => {
            const active = watch('unit') === u;
            return (
              <View key={u} style={[styles.pickerRow, active && styles.pickerRowActive]}>
                <Pressable
                  onPress={() => {
                    setValue('unit', u, { shouldDirty: true, shouldValidate: true });
                    setUnitPickerOpen(false);
                  }}
                  style={styles.pickerMain}>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={active ? Colors.primary : Colors.textMuted}
                  />
                  <Text style={[styles.pickerLabel, active && styles.pickerLabelActive]}>
                    {t(`units.${u}`, { defaultValue: u })}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </ModalSheet>
    </SafeAreaView>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  fieldGroup: {
    gap: Spacing.sm,
  },
  label: {
    ...Typography.captionMedium,
    color: Colors.text,
  },
  advancedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  helperText: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  rowInputs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  half: {
    flex: 1,
    minWidth: 135,
  },
  limitBanner: {
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: Colors.warning,
    borderRadius: 10,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  limitText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  footer: {
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  inlineAddRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  imageRow: {
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  imageWrap: {
    position: 'relative',
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  imageThumb: {
    width: '100%',
    height: '100%',
  },
  imageRemoveBtn: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageRemoveText: {
    color: Colors.textOnPrimary,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 16,
  },
  syncNotice: {
    ...Typography.caption,
    color: Colors.primaryDark,
    fontWeight: '600',
  },
  subItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingVertical: 2,
  },
  removeLink: {
    ...Typography.caption,
    color: Colors.error,
    fontWeight: '600',
  },
  manageLink: {
    ...Typography.caption,
    color: Colors.primaryDark,
    fontWeight: '600',
  },
  dropdownBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: 10,
  },
  dropdownText: {
    ...Typography.body,
    color: Colors.text,
    flex: 1,
    paddingRight: Spacing.sm,
  },
  pickerList: {
    gap: Spacing.xs,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.md,
    minHeight: 48,
  },
  pickerRowActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  pickerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  pickerLabel: {
    ...Typography.body,
    color: Colors.text,
    flex: 1,
  },
  pickerLabelActive: {
    ...Typography.bodyMedium,
    color: Colors.primaryDark,
  },
  pickerDeleteBtn: {
    padding: Spacing.xs,
  },
});
