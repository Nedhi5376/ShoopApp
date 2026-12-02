import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { APP_CONFIG } from '@/constants/config';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import type { LanguageCode } from '@/types/domain';

const shopSchema = z.object({
  name: z.string().trim().min(2),
  ownerName: z.string().trim().min(2),
  phone: z.string().optional(),
  address: z.string().optional(),
  businessType: z.string().min(1),
  currency: z.string().min(1),
  defaultLanguage: z.enum(['om', 'am', 'en']),
});

type ShopFormValues = z.infer<typeof shopSchema>;

export default function ShopSetupScreen() {
  const router = useRouter();
  const { fromSettings } = useLocalSearchParams<{ fromSettings?: string }>();
  const { t } = useTranslation();
  const shop = usePrototypeStore((s) => s.shop);
  const hasCompletedShopSetup = usePrototypeStore((s) => s.hasCompletedShopSetup);
  const language = usePrototypeStore((s) => s.language);
  const setLanguage = usePrototypeStore((s) => s.setLanguage);
  const completeShopSetup = usePrototypeStore((s) => s.completeShopSetup);

  const shouldPrefill = fromSettings === '1' || hasCompletedShopSetup;

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ShopFormValues>({
    resolver: zodResolver(shopSchema),
    defaultValues: {
      name: shouldPrefill ? shop.name : '',
      ownerName: shouldPrefill ? shop.ownerName : '',
      phone: shouldPrefill ? (shop.phone ?? '') : '',
      address: shouldPrefill ? (shop.address ?? '') : '',
      businessType: shop.businessType,
      currency: shop.currency,
      defaultLanguage: language,
    },
  });

  const onSubmit = (values: ShopFormValues) => {
    setLanguage(values.defaultLanguage);
    completeShopSetup(values);
    if (fromSettings === '1') {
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
        showBack={fromSettings === '1'}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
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
            render={({ field: { value, onChange } }) => (
              <ChipSelector
                wrap
                selected={value}
                onSelect={onChange}
                options={APP_CONFIG.businessCategories.map((cat) => ({
                  value: cat,
                  label: t(`businessCategories.${cat}`),
                }))}
              />
            )}
          />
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
  footer: {
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
