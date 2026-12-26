import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { TransactionRow } from '@/components/cards/TransactionRow';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { EmptyState } from '@/components/ui/StateViews';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { canPerformFreeAction, getEffectiveNowMs } from '@/services/licensePolicy';
import { usePrototypeStore } from '@/store/usePrototypeStore';
import { formatCurrency, formatShortDate } from '@/utils/format';

const expenseSchema = z.object({
  title: z.string().trim().min(2),
  category: z.string().min(1),
  amount: z.coerce.number().positive(),
  description: z.string().optional(),
});

type ExpenseForm = z.infer<typeof expenseSchema>;

export default function ExpensesScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();
  const router = useRouter();

  const expenses = usePrototypeStore((s) => s.expenses);
  const customCategories = usePrototypeStore((s) => s.customExpenseCategories);
  const currency = usePrototypeStore((s) => s.shop.currency);
  const license = usePrototypeStore((s) => s.license);
  const lastSeenTimestamp = usePrototypeStore((s) => s.lastSeenTimestamp);
  const trialDays = usePrototypeStore((s) => s.remoteLicenseConfig.trialDays);
  const addExpense = usePrototypeStore((s) => s.addExpense);
  const addCustomCategory = usePrototypeStore((s) => s.addCustomExpenseCategory);

  const [modalOpen, setModalOpen] = useState(false);
  const [newCatText, setNewCatText] = useState('');
  const [limitError, setLimitError] = useState<string | undefined>();

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<ExpenseForm>({
    resolver: zodResolver(expenseSchema) as never,
    defaultValues: { title: '', category: 'rent', amount: 0, description: '' },
  });

  const allCategoryOptions = useMemo(
    () => [
      ...APP_CONFIG.defaultExpenseCategories.map((c) => ({
        value: c,
        label: t(`expenses.categories.${c}`),
      })),
      ...customCategories.map((c) => ({ value: c, label: c })),
    ],
    [customCategories, t]
  );

  const total = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const onSave = (values: ExpenseForm) => {
    const allowed = canPerformFreeAction(license, getEffectiveNowMs(lastSeenTimestamp), trialDays);
    if (!allowed.ok) {
      setLimitError(allowed.error.message);
      return;
    }
    setLimitError(undefined);
    addExpense({
      ...values,
      expenseDate: new Date().toISOString(),
    });
    reset();
    setModalOpen(false);
  };

  const formatCatLabel = (cat: string) =>
    (APP_CONFIG.defaultExpenseCategories as readonly string[]).includes(cat)
      ? t(`expenses.categories.${cat}`)
      : cat;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t('expenses.title')}
        showBack
        rightSlot={
          <Pressable onPress={() => setModalOpen(true)} style={styles.addBtn}>
            <Ionicons name="add" size={22} color={Colors.textOnPrimary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content}>
        <AppCard style={styles.banner}>
          <Text style={styles.bannerLabel}>{t('expenses.totalExpenses')}</Text>
          <Text style={styles.bannerVal}>{formatCurrency(total, currency)}</Text>
        </AppCard>

        {expenses.length === 0 ? (
          <EmptyState
            icon="wallet-outline"
            title={t('expenses.emptyTitle')}
            description={t('expenses.emptyDesc')}
            actionLabel={t('expenses.addExpense')}
            onAction={() => setModalOpen(true)}
          />
        ) : (
          expenses.map((exp) => (
            <TransactionRow
              key={exp.id}
              icon="wallet-outline"
              iconBg={Colors.warningSoft}
              iconColor={Colors.warning}
              title={exp.title}
              subtitle={`${formatCatLabel(exp.category)} • ${formatShortDate(exp.expenseDate)}`}
              amount={formatCurrency(exp.amount, currency)}
              badgeLabel={formatCatLabel(exp.category)}
              badgeTone="neutral"
            />
          ))
        )}
      </ScrollView>

      <ModalSheet
        visible={modalOpen}
        title={t('expenses.addExpense')}
        onClose={() => setModalOpen(false)}>
        <Controller
          control={control}
          name="title"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('expenses.expenseTitle')}
              value={value}
              onChangeText={onChange}
              required
              error={errors.title ? t('validation.minChars', { count: 2 }) : undefined}
            />
          )}
        />

        <Text style={styles.label}>{t('expenses.category')}</Text>
        <Controller
          control={control}
          name="category"
          render={({ field: { value, onChange } }) => (
            <ChipSelector wrap selected={value} onSelect={onChange} options={allCategoryOptions} />
          )}
        />

        <View style={styles.customCatRow}>
          <AppInput
            placeholder={t('expenses.customCategory')}
            value={newCatText}
            onChangeText={setNewCatText}
            containerStyle={styles.customInput}
          />
          <AppButton
            title={t('common.add')}
            variant="secondary"
            compact
            onPress={() => {
              if (!newCatText.trim()) return;
              addCustomCategory(newCatText);
              setValue('category', newCatText.trim());
              setNewCatText('');
            }}
          />
        </View>

        <Controller
          control={control}
          name="amount"
          render={({ field: { value, onChange } }) => (
            <AppInput
              label={t('expenses.amount')}
              value={value ? String(value) : ''}
              onChangeText={onChange}
              keyboardType="numeric"
              required
              error={errors.amount ? t('validation.positive') : undefined}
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

        {limitError ? (
          <View style={{ gap: Spacing.sm }}>
            <Text style={{ color: Colors.error, fontSize: 13, fontWeight: '600' }}>
              {limitError}
            </Text>
            <AppButton
              title={t('settings.upgradeToPremium')}
              variant="secondary"
              compact
              onPress={() => {
                setModalOpen(false);
                router.push('/pay' as never);
              }}
            />
          </View>
        ) : null}

        <AppButton title={t('common.save')} onPress={handleSubmit(onSave)} />
      </ModalSheet>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  bannerLabel: { ...Typography.captionMedium, flex: 1 },
  bannerVal: { ...Typography.h2, color: Colors.error },
  label: { ...Typography.captionMedium, color: Colors.text },
  customCatRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  customInput: { flex: 1 },
});
