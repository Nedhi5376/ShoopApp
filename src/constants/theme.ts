export const Colors = {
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

export const Typography = {
  h1: {
    fontFamily: FontFamily.bold,
    fontSize: 24,
    lineHeight: 31,
    letterSpacing: -0.3,
    color: Colors.text,
  },
  h2: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    lineHeight: 27,
    letterSpacing: -0.2,
    color: Colors.text,
  },
  h3: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.1,
    color: Colors.text,
  },
  body: { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 22, color: Colors.text },
  bodyMedium: { fontFamily: FontFamily.semiBold, fontSize: 15, lineHeight: 22, color: Colors.text },
  caption: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textSecondary,
  },
  captionMedium: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textSecondary,
  },
  small: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: Colors.textSecondary,
  },
  numeric: { fontVariant: ['tabular-nums'] as Array<'tabular-nums'> },
} as const;

export const Shadows = {
  card: {
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.035,
    shadowRadius: 2,
    elevation: 1,
  },
} as const;
