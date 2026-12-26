import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import type { VerificationMethod } from '@/services/manualPaymentService';

export interface ReceiptAsset {
  uri: string;
  mimeType?: string;
  fileName?: string;
  base64?: string;
}

interface PaymentEvidenceFormProps {
  verificationMethod: VerificationMethod;
  onChangeMethod: (method: VerificationMethod) => void;
  fullName: string;
  onChangeFullName: (val: string) => void;
  transactionNumber: string;
  onChangeTransactionNumber: (val: string) => void;
  amountPaid: string;
  onChangeAmountPaid: (val: string) => void;
  subscriptionFee: number;
  screenshotNote: string;
  onChangeScreenshotNote: (val: string) => void;
  receiptAsset: ReceiptAsset | null;
  onPickFromGallery: () => void;
  onTakePhoto: () => void;
  onRemoveReceipt: () => void;
  formError: string | null;
  submitting: boolean;
  onSubmit: () => void;
}

export function PaymentEvidenceForm({
  verificationMethod,
  onChangeMethod,
  fullName,
  onChangeFullName,
  transactionNumber,
  onChangeTransactionNumber,
  amountPaid,
  onChangeAmountPaid,
  subscriptionFee,
  screenshotNote,
  onChangeScreenshotNote,
  receiptAsset,
  onPickFromGallery,
  onTakePhoto,
  onRemoveReceipt,
  formError,
  submitting,
  onSubmit,
}: PaymentEvidenceFormProps) {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const { t } = useTranslation();

  return (
    <>
      <View style={styles.segmentedRow}>
        <Pressable
          testID="tab-method-a"
          accessibilityRole="button"
          accessibilityState={{ selected: verificationMethod === 'transaction_info' }}
          onPress={() => onChangeMethod('transaction_info')}
          style={[
            styles.segmentBtn,
            verificationMethod === 'transaction_info'
              ? styles.segmentBtnMethodAActive
              : styles.segmentBtnInactive,
          ]}>
          <Ionicons
            name="document-text-outline"
            size={17}
            color={
              verificationMethod === 'transaction_info'
                ? Colors.textOnPrimary
                : Colors.textSecondary
            }
          />
          <Text
            style={[
              styles.segmentBtnText,
              verificationMethod === 'transaction_info'
                ? styles.segmentBtnTextActive
                : styles.segmentBtnTextInactive,
            ]}
            numberOfLines={2}>
            {t('pay.methodATab')}
          </Text>
        </Pressable>

        <Pressable
          testID="tab-method-b"
          accessibilityRole="button"
          accessibilityState={{ selected: verificationMethod === 'screenshot' }}
          onPress={() => onChangeMethod('screenshot')}
          style={[
            styles.segmentBtn,
            verificationMethod === 'screenshot'
              ? styles.segmentBtnMethodBActive
              : styles.segmentBtnInactive,
          ]}>
          <Ionicons
            name="image-outline"
            size={17}
            color={
              verificationMethod === 'screenshot'
                ? Colors.textOnPrimary
                : Colors.textSecondary
            }
          />
          <Text
            style={[
              styles.segmentBtnText,
              verificationMethod === 'screenshot'
                ? styles.segmentBtnTextActive
                : styles.segmentBtnTextInactive,
            ]}
            numberOfLines={2}>
            {t('pay.methodBTab')}
          </Text>
        </Pressable>
      </View>

      <AppCard style={styles.formCard}>
        {verificationMethod === 'transaction_info' ? (
          <View style={styles.formInner}>
            <Text style={styles.formInstruction}>{t('pay.methodAInstruction')}</Text>
            <AppInput
              label={t('pay.fullNameLabel')}
              required
              value={fullName}
              onChangeText={onChangeFullName}
              placeholder={t('pay.fullNamePlaceholder')}
              testID="input-full-name"
            />
            <AppInput
              label={t('pay.transactionNumberLabel')}
              required
              value={transactionNumber}
              onChangeText={onChangeTransactionNumber}
              placeholder={t('pay.transactionNumberPlaceholder')}
              testID="input-transaction-number"
            />
            <AppInput
              label={t('pay.amountPaidLabel')}
              required
              value={amountPaid}
              onChangeText={onChangeAmountPaid}
              placeholder={String(subscriptionFee)}
              keyboardType="numeric"
              testID="input-amount-paid"
            />
          </View>
        ) : (
          <View style={styles.formInner}>
            <Text style={styles.formInstruction}>{t('pay.methodBInstruction')}</Text>

            {receiptAsset ? (
              <View style={styles.previewWrap} testID="receipt-preview">
                <Image
                  source={{ uri: receiptAsset.uri }}
                  style={styles.previewImage}
                  resizeMode="cover"
                />
                <View style={styles.previewActions}>
                  <AppButton
                    title={t('pay.changeImage')}
                    variant="outline"
                    compact
                    onPress={onPickFromGallery}
                  />
                  <AppButton
                    title={t('pay.removeImage')}
                    variant="danger"
                    compact
                    onPress={onRemoveReceipt}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.uploadGrid}>
                <Pressable
                  testID="btn-browse-device"
                  accessibilityRole="button"
                  onPress={onPickFromGallery}
                  style={[styles.uploadBox, styles.uploadBoxGallery]}>
                  <View style={styles.uploadIconBlue}>
                    <Ionicons name="images-outline" size={24} color={Colors.info} />
                  </View>
                  <Text style={styles.uploadBoxTitle}>{t('pay.browseDevice')}</Text>
                  <Text style={styles.uploadBoxSub}>{t('pay.browseDeviceSub')}</Text>
                </Pressable>

                <Pressable
                  testID="btn-take-photo"
                  accessibilityRole="button"
                  onPress={onTakePhoto}
                  style={[styles.uploadBox, styles.uploadBoxCamera]}>
                  <View style={styles.uploadIconPrimary}>
                    <Ionicons name="camera-outline" size={24} color={Colors.primaryDark} />
                  </View>
                  <Text style={styles.uploadBoxTitle}>{t('pay.takePhoto')}</Text>
                  <Text style={styles.uploadBoxSub}>{t('pay.takePhotoSub')}</Text>
                </Pressable>
              </View>
            )}

            <AppInput
              label={t('pay.fullNameLabel')}
              required
              value={fullName}
              onChangeText={onChangeFullName}
              placeholder={t('pay.fullNamePlaceholder')}
              testID="input-full-name-screenshot"
            />
            <AppInput
              label={t('pay.screenshotNoteLabel')}
              value={screenshotNote}
              onChangeText={onChangeScreenshotNote}
              placeholder={t('pay.screenshotNotePlaceholder')}
              testID="input-screenshot-note"
            />
          </View>
        )}

        {formError ? <Text style={styles.formError}>{formError}</Text> : null}

        <Pressable
          testID="btn-submit-verification"
          accessibilityRole="button"
          disabled={submitting}
          onPress={onSubmit}
          style={({ pressed }) => [
            styles.submitBtn,
            pressed && !submitting && { opacity: 0.9, transform: [{ scale: 0.985 }] },
            submitting && { opacity: 0.65 },
          ]}>
          {submitting ? (
            <ActivityIndicator size="small" color={Colors.textOnPrimary} />
          ) : (
            <>
              <Ionicons name="shield-checkmark-outline" size={20} color={Colors.textOnPrimary} />
              <Text style={styles.submitBtnText}>{t('pay.submitBtn')}</Text>
            </>
          )}
        </Pressable>
      </AppCard>
    </>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  segmentedRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
  },
  segmentBtnMethodAActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primaryDark,
  },
  segmentBtnMethodBActive: {
    backgroundColor: Colors.primaryDark,
    borderColor: Colors.primaryDark,
  },
  segmentBtnInactive: {
    backgroundColor: Colors.surface,
    borderColor: Colors.borderStrong,
  },
  segmentBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  segmentBtnTextActive: {
    color: Colors.textOnPrimary,
  },
  segmentBtnTextInactive: {
    color: Colors.textSecondary,
  },
  formCard: {
    gap: Spacing.md,
  },
  formInner: {
    gap: Spacing.md,
  },
  formInstruction: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  uploadGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  uploadBox: {
    flex: 1,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 132,
  },
  uploadBoxGallery: {
    backgroundColor: Colors.infoSurface,
    borderColor: Colors.infoBorder,
  },
  uploadBoxCamera: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primaryBorder,
  },
  uploadIconBlue: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.infoMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadIconPrimary: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.onPrimaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadBoxTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  uploadBoxSub: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  previewWrap: {
    gap: Spacing.sm,
    alignItems: 'center',
  },
  previewImage: {
    width: '100%',
    height: 200,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  previewActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  formError: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.error,
  },
  submitBtn: {
    backgroundColor: Colors.primary,
    minHeight: 50,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  submitBtnText: {
    color: Colors.textOnPrimary,
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
});
