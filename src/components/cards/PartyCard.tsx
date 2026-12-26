import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppCard } from '@/components/ui/AppCard';
import { Badge } from '@/components/ui/Badge';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { formatCurrency } from '@/utils/format';

interface PartyCardProps {
  name: string;
  phone?: string;
  address?: string;
  balance: number;
  balanceLabel: string;
  settledLabel: string;
  currency: string;
  balanceTone?: 'warning' | 'error';
  onPress: () => void;
}

export function PartyCard({
  name,
  phone,
  address,
  balance,
  balanceLabel,
  settledLabel,
  currency,
  balanceTone = 'warning',
  onPress,
}: PartyCardProps) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const hasBalance = balance > 0;

  return (
    <AppCard onPress={onPress} style={styles.card}>
      <View style={styles.row}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{name.trim().charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {phone ? (
            <View style={styles.metaRow}>
              <Ionicons name="call-outline" size={13} color={Colors.textMuted} />
              <Text style={styles.metaText}>{phone}</Text>
            </View>
          ) : null}
          {address ? (
            <Text style={styles.metaText} numberOfLines={1}>
              {address}
            </Text>
          ) : null}
        </View>
        <View style={styles.rightCol}>
          <Badge
            label={hasBalance ? balanceLabel : settledLabel}
            tone={hasBalance ? balanceTone : 'success'}
          />
          {hasBalance ? (
            <Text
              style={[
                styles.balanceText,
                { color: balanceTone === 'error' ? Colors.error : Colors.warning },
              ]}>
              {formatCurrency(balance, currency)}
            </Text>
          ) : null}
        </View>
      </View>
    </AppCard>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  card: {
    padding: Spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.primaryDark,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...Typography.bodyMedium,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    ...Typography.caption,
    fontSize: 12,
    color: Colors.textMuted,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 4,
    maxWidth: '48%',
    flexShrink: 1,
  },
  balanceText: {
    ...Typography.numeric,
    fontSize: 14,
    fontWeight: '700',
  },
});
