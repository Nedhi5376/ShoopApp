import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG, getUnitsForBusinessType } from '@/constants/config';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { canCreateProduct } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';

const productSchema = z.object({
  name: z.string().trim().min(2),
  categoryId: z.string().min(1),
  buyingPrice: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().min(0),
  unit: z.string().min(1),
  currentStock: z.coerce.number().min(0),
  minimumStock: z.coerce.number().min(0),
  barcode: z.string().optional(),
  description: z.string().optional(),
});

type ProductFormValues = z.infer<typeof productSchema>;

export default function ProductFormScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation();

  const products = usePrototypeStore((s) => s.products);
  const categories = usePrototypeStore((s) => s.categories);
  const businessType = usePrototypeStore((s) => s.shop.businessType);
  const license = usePrototypeStore((s) => s.license);
  const freeUsesUsed = usePrototypeStore((s) => s.freeUsesUsed);
  const upsertProduct = usePrototypeStore((s) => s.upsertProduct);
  const [limitError, setLimitError] = useState<string | undefined>();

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
      unit: existing?.unit ?? availableUnits[0] ?? 'pcs',
      currentStock: existing?.currentStock ?? 0,
      minimumStock: existing?.minimumStock ?? 5,
      barcode: existing?.barcode ?? '',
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
    upsertProduct(values, existing?.id);
    router.back();
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <ScreenHeader
        title={existing ? t('products.editProduct') : t('products.addProduct')}
        showBack
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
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
  rowInputs: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  half: {
    flex: 1,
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
