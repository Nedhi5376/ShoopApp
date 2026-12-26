import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

interface DrawerContextValue {
  isOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
}

const NOOP = () => {};
const DrawerContext = createContext<DrawerContextValue>({
  isOpen: false,
  openDrawer: NOOP,
  closeDrawer: NOOP,
});

export function useDrawer() {
  return useContext(DrawerContext);
}

interface DrawerItem {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  danger?: boolean;
}

interface DrawerGroup {
  title: string;
  items: DrawerItem[];
}

export function DrawerProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);

  const openDrawer = useCallback(() => setIsOpen(true), []);
  const closeDrawer = useCallback(() => setIsOpen(false), []);

  return (
    <DrawerContext.Provider value={{ isOpen, openDrawer, closeDrawer }}>
      {children}
      <AppDrawer visible={isOpen} onClose={closeDrawer} />
    </DrawerContext.Provider>
  );
}

const DRAWER_MAX_WIDTH = 310;

function AppDrawer({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors, typography: Typography } = useAppTheme();
  const Colors = colors;
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const insets = useSafeAreaInsets();
  const shop = usePrototypeStore((s) => s.shop);
  const lockApp = usePrototypeStore((s) => s.lockApp);

  const { width: screenWidth } = useWindowDimensions();
  const drawerWidth = Math.min(DRAWER_MAX_WIDTH, Math.round(screenWidth * 0.82));

  const [mounted, setMounted] = useState(visible);
  const translateX = useRef(new Animated.Value(-drawerWidth)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      translateX.setValue(-drawerWidth);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(translateX, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(translateX, {
          toValue: -drawerWidth,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, drawerWidth, mounted, translateX, backdropOpacity]);

  const navigate = (route: string | { pathname: string; params?: Record<string, string> }) => {
    onClose();
    router.push(route as never);
  };

  const groups: DrawerGroup[] = [
    {
      title: t('drawer.businessManagement'),
      items: [
        {
          label: t('customers.title'),
          icon: 'people-outline',
          onPress: () => navigate('/customers'),
        },
        {
          label: t('suppliers.title'),
          icon: 'business-outline',
          onPress: () => navigate('/suppliers'),
        },
        {
          label: t('purchases.title'),
          icon: 'bag-handle-outline',
          onPress: () => navigate('/purchases'),
        },
        {
          label: t('expenses.title'),
          icon: 'wallet-outline',
          onPress: () => navigate('/expenses'),
        },
        {
          label: t('inventory.title'),
          icon: 'layers-outline',
          onPress: () => navigate('/inventory'),
        },
      ],
    },
    {
      title: t('drawer.businessInsights'),
      items: [
        {
          label: t('reports.title'),
          icon: 'bar-chart-outline',
          onPress: () => navigate('/reports'),
        },
        {
          label: t('drawer.transactionHistory'),
          icon: 'receipt-outline',
          onPress: () => navigate({ pathname: '/(tabs)/sales', params: { tab: 'history' } }),
        },
      ],
    },
    {
      title: t('drawer.account'),
      items: [
        {
          label: t('settings.shopProfile'),
          icon: 'storefront-outline',
          onPress: () => navigate({ pathname: '/(auth)/shop-setup', params: { fromSettings: '1' } }),
        },
        {
          label: t('backup.title'),
          icon: 'cloud-upload-outline',
          onPress: () => navigate('/backup'),
        },
        {
          label: t('sync.title'),
          icon: 'sync-outline',
          onPress: () => navigate('/sync'),
        },
        {
          label: t('more.upgradeTitle'),
          icon: 'sparkles-outline',
          onPress: () => navigate('/upgrade'),
        },
        {
          label: t('settings.lockApp'),
          icon: 'lock-closed-outline',
          danger: true,
          onPress: () => {
            onClose();
            lockApp();
            router.replace('/(auth)/login');
          },
        },
      ],
    },
  ];

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('drawer.closeMenu')}
            style={StyleSheet.absoluteFill}
            onPress={onClose}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.drawer,
            {
              width: drawerWidth,
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, Spacing.md),
              transform: [{ translateX }],
            },
          ]}>
          {/* Drawer Header: Emerald brand header matching Home */}
          <View style={[styles.header, { paddingTop: Math.max(insets.top, Spacing.md) + Spacing.xs }]}>
            <View style={styles.headerTop}>
              <View style={styles.brandMark}>
                <Ionicons name="storefront" size={19} color={Colors.primaryDark} />
              </View>
              <View style={styles.brandText}>
                <Text style={styles.appName} numberOfLines={1}>
                  {t('app.name')}
                </Text>
                <Text style={styles.currencyMeta}>{shop.currency}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('drawer.closeMenu')}
                hitSlop={8}
                onPress={onClose}
                style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}>
                <Ionicons name="close" size={20} color={Colors.textOnPrimary} />
              </Pressable>
            </View>

            <View style={styles.userBox}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {(shop.ownerName || shop.name || 'S').trim().charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.userMeta}>
                <Text style={styles.shopName} numberOfLines={1}>
                  {shop.name}
                </Text>
                <Text style={styles.ownerName} numberOfLines={1}>
                  {shop.ownerName}
                </Text>
              </View>
            </View>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}>
            {groups.map((group, gIdx) => (
              <View key={group.title} style={[styles.group, gIdx > 0 && styles.groupBorder]}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                {group.items.map((item) => (
                  <Pressable
                    key={item.label}
                    accessibilityRole="button"
                    onPress={item.onPress}
                    style={({ pressed }) => [styles.itemRow, pressed && styles.itemPressed]}>
                    <Ionicons
                      name={item.icon}
                      size={20}
                      color={item.danger ? Colors.error : Colors.textSecondary}
                    />
                    <Text
                      style={[styles.itemLabel, item.danger && styles.itemLabelDanger]}
                      numberOfLines={1}>
                      {item.label}
                    </Text>
                    <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} />
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  drawer: {
    backgroundColor: Colors.surface,
    height: '100%',
    borderRightWidth: 1,
    borderRightColor: Colors.border,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 8,
  },
  header: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md + 2,
    gap: Spacing.md,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm + 2,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    flex: 1,
  },
  appName: {
    ...Typography.h3,
    fontSize: 15,
    color: Colors.textOnPrimary,
  },
  currencyMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.onPrimaryMuted,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primaryDark,
  },
  pressed: {
    opacity: 0.78,
  },
  userBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.md,
    padding: Spacing.sm + 2,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.primaryDark,
  },
  userMeta: {
    flex: 1,
    gap: 1,
  },
  shopName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textOnPrimary,
  },
  ownerName: {
    fontSize: 12,
    color: Colors.onPrimaryMuted,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingVertical: Spacing.sm,
    paddingBottom: Spacing.xl,
  },
  group: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    gap: 2,
  },
  groupBorder: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 46,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
  },
  itemPressed: {
    backgroundColor: Colors.surfaceMuted,
  },
  itemLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  itemLabelDanger: {
    color: Colors.error,
  },
});
