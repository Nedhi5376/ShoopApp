import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function OnboardingScreen() {
  const router = useRouter();
  const { t } = useTranslation();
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
    router.push('/(auth)/language');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.badge}>
            <Image
              source={require('../../../assets/images/icon.png')}
              style={styles.logoImage}
              resizeMode="cover"
            />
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

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.xl,
    gap: Spacing.xl,
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.md,
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  logoImage: {
    width: 72,
    height: 72,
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
