import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { Badge } from '@/components/ui/Badge';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import type { PaymentSubmission } from '@/services/manualPaymentService';
import { formatDateTime } from '@/utils/format';

interface PaymentStatusCardsProps {
  isPending: boolean;
  isRejected: boolean;
  isApproved: boolean;
  latestSubmission: PaymentSubmission | null;
  currency: string;
  loadingStatus: boolean;
  onRefreshStatus: () => void;
}

export function PaymentStatusCards({
  isPending,
  isRejected,
  isApproved,
  latestSubmission,
  currency,
  loadingStatus,
  onRefreshStatus,
}: PaymentStatusCardsProps) {
  const { t } = useTranslation();
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);

  return (
    <>
      {isPending && latestSubmission ? (
        <AppCard style={styles.pendingCard} testID="pending-verification-card">
          <View style={styles.statusHeaderRow}>
            <View style={styles.pendingIconCircle}>
              <Ionicons name="time-outline" size={24} color={Colors.warningAccent} />
            </View>
            <View style={styles.statusHeaderText}>
              <Text style={styles.pendingTitle}>{t('pay.pendingTitle')}</Text>
              <Text style={styles.pendingSubtitle}>{t('pay.pendingSubtitle')}</Text>
            </View>
            <Badge label={t('pay.pendingBadge')} tone="warning" />
          </View>

          <View style={styles.summaryRows}>
            <SummaryItem label={t('pay.submittedByLabel')} value={latestSubmission.fullName} />
            <SummaryItem label={t('pay.paymentMethodLabel')} value={latestSubmission.paymentMethod} />
            <SummaryItem
              label={t('pay.amountLabel')}
              value={`${latestSubmission.amountPaid} ${currency}`}
            />
            {latestSubmission.transactionNumber ? (
              <SummaryItem
                label={t('pay.transactionIdLabel')}
                value={latestSubmission.transactionNumber}
              />
            ) : null}
            <SummaryItem
              label={t('pay.submittedAtLabel')}
              value={formatDateTime(latestSubmission.createdAt)}
            />
          </View>

          <Text style={styles.duplicateGuardText}>{t('pay.duplicateGuard')}</Text>

          <AppButton
            title={loadingStatus ? t('pay.checkingStatus') : t('pay.refreshStatus')}
            variant="outline"
            loading={loadingStatus}
            onPress={onRefreshStatus}
          />
        </AppCard>
      ) : null}

      {isRejected && latestSubmission ? (
        <AppCard style={styles.rejectedCard} testID="rejected-banner">
          <View style={styles.statusHeaderRow}>
            <Ionicons name="alert-circle" size={22} color={Colors.error} />
            <View style={styles.statusHeaderText}>
              <Text style={styles.rejectedTitle}>{t('pay.rejectedTitle')}</Text>
              <Text style={styles.rejectedSubtitle}>
                {latestSubmission.adminNote || t('pay.rejectedFallback')}
              </Text>
            </View>
          </View>
        </AppCard>
      ) : null}

      {isApproved ? (
        <AppCard style={styles.approvedCard} testID="approved-card">
          <View style={styles.statusHeaderRow}>
            <View style={styles.approvedIconCircle}>
              <Ionicons name="checkmark-circle" size={24} color={Colors.success} />
            </View>
            <View style={styles.statusHeaderText}>
              <Text style={styles.approvedTitle}>{t('pay.approvedTitle')}</Text>
              <Text style={styles.approvedSubtitle}>{t('pay.approvedSubtitle')}</Text>
            </View>
            <Badge label={t('pay.approvedBadge')} tone="success" />
          </View>
        </AppCard>
      ) : null}
    </>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  pendingCard: {
    gap: Spacing.md,
    borderColor: Colors.warningBorder,
    backgroundColor: Colors.warningSoftAlt,
  },
  statusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  pendingIconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusHeaderText: {
    flex: 1,
    gap: 2,
  },
  pendingTitle: {
    ...Typography.h3,
    color: Colors.warningDark,
  },
  pendingSubtitle: {
    ...Typography.caption,
    color: Colors.warning,
  },
  summaryRows: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.warningBorder,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  summaryLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
    flexShrink: 0,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
    flexShrink: 1,
    textAlign: 'right',
    ...Typography.numeric,
  },
  duplicateGuardText: {
    fontSize: 12.5,
    color: Colors.warningDark,
    fontWeight: '600',
  },
  rejectedCard: {
    borderColor: Colors.errorBorder,
    backgroundColor: Colors.errorSoftAlt,
  },
  rejectedTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.error,
  },
  rejectedSubtitle: {
    fontSize: 13,
    color: Colors.errorDark,
  },
  approvedCard: {
    borderColor: Colors.primaryBorder,
    backgroundColor: Colors.primarySoft,
  },
  approvedIconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approvedTitle: {
    ...Typography.h3,
    color: Colors.primaryDark,
  },
  approvedSubtitle: {
    ...Typography.caption,
    color: Colors.primaryDark,
  },
});
