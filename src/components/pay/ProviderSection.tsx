import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProviderColors, Radius, Shadows, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import type { ManualPaymentMethod, PaymentAccountInfo } from '@/services/manualPaymentService';

export interface ProviderTheme {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  tint: string;
  border: string;
  numberColor: string;
}

export const PROVIDER_THEMES: Record<ManualPaymentMethod, ProviderTheme> = {
  Telebirr: {
    label: 'Telebirr',
    icon: 'phone-portrait-outline',
    ...ProviderColors.Telebirr,
  },
  CBE: {
    label: 'CBE Bank',
    icon: 'business-outline',
    ...ProviderColors.CBE,
  },
  'E-Birr': {
    label: 'E-Birr',
    icon: 'wallet-outline',
    ...ProviderColors['E-Birr'],
  },
  Coopebirr: {
    label: 'Coopebirr',
    icon: 'card-outline',
    ...ProviderColors.Coopebirr,
  },
};

export const PROVIDER_ORDER: ManualPaymentMethod[] = ['Telebirr', 'CBE', 'E-Birr', 'Coopebirr'];

interface ProviderSectionProps {
  selectedMethod: ManualPaymentMethod;
  onSelectMethod: (method: ManualPaymentMethod) => void;
  activeAccount: PaymentAccountInfo;
  amountDisplay: string;
  subscriptionFee: number;
  copiedField: string | null;
  onCopy: (fieldKey: string, value: string) => void;
}

export function ProviderSection({
  selectedMethod,
  onSelectMethod,
  activeAccount,
  amountDisplay,
  subscriptionFee,
  copiedField,
  onCopy,
}: ProviderSectionProps) {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const activeTheme = PROVIDER_THEMES[selectedMethod];

  return (
    <>
      <View style={styles.methodGrid}>
        {PROVIDER_ORDER.map((key) => {
          const theme = PROVIDER_THEMES[key];
          const selected = selectedMethod === key;
          return (
            <Pressable
              key={key}
              testID={`method-card-${key}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onSelectMethod(key)}
              style={[
                styles.methodCard,
                selected
                  ? {
                      borderColor: theme.border,
                      backgroundColor: theme.tint,
                      borderWidth: 2,
                    }
                  : styles.methodCardUnselected,
              ]}>
              <View style={styles.methodCardTop}>
                <View
                  style={[
                    styles.methodIconCircle,
                    { backgroundColor: selected ? theme.accent : Colors.surfaceMuted },
                  ]}>
                  <Ionicons
                    name={theme.icon}
                    size={18}
                    color={selected ? Colors.textOnPrimary : Colors.textSecondary}
                  />
                </View>
                <Text
                  style={[
                    styles.methodLabel,
                    selected && { fontWeight: '700', color: Colors.text },
                  ]}>
                  {theme.label}
                </Text>
              </View>
              <View style={styles.indicatorRow}>
                <View
                  style={[
                    styles.indicatorDot,
                    { backgroundColor: selected ? theme.accent : 'transparent' },
                  ]}
                />
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.accountCard}>
        <View style={[styles.accountAccentBar, { backgroundColor: activeTheme.accent }]} />
        <View style={styles.accountCardBody}>
          <View style={styles.accountHeader}>
            <View style={styles.accountHeaderLeft}>
              <View style={[styles.providerBadgeIcon, { backgroundColor: activeTheme.tint }]}>
                <Ionicons name={activeTheme.icon} size={20} color={activeTheme.accent} />
              </View>
              <Text style={styles.accountProviderName}>{activeAccount.displayName}</Text>
            </View>
            <View style={[styles.typePill, { backgroundColor: activeTheme.tint }]}>
              <Text style={[styles.typePillText, { color: activeTheme.accent }]}>
                {activeAccount.accountType}
              </Text>
            </View>
          </View>

          <CopyInfoBox
            label={t('pay.accountNumberLabel')}
            value={activeAccount.accountNumber}
            valueColor={activeTheme.numberColor}
            copied={copiedField === 'accountNumber'}
            onCopy={() => onCopy('accountNumber', activeAccount.accountNumber)}
            testID="copy-account-number"
          />
          <CopyInfoBox
            label={t('pay.accountNameLabel')}
            value={activeAccount.accountName}
            valueColor={Colors.text}
            copied={copiedField === 'accountName'}
            onCopy={() => onCopy('accountName', activeAccount.accountName)}
            testID="copy-account-name"
          />
          <CopyInfoBox
            label={t('pay.amountToPayLabel')}
            value={amountDisplay}
            valueColor={Colors.warningAccent}
            copied={copiedField === 'amountToPay'}
            onCopy={() => onCopy('amountToPay', String(subscriptionFee))}
            testID="copy-amount"
          />
        </View>
      </View>
    </>
  );
}

function CopyInfoBox({
  label,
  value,
  valueColor,
  copied,
  onCopy,
  testID,
}: {
  label: string;
  value: string;
  valueColor: string;
  copied: boolean;
  onCopy: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  return (
    <View style={styles.infoBox}>
      <View style={styles.infoBoxLeft}>
        <Text style={styles.infoBoxLabel}>{label}</Text>
        <Text style={[styles.infoBoxValue, { color: valueColor }]} selectable>
          {value}
        </Text>
      </View>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        onPress={onCopy}
        style={({ pressed }) => [
          styles.copyBtn,
          copied && styles.copyBtnSuccess,
          pressed && { opacity: 0.75 },
        ]}>
        <Ionicons
          name={copied ? 'checkmark' : 'copy-outline'}
          size={15}
          color={copied ? Colors.success : Colors.textSecondary}
        />
        <Text style={[styles.copyBtnText, copied && { color: Colors.success }]}>
          {copied ? t('pay.copiedShort') : t('pay.copy')}
        </Text>
      </Pressable>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  methodCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 136,
    borderRadius: Radius.md,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'space-between',
    gap: 6,
    ...Shadows.card,
  },
  methodCardUnselected: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
  },
  methodCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  methodIconCircle: {
    width: 34,
    height: 34,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
    flex: 1,
  },
  indicatorRow: {
    alignItems: 'center',
    height: 6,
  },
  indicatorDot: {
    width: 22,
    height: 4,
    borderRadius: Radius.full,
  },
  accountCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    ...Shadows.card,
  },
  accountAccentBar: {
    height: 5,
    width: '100%',
  },
  accountCardBody: {
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  accountHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  accountHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  providerBadgeIcon: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountProviderName: {
    ...Typography.bodyMedium,
    fontWeight: '700',
    flex: 1,
  },
  typePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  typePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  infoBox: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  infoBoxLeft: {
    flex: 1,
    gap: 2,
  },
  infoBoxLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  infoBoxValue: {
    fontSize: 16,
    fontWeight: '800',
    ...Typography.numeric,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  copyBtnSuccess: {
    borderColor: Colors.successBorder,
    backgroundColor: Colors.successSoft,
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
});
