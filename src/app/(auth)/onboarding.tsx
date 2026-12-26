import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { APP_CONFIG } from '@/constants/config';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function OnboardingScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { t } = useTranslation();
  const language = usePrototypeStore((s) => s.language);
  const setLanguage = usePrototypeStore((s) => s.setLanguage);
  const completeOnboarding = usePrototypeStore((s) => s.completeOnboarding);

  const benefits: Array<{
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    desc: string;
  }> = [
    {
      icon: 'cube-outline',
      title: t('onboarding.benefit1Title'),
      desc: t('onboarding.benefit1Desc'),
    },
    {
      icon: 'receipt-outline',
      title: t('onboarding.benefit2Title'),
      desc: t('onboarding.benefit2Desc'),
    },
    {
      icon: 'people-outline',
      title: t('onboarding.benefit3Title'),
      desc: t('onboarding.benefit3Desc'),
    },
    {
      icon: 'cloud-offline-outline',
      title: t('onboarding.benefit4Title'),
      desc: t('onboarding.benefit4Desc'),
    },
  ];

  const handleStart = () => {
    completeOnboarding();
    router.push('/(auth)/login');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.langRow}>
          {APP_CONFIG.languages.map((lang) => {
            const active = lang.code === language;
            return (
              <Pressable
                key={lang.code}
                onPress={() => setLanguage(lang.code)}
                accessibilityRole="button"
                style={[styles.langPill, active && styles.langPillActive]}>
                <Text style={[styles.langPillText, active && styles.langPillTextActive]}>
                  {lang.nativeLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.heroCard}>
          <View style={styles.badge}>
            <Image
              source={require('../../../assets/images/icon.png')}
              style={styles.logoImage}
              resizeMode="cover"
            />
          </View>
          <View style={styles.trustPill}>
            <Ionicons name="shield-checkmark" size={14} color={Colors.primaryDark} />
            <Text style={styles.trustPillText}>
              {t('onboarding.offlineBadge', { appName: APP_CONFIG.appName })}
            </Text>
          </View>
          <Text style={styles.title}>{t('onboarding.title')}</Text>
          <Text style={styles.subtitle}>{t('onboarding.subtitle')}</Text>
        </View>

        <View style={styles.list}>
          {benefits.map((item) => (
            <AppCard key={item.title} style={styles.benefitCard}>
              <View style={styles.iconWrap}>
                <Ionicons name={item.icon} size={22} color={Colors.primaryDark} />
              </View>
              <View style={styles.benefitText}>
                <Text style={styles.benefitTitle}>{item.title}</Text>
                <Text style={styles.benefitDesc}>{item.desc}</Text>
              </View>
            </AppCard>
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <AppButton title={t('common.getStarted')} onPress={handleStart} testID="onboarding-start" />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.xl,
    gap: Spacing.lg,
  },
  langRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.xs,
    flexWrap: 'wrap',
  },
  langPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  langPillActive: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primaryDark,
  },
  langPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  langPillTextActive: {
    color: Colors.primaryDark,
  },
  heroCard: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.xl,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  badge: {
    width: 76,
    height: 76,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  logoImage: {
    width: 76,
    height: 76,
  },
  trustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
  },
  trustPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primaryDark,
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
  list: {
    gap: Spacing.md,
  },
  benefitCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitText: {
    flex: 1,
    gap: 2,
  },
  benefitTitle: {
    ...Typography.h3,
    fontSize: 16,
  },
  benefitDesc: {
    ...Typography.caption,
  },
  footer: {
    padding: Spacing.xl,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
