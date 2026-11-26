export const Colors = {
  primary: '#059669',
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

  success: '#16A34A',
  successSoft: '#DCFCE7',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  error: '#DC2626',
  errorSoft: '#FEE2E2',
  info: '#0284C7',
  infoSoft: '#E0F2FE',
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

export const Typography = {
  h1: { fontSize: 24, fontWeight: '700' as const, lineHeight: 32, color: Colors.text },
  h2: { fontSize: 20, fontWeight: '700' as const, lineHeight: 28, color: Colors.text },
  h3: { fontSize: 17, fontWeight: '600' as const, lineHeight: 24, color: Colors.text },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22, color: Colors.text },
  bodyMedium: { fontSize: 15, fontWeight: '600' as const, lineHeight: 22, color: Colors.text },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 19, color: Colors.textSecondary },
  captionMedium: { fontSize: 13, fontWeight: '600' as const, lineHeight: 19, color: Colors.textSecondary },
  small: { fontSize: 11, fontWeight: '600' as const, lineHeight: 16, color: Colors.textMuted },
} as const;

export const Shadows = {
  card: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
} as const;
