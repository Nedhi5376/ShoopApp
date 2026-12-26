export type ThemeMode = 'system' | 'light' | 'dark';

export const LightColors = {
  primary: '#047857',
  primaryDark: '#065F46',
  primaryLight: '#10B981',
  primarySoft: '#ECFDF5',
  primaryBorder: '#A7F3D0',

  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',

  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textOnPrimary: '#FFFFFF',

  success: '#15803D',
  successSoft: '#DCFCE7',
  successBorder: '#BBF7D0',
  warning: '#B45309',
  warningDark: '#92400E',
  warningAccent: '#D97706',
  warningSoft: '#FEF3C7',
  warningSoftAlt: '#FFFBEB',
  warningBorder: '#FCD34D',
  error: '#DC2626',
  errorDark: '#991B1B',
  errorSoft: '#FEE2E2',
  errorSoftAlt: '#FEF2F2',
  errorBorder: '#FECACA',
  info: '#0369A1',
  infoDark: '#1D4ED8',
  infoSoft: '#E0F2FE',
  infoSurface: '#EFF6FF',
  infoBorder: '#BFDBFE',
  infoMuted: '#DBEAFE',
  onPrimaryMuted: '#D1FAE5',
  shadow: '#0F172A',
} as const;

export type ThemeColors = { [K in keyof typeof LightColors]: string };

export const DarkColors: ThemeColors = {
  primary: '#10B981',
  primaryDark: '#047857',
  primaryLight: '#34D399',
  primarySoft: '#064E3B',
  primaryBorder: '#065F46',

  background: '#0B1220',
  surface: '#111827',
  surfaceMuted: '#1E293B',
  border: '#1F2937',
  borderStrong: '#334155',

  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  textOnPrimary: '#FFFFFF',

  success: '#34D399',
  successSoft: '#064E3B',
  successBorder: '#059669',
  warning: '#FBBF24',
  warningDark: '#FCD34D',
  warningAccent: '#F59E0B',
  warningSoft: '#451A03',
  warningSoftAlt: '#271506',
  warningBorder: '#92400E',
  error: '#F87171',
  errorDark: '#FCA5A5',
  errorSoft: '#450A0A',
  errorSoftAlt: '#2A0B0B',
  errorBorder: '#991B1B',
  info: '#38BDF8',
  infoDark: '#60A5FA',
  infoSoft: '#0C4A6E',
  infoSurface: '#0F172A',
  infoBorder: '#0369A1',
  infoMuted: '#075985',
  onPrimaryMuted: '#A7F3D0',
  shadow: '#000000',
};

export const Colors = LightColors;

export function getThemeColors(isDark: boolean): ThemeColors {
  return isDark ? DarkColors : LightColors;
}

export const ProviderColors = {
  Telebirr: {
    accent: '#16A34A',
    tint: '#DCFCE7',
    border: '#4ADE80',
    numberColor: '#15803D',
  },
  CBE: {
    accent: '#7C1D78',
    tint: '#FAF0FA',
    border: '#C064BD',
    numberColor: '#631460',
  },
  'E-Birr': {
    accent: '#009E49',
    tint: '#ECFDF3',
    border: '#34D37B',
    numberColor: '#007A38',
  },
  Coopebirr: {
    accent: '#008FD5',
    tint: '#E6F6FD',
    border: '#00AEEF',
    numberColor: '#006B9F',
  },
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

export const FontFamily = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
} as const;

export function getTypography(colors: ThemeColors) {
  return {
    h1: {
      fontFamily: FontFamily.bold,
      fontSize: 24,
      lineHeight: 31,
      letterSpacing: -0.3,
      color: colors.text,
    },
    h2: {
      fontFamily: FontFamily.bold,
      fontSize: 20,
      lineHeight: 27,
      letterSpacing: -0.2,
      color: colors.text,
    },
    h3: {
      fontFamily: FontFamily.bold,
      fontSize: 16,
      lineHeight: 22,
      letterSpacing: -0.1,
      color: colors.text,
    },
    body: { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 22, color: colors.text },
    bodyMedium: {
      fontFamily: FontFamily.semiBold,
      fontSize: 15,
      lineHeight: 22,
      color: colors.text,
    },
    caption: {
      fontFamily: FontFamily.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    captionMedium: {
      fontFamily: FontFamily.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    small: {
      fontFamily: FontFamily.semiBold,
      fontSize: 12,
      lineHeight: 16,
      color: colors.textSecondary,
    },
    numeric: { fontVariant: ['tabular-nums'] as Array<'tabular-nums'> },
  } as const;
}

export const Typography = getTypography(LightColors);

export const Shadows = {
  card: {
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.035,
    shadowRadius: 2,
    elevation: 1,
  },
} as const;
