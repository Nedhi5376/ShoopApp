import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG, getUnitsForBusinessType } from '@/constants/config';
import { resolveFeatureConfig } from '@/constants/businessCategories';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { canCreateProduct } from '@/services/licensePolicy';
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
  const existingVariants = useMemo(
    () => (id ? allVariants.filter((v) => v.productId === id) : []),
    [allVariants, id]
  );
  const existingUnits = useMemo(
    () => (id ? allUnits.filter((u) => u.productId === id) : []),
    [allUnits, id]
  );
  const license = usePrototypeStore((s) => s.license);
  const freeUsesUsed = usePrototypeStore((s) => s.freeUsesUsed);
  const upsertProduct = usePrototypeStore((s) => s.upsertProduct);
  const upsertProductVariant = usePrototypeStore((s) => s.upsertProductVariant);
  const upsertProductUnit = usePrototypeStore((s) => s.upsertProductUnit);
  const upsertProductSerial = usePrototypeStore((s) => s.upsertProductSerial);
  const [limitError, setLimitError] = useState<string | undefined>();

  // Optional category-specific drafts
  const [variantSize, setVariantSize] = useState('');
  const [variantColor, setVariantColor] = useState('');
  const [variantStock, setVariantStock] = useState('0');
  const [draftVariants, setDraftVariants] = useState<Array<{ size: string; color: string; stock: number }>>([]);

  const [unitNameDraft, setUnitNameDraft] = useState('carton');
  const [unitFactorDraft, setUnitFactorDraft] = useState('12');
  const [unitPriceDraft, setUnitPriceDraft] = useState('0');
  const [draftUnits, setDraftUnits] = useState<Array<{ unitName: string; conversionFactor: number; retailPrice: number }>>([]);

  const [serialDraft, setSerialDraft] = useState('');
  const [draftSerials, setDraftSerials] = useState<string[]>([]);

  const existing = id ? products.find((p) => p.id === id) : undefined;
  const baseUnits = getUnitsForBusinessType(businessType);
  const availableUnits =
    existing && !baseUnits.includes(existing.unit)
      ? [existing.unit, ...baseUnits]
      : baseUnits;

  const {
    control,
    handleSubmit,
    formState: { errors },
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

  const onSubmit = (values: ProductFormValues) => {
    if (!existing) {
      const activeCount = products.filter((p) => p.isActive).length;
      const allowed = canCreateProduct(license, activeCount, freeUsesUsed);
      if (!allowed.ok) {
        setLimitError(allowed.error.message);
        return;
      }
    }
    setLimitError(undefined);
    const saved = upsertProduct(
      {
        ...values,
        hasVariants: featureConfig.enableVariants && (draftVariants.length > 0 || existingVariants.length > 0),
        trackSerials: featureConfig.enableSerialImei && draftSerials.length > 0,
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
        sellingPrice: saved.sellingPrice,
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
        {limitError ? (
          <View style={styles.limitBanner}>
            <Text style={styles.limitText}>{limitError}</Text>
            <AppButton
              title={t('settings.upgradeToPremium')}
              variant="secondary"
              compact
              onPress={() => router.push('/(tabs)/pay' as never)}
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
            render={({ field: { value, onChange } }) => (
              <ChipSelector
                wrap
                selected={value}
                onSelect={onChange}
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
              />
            )}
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
            render={({ field: { value, onChange } }) => (
              <ChipSelector
                wrap
                selected={value}
                onSelect={onChange}
                options={availableUnits.map((u) => ({
                  value: u,
                  label: t(`units.${u}`),
                }))}
              />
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

        {featureConfig.enableWholesalePricing ? (
          <View style={styles.rowInputs}>
            <Controller
              control={control}
              name="wholesalePrice"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label="Wholesale Price"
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
                  label="Min Wholesale Qty"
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
                label="Expiry Date (YYYY-MM-DD)"
                value={value ?? ''}
                onChangeText={onChange}
                placeholder="e.g. 2027-06-30"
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
                label="Warranty (Months)"
                value={value !== undefined ? String(value) : ''}
                onChangeText={onChange}
                keyboardType="numeric"
                placeholder="e.g. 12"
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
                  label="Weight Spec (e.g. 50kg)"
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
                  label="Length Spec (e.g. 6m)"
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
              Variants ({existingVariants.length + draftVariants.length})
            </Text>
            <View style={styles.rowInputs}>
              <AppInput
                label="Size"
                value={variantSize}
                onChangeText={setVariantSize}
                placeholder="e.g. L / 42"
                containerStyle={styles.half}
              />
              <AppInput
                label="Color"
                value={variantColor}
                onChangeText={setVariantColor}
                placeholder="e.g. Black"
                containerStyle={styles.half}
              />
            </View>
            <View style={styles.rowInputs}>
              <AppInput
                label="Variant Stock"
                value={variantStock}
                onChangeText={setVariantStock}
                keyboardType="numeric"
                containerStyle={styles.half}
              />
              <View style={[styles.half, { justifyContent: 'flex-end' }]}>
                <AppButton
                  title="+ Add Variant"
                  variant="secondary"
                  compact
                  onPress={() => {
                    if (!variantSize.trim() && !variantColor.trim()) return;
                    setDraftVariants((prev) => [
                      ...prev,
                      {
                        size: variantSize.trim(),
                        color: variantColor.trim(),
                        stock: Math.max(0, Number(variantStock) || 0),
                      },
                    ]);
                    setVariantSize('');
                    setVariantColor('');
                    setVariantStock('0');
                  }}
                />
              </View>
            </View>
            {draftVariants.map((v, idx) => (
              <Text key={`${v.size}-${v.color}-${idx}`} style={styles.helperText}>
                • {[v.size, v.color].filter(Boolean).join(' / ')} — Stock: {v.stock}
              </Text>
            ))}
          </View>
        ) : null}

        {featureConfig.enableUnitConversions ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              Unit Conversions ({existingUnits.length + draftUnits.length})
            </Text>
            <View style={styles.rowInputs}>
              <AppInput
                label="Pack Unit"
                value={unitNameDraft}
                onChangeText={setUnitNameDraft}
                placeholder="carton / dozen"
                containerStyle={styles.half}
              />
              <AppInput
                label="Base Units Inside"
                value={unitFactorDraft}
                onChangeText={setUnitFactorDraft}
                keyboardType="numeric"
                containerStyle={styles.half}
              />
            </View>
            <View style={styles.rowInputs}>
              <AppInput
                label="Unit Price"
                value={unitPriceDraft}
                onChangeText={setUnitPriceDraft}
                keyboardType="numeric"
                containerStyle={styles.half}
              />
              <View style={[styles.half, { justifyContent: 'flex-end' }]}>
                <AppButton
                  title="+ Add Unit"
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
            {draftUnits.map((u, idx) => (
              <Text key={`${u.unitName}-${idx}`} style={styles.helperText}>
                • 1 {u.unitName} = {u.conversionFactor} base units
              </Text>
            ))}
          </View>
        ) : null}

        {featureConfig.enableSerialImei ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Serial / IMEI Numbers ({draftSerials.length})</Text>
            <View style={styles.rowInputs}>
              <AppInput
                label="Serial / IMEI"
                value={serialDraft}
                onChangeText={setSerialDraft}
                placeholder="Enter IMEI or Serial"
                containerStyle={styles.half}
              />
              <View style={[styles.half, { justifyContent: 'flex-end' }]}>
                <AppButton
                  title="+ Add IMEI"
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
            {draftSerials.map((sn, idx) => (
              <Text key={`${sn}-${idx}`} style={styles.helperText}>
                • {sn}
              </Text>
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
        </ScrollView>

        <View style={styles.footer}>
          <AppButton title={t('common.save')} onPress={handleSubmit(onSubmit)} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
});
