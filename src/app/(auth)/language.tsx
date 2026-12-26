import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function LanguageSelectionScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { fromSettings } = useLocalSearchParams<{ fromSettings?: string }>();
  const { t } = useTranslation();
  const language = usePrototypeStore((s) => s.language);
  const setLanguage = usePrototypeStore((s) => s.setLanguage);
  const hasCompletedOnboarding = usePrototypeStore((s) => s.hasCompletedOnboarding);

  const handleContinue = () => {
    if (fromSettings === '1') {
      router.back();
      return;
    }
    if (!hasCompletedOnboarding) {
      router.push('/(auth)/onboarding');
      return;
    }
    router.push('/(auth)/login');
  };

  const showBackButton =
    fromSettings === '1' || (typeof router.canGoBack === 'function' && router.canGoBack());

  return (
    <SafeAreaView style={styles.safe}>
      {showBackButton ? (
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back', { defaultValue: 'Back' })}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backBtn, pressed && styles.backBtnPressed]}>
            <Ionicons name="arrow-back" size={22} color={Colors.text} />
          </Pressable>
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.iconCircle}>
            <Ionicons name="language" size={30} color={Colors.primaryDark} />
          </View>
          <Text style={styles.title}>{t('language.title')}</Text>
          <Text style={styles.subtitle}>{t('language.subtitle')}</Text>
        </View>

        <View style={styles.cards}>
          {APP_CONFIG.languages.map((lang) => {
            const selected = lang.code === language;
            return (
              <AppCard
                key={lang.code}
                onPress={() => setLanguage(lang.code)}
                style={selected ? styles.selectedCard : undefined}>
                <View style={styles.langRow}>
                  <View style={styles.langInfo}>
                    <Text style={styles.langLabel}>{lang.label}</Text>
                    <Text style={styles.langNative}>
                      {lang.nativeLabel} • {lang.region}
                    </Text>
                  </View>
                  <Ionicons
                    name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                    size={26}
                    color={selected ? Colors.primary : Colors.borderStrong}
                  />
                </View>
              </AppCard>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <AppButton title={t('language.continue')} onPress={handleContinue} />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  topBar: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceMuted,
  },
  backBtnPressed: {
    opacity: 0.75,
  },
  content: {
    padding: Spacing.xl,
    gap: Spacing.xl,
  },
  header: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.md,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.h1,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  cards: {
    gap: Spacing.md,
  },
  selectedCard: {
    borderColor: Colors.primary,
    borderWidth: 2,
    backgroundColor: Colors.primarySoft,
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  langInfo: {
    flex: 1,
    gap: 2,
  },
  langLabel: {
    ...Typography.h3,
  },
  langNative: {
    ...Typography.caption,
  },
  footer: {
    padding: Spacing.xl,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
