import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import {
  BUSINESS_CATEGORIES_V1,
  resolveCategoryDef,
  resolveFeatureConfig,
  resolveLegacySubcategoryKey,
  type BusinessFeatureConfig,
} from '@/constants/businessCategories';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { LanguageCode } from '@/types/domain';

const FEATURE_LABELS: Record<keyof BusinessFeatureConfig, string> = {
  enableBarcode: 'Barcode Support',
  enableExpiry: 'Expiry Date Tracking',
  enableVariants: 'Product Variants (Size / Color)',
  enableMultipleImages: 'Multiple Product Images',
  enableSerialImei: 'Serial Number / IMEI Tracking',
  enableWarranty: 'Warranty Tracking',
  enableWholesalePricing: 'Wholesale & Bulk Pricing',
  enableCustomerPricing: 'Customer-Specific Pricing',
  enableUnitConversions: 'Unit Conversions (Carton / Dozen / Pcs)',
  enableWeightLength: 'Weight & Length Measurements',
};

const shopSchema = z.object({
  name: z.string().trim().min(2),
  ownerName: z.string().trim().min(2),
  phone: z.string().optional(),
  address: z.string().optional(),
  businessType: z.string().min(1),
  businessSubcategoryKey: z.string().min(1),
  currency: z.string().min(1),
  defaultLanguage: z.enum(['om', 'am', 'en']),
});

type ShopFormValues = z.infer<typeof shopSchema>;

