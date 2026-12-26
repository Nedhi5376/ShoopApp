import { useColorScheme } from 'react-native';

import {
  DarkColors,
  getTypography,
  LightColors,
  type ThemeColors,
  type ThemeMode,
} from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export type ThemeTypography = ReturnType<typeof getTypography>;

const LightTypography = getTypography(LightColors);
const DarkTypography = getTypography(DarkColors);

export interface AppTheme {
  themeMode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  typography: ThemeTypography;
  setThemeMode: (mode: ThemeMode) => void;
}

/**
 * Resolves the active theme palette ('system' | 'light' | 'dark')
 * so screens and shared UI primitives update immediately when toggled.
 */
export function useAppTheme(): AppTheme {
  const themeMode = usePrototypeStore((s) => s.themeMode);
  const setThemeMode = usePrototypeStore((s) => s.setThemeMode);
  const systemScheme = useColorScheme();
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');

  return {
    themeMode,
    isDark,
    colors: isDark ? DarkColors : LightColors,
    typography: isDark ? DarkTypography : LightTypography,
    setThemeMode,
  };
}
