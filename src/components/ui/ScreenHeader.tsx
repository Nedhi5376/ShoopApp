import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDrawer } from '@/components/navigation/AppDrawer';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  showMenu?: boolean;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
}

export function ScreenHeader({
  title,
  subtitle,
  showBack = false,
  showMenu = false,
  onBack,
  rightSlot,
}: ScreenHeaderProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const { openDrawer } = useDrawer();
  const { colors, isDark } = useAppTheme();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (typeof router.canGoBack === 'function' && !router.canGoBack()) {
      router.replace('/(tabs)');
      return;
    }
    router.back();
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[
        styles.safeTop,
        { backgroundColor: colors.surface, borderBottomColor: colors.border },
      ]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.container}>
        <View style={styles.leftRow}>
          {showBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.back', { defaultValue: 'Back' })}
              hitSlop={6}
              onPress={handleBack}
              style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
          ) : showMenu ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('drawer.openMenu', { defaultValue: 'Open menu' })}
              hitSlop={6}
              onPress={openDrawer}
              testID="header-menu-btn"
              style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
              <Ionicons name="menu" size={22} color={colors.text} />
            </Pressable>
          ) : null}
          <View style={styles.titleWrap}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeTop: {
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  container: {
    minHeight: 56,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceMuted,
  },
  pressed: {
    opacity: 0.75,
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    ...Typography.h2,
    fontSize: 19,
  },
  subtitle: {
    ...Typography.caption,
  },
  rightSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexShrink: 1,
  },
});