export default function ShopSetupScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { fromSettings, mode } = useLocalSearchParams<{ fromSettings?: string; mode?: string }>();
  const { t } = useTranslation();
  const shop = usePrototypeStore((s) => s.shop);
  const hasCompletedShopSetup = usePrototypeStore((s) => s.hasCompletedShopSetup);
  const language = usePrototypeStore((s) => s.language);
  const setLanguage = usePrototypeStore((s) => s.setLanguage);
  const completeShopSetup = usePrototypeStore((s) => s.completeShopSetup);
  const createBusiness = usePrototypeStore((s) => s.createBusiness);

  const isCreatingNew = mode === 'new';
  const shouldPrefill = !isCreatingNew && (fromSettings === '1' || hasCompletedShopSetup);
  const initialCat = resolveCategoryDef(shop.businessType);
  const initialSubKey = shop.businessSubcategoryKey ?? resolveLegacySubcategoryKey(shop.businessType);

  const [featureConfig, setFeatureConfig] = useState<BusinessFeatureConfig>(() =>
    isCreatingNew
      ? { ...BUSINESS_CATEGORIES_V1[0].defaultConfig }
      : resolveFeatureConfig(shop.businessType, shop.featureConfig)
  );
  const [showAdvanced, setShowAdvanced] = useState(fromSettings === '1');

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<ShopFormValues>({
    resolver: zodResolver(shopSchema),
    defaultValues: {
      name: shouldPrefill ? shop.name : '',
      ownerName: shouldPrefill ? shop.ownerName : isCreatingNew ? shop.ownerName : '',
      phone: shouldPrefill ? (shop.phone ?? '') : '',
      address: shouldPrefill ? (shop.address ?? '') : '',
      businessType: isCreatingNew ? BUSINESS_CATEGORIES_V1[0].key : initialCat.key,
      businessSubcategoryKey: isCreatingNew
        ? BUSINESS_CATEGORIES_V1[0].subcategories[0].key
        : initialSubKey,
      currency: shop.currency,
      defaultLanguage: language,
    },
  });

  const selectedCategoryKey = watch('businessType');
  const selectedCategoryDef = useMemo(
    () => resolveCategoryDef(selectedCategoryKey),
    [selectedCategoryKey]
  );

  const onCategoryChange = (nextKey: string) => {
    const def = resolveCategoryDef(nextKey);
    setValue('businessType', def.key);
    setValue('businessSubcategoryKey', def.subcategories[0]?.key ?? '');
    setFeatureConfig({ ...def.defaultConfig });
  };

  const toggleFeature = (key: keyof BusinessFeatureConfig) => {
    setFeatureConfig((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const onSubmit = (values: ShopFormValues) => {
    const catDef = resolveCategoryDef(values.businessType);
    const subDef = catDef.subcategories.find((s) => s.key === values.businessSubcategoryKey);
    setLanguage(values.defaultLanguage);
    const payload = {
      ...values,
      businessCategoryId: catDef.id,
      businessSubcategoryId: subDef?.id,
      businessSubcategoryKey: subDef?.key ?? values.businessSubcategoryKey,
      businessModel: catDef.businessModel,
      featureConfig,
    };
    if (isCreatingNew) {
      createBusiness(payload);
    } else {
      completeShopSetup(payload);
    }
    if (fromSettings === '1' || isCreatingNew) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <ScreenHeader
        title={t('shopSetup.title')}
        subtitle={t('shopSetup.subtitle')}
        showBack={fromSettings === '1' || isCreatingNew}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
        {fromSettings !== '1' && !isCreatingNew && !hasCompletedShopSetup ? (
          <Badge label={t('shopSetup.setupStep2')} tone="primary" />
        ) : null}
        <Controller
          control={control}
          name="name"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('shopSetup.shopName')}
              value={value}
              onChangeText={onChange}
              placeholder={t('shopSetup.shopNamePlaceholder')}
              required
              error={errors.name ? t('validation.minChars', { count: 2 }) : undefined}
            />
          )}
        />

        <Controller
          control={control}
          name="ownerName"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('shopSetup.ownerName')}
              value={value}
              onChangeText={onChange}
              placeholder={t('shopSetup.ownerNamePlaceholder')}
              required
              error={errors.ownerName ? t('validation.minChars', { count: 2 }) : undefined}
            />
          )}
        />

        <Controller
          control={control}
          name="phone"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={`${t('common.phone')} (${t('common.optional')})`}
              value={value ?? ''}
              onChangeText={onChange}
              placeholder={t('shopSetup.phonePlaceholder')}
              keyboardType="phone-pad"
            />
          )}
        />

        <Controller
          control={control}
          name="address"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={`${t('common.address')} (${t('common.optional')})`}
              value={value ?? ''}
              onChangeText={onChange}
              placeholder={t('shopSetup.addressPlaceholder')}
            />
          )}
        />

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('shopSetup.businessCategory')}</Text>
          <Controller
            control={control}
            name="businessType"
            render={({ field: { value } }) => (
              <ChipSelector
                wrap
                selected={value}
                onSelect={onCategoryChange}
                options={BUSINESS_CATEGORIES_V1.map((cat) => ({
                  value: cat.key,
                  label: t(`businessCategories.${cat.key}`, { defaultValue: cat.name }),
                }))}
              />
            )}
          />
        </View>

        <View style={styles.fieldGroup}>
          <Pressable
            onPress={() => setShowAdvanced((prev) => !prev)}
            accessibilityRole="button"
            style={styles.advancedToggle}>
            <Text style={styles.label}>
              {t('shopSetup.advancedFeatures', { defaultValue: 'Advanced Features (Optional)' })}
            </Text>
            <Ionicons
              name={showAdvanced ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={Colors.textSecondary}
            />
          </Pressable>
          {showAdvanced ? (
            <>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>
                  {t('shopSetup.businessSubcategory', { defaultValue: 'Business Subcategory' })}
                </Text>
                <Controller
                  control={control}
                  name="businessSubcategoryKey"
                  render={({ field: { value, onChange } }) => (
                    <ChipSelector
                      wrap
                      selected={value}
                      onSelect={onChange}
                      options={selectedCategoryDef.subcategories.map((sub) => ({
                        value: sub.key,
                        label: sub.name,
                      }))}
                    />
                  )}
                />
              </View>
              <View style={styles.featureCard}>
                {selectedCategoryDef.relevantFeatures.map((flagKey) => (
                  <View key={flagKey} style={styles.featureRow}>
                    <Text style={styles.featureLabel}>
                      {t(`shopSetup.features.${flagKey}`, { defaultValue: FEATURE_LABELS[flagKey] })}
                    </Text>
                    <Switch
                      value={featureConfig[flagKey]}
                      onValueChange={() => toggleFeature(flagKey)}
                      trackColor={{ false: Colors.border, true: Colors.primarySoft }}
                      thumbColor={featureConfig[flagKey] ? Colors.primary : Colors.textMuted}
                    />
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('common.currency')}</Text>
          <Controller
            control={control}
            name="currency"
            render={({ field: { value, onChange } }) => (
              <ChipSelector
                selected={value}
                onSelect={onChange}
                options={APP_CONFIG.supportedCurrencies.map((c) => ({
                  value: c,
                  label: c === 'ETB' ? 'Ethiopian Birr (ETB)' : 'US Dollar (USD)',
                }))}
              />
            )}
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('shopSetup.defaultLanguage')}</Text>
          <Controller
            control={control}
            name="defaultLanguage"
            render={({ field: { value, onChange } }) => (
              <ChipSelector<LanguageCode>
                selected={value}
                onSelect={(lang) => {
                  onChange(lang);
                  setLanguage(lang);
                }}
                options={APP_CONFIG.languages.map((l) => ({
                  value: l.code,
                  label: l.label,
                }))}
              />
            )}
          />
        </View>
        </ScrollView>

        <View style={styles.footer}>
          <AppButton
            title={fromSettings === '1' ? t('common.save') : t('shopSetup.finishSetup')}
            onPress={handleSubmit(onSubmit)}
          />
        </View>
      </KeyboardAvoidingView>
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
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  featureCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  featureLabel: {
    ...Typography.caption,
    color: Colors.text,
    flex: 1,
    paddingRight: Spacing.sm,
  },
  footer: {
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
