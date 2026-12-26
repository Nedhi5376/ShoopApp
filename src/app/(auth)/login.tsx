import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PinPad } from '@/components/forms/PinPad';
import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { Badge } from '@/components/ui/Badge';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme, type ThemeTypography } from '@/hooks/useAppTheme';
import { authService } from '@/services/authService';
import { usePrototypeStore } from '@/store/usePrototypeStore';

type AuthStep = 'login' | 'create' | 'confirm';

export default function PinAuthScreen() {
  const { colors: Colors, typography: Typography } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors, Typography), [Colors, Typography]);
  const router = useRouter();
  const { t } = useTranslation();
  const hasPinConfigured = usePrototypeStore((s) => s.hasPinConfigured);
  const hasCompletedShopSetup = usePrototypeStore((s) => s.hasCompletedShopSetup);
  const shopId = usePrototypeStore((s) => s.shop.id);
  const unlockWithPin = usePrototypeStore((s) => s.unlockWithPin);
  const setPinAndUnlock = usePrototypeStore((s) => s.setPinAndUnlock);

  const [step, setStep] = useState<AuthStep>(hasPinConfigured ? 'login' : 'create');
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState<string | undefined>();

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryStage, setRecoveryStage] = useState<'email' | 'otp'>('email');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryOtp, setRecoveryOtp] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | undefined>();

  const proceedAfterAuth = () => {
    if (!hasCompletedShopSetup) {
      router.replace('/(auth)/shop-setup');
    } else {
      router.replace('/(tabs)');
    }
  };

  useEffect(() => {
    if (pin.length < 4) return;
    let active = true;

    const processPin = async () => {
      if (step === 'login') {
        const res = await authService.verifyPin(pin, 'user-owner-1', shopId);
        const matched = res.ok ? res.data : unlockWithPin(pin);
        if (!active) return;

        if (matched) {
          usePrototypeStore.setState({ isAuthenticated: true });
          setPin('');
          setError(undefined);
          proceedAfterAuth();
        } else {
          setError(t('auth.invalidPin'));
          setPin('');
        }
        return;
      }

      if (step === 'create') {
        setFirstPin(pin);
        setPin('');
        setError(undefined);
        setStep('confirm');
        return;
      }

      if (step === 'confirm') {
        if (pin === firstPin) {
          await authService.setPin(pin, 'user-owner-1', shopId);
          setPinAndUnlock(pin);
          if (!active) return;
          setPin('');
          setError(undefined);
          proceedAfterAuth();
        } else {
          setError(t('auth.pinMismatch'));
          setPin('');
          setStep('create');
        }
      }
    };

    void processPin();
    return () => {
      active = false;
    };
  }, [pin]);

  const title =
    step === 'login'
      ? t('auth.loginTitle')
      : step === 'create'
        ? t('auth.createPinTitle')
        : t('auth.confirmPinTitle');

  const subtitle =
    step === 'login'
      ? t('auth.loginSubtitle')
      : step === 'create'
        ? t('auth.createPinSubtitle')
        : t('auth.confirmPinSubtitle');

  const handleSendOtp = async () => {
    const trimmed = recoveryEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setRecoveryError(t('auth.otpInvalidEmail'));
      return;
    }
    setRecoveryBusy(true);
    setRecoveryError(undefined);
    const res = await authService.requestPinResetOtp(trimmed);
    setRecoveryBusy(false);
    if (!res.ok) {
      setRecoveryError(
        res.error.code === 'UNKNOWN_ERROR' ? t('auth.otpNetworkError') : res.error.message
      );
      return;
    }
    setRecoveryOtp('');
    setRecoveryStage('otp');
  };

  const handleVerifyOtp = async () => {
    if (!/^\d{6}$/.test(recoveryOtp.trim())) {
      setRecoveryError(t('auth.otpInvalidCode'));
      return;
    }
    setRecoveryBusy(true);
    setRecoveryError(undefined);
    const res = await authService.verifyPinResetOtp(recoveryEmail, recoveryOtp);
    setRecoveryBusy(false);
    if (!res.ok) {
      setRecoveryError(
        res.error.code === 'UNKNOWN_ERROR' ? t('auth.otpNetworkError') : t('auth.otpInvalidCode')
      );
      return;
    }
    if (!res.data) {
      setRecoveryError(t('auth.otpInvalidCode'));
      return;
    }
    setRecoveryError(undefined);
    setRecoveryOpen(false);
    setRecoveryStage('email');
    setRecoveryOtp('');
    setPin('');
    setStep('create');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          {step !== 'login' ? (
            <Badge label={t('auth.setupStep1')} tone="primary" />
          ) : null}
          <View style={styles.lockBadge}>
            <Ionicons name="lock-closed" size={28} color={Colors.primaryDark} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>

        <PinPad
          value={pin}
          onChange={(val) => {
            setError(undefined);
            setPin(val);
          }}
          error={error}
        />

        <View style={styles.actions}>
          {step === 'login' ? (
            <Pressable onPress={() => setRecoveryOpen(true)} style={styles.linkBtn}>
              <Text style={styles.linkText}>{t('auth.forgotPin')}</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <ModalSheet
        visible={recoveryOpen}
        title={t('auth.recoveryTitle')}
        onClose={() => {
          setRecoveryOpen(false);
          setRecoveryStage('email');
          setRecoveryError(undefined);
        }}>
        {recoveryStage === 'email' ? (
          <>
            <Text style={styles.recoveryDesc}>{t('auth.otpEmailDesc')}</Text>
            <AppInput
              label={t('auth.otpEmailLabel')}
              value={recoveryEmail}
              onChangeText={setRecoveryEmail}
              placeholder={t('auth.otpEmailPlaceholder')}
              keyboardType="email-address"
              error={recoveryError}
              required
            />
            <AppButton
              title={recoveryBusy ? t('auth.sendingOtp') : t('auth.sendOtp')}
              onPress={() => void handleSendOtp()}
              disabled={recoveryBusy}
            />
          </>
        ) : (
          <>
            <Text style={styles.recoveryDesc}>
              {t('auth.otpSentDesc', { email: recoveryEmail.trim() })}
            </Text>
            <AppInput
              label={t('auth.otpCodeLabel')}
              value={recoveryOtp}
              onChangeText={(text) => setRecoveryOtp(text.slice(0, 6))}
              placeholder={t('auth.otpCodePlaceholder')}
              keyboardType="numeric"
              error={recoveryError}
              required
            />
            <AppButton
              title={recoveryBusy ? t('auth.verifyingOtp') : t('auth.verifyOtp')}
              onPress={() => void handleVerifyOtp()}
              disabled={recoveryBusy}
            />
            <Pressable
              onPress={() => {
                setRecoveryStage('email');
                setRecoveryError(undefined);
              }}
              style={styles.linkBtn}>
              <Text style={styles.linkText}>{t('auth.changeEmail')}</Text>
            </Pressable>
          </>
        )}
      </ModalSheet>
    </SafeAreaView>
  );
}

const createStyles = (Colors: ThemeColors, Typography: ThemeTypography) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.xl,
    gap: Spacing.xl,
    alignItems: 'center',
  },
  header: {
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  lockBadge: {
    width: 64,
    height: 64,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.h1,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    maxWidth: 300,
  },
  actions: {
    width: '100%',
    maxWidth: 320,
    gap: Spacing.md,
    alignItems: 'center',
  },
  linkBtn: {
    padding: Spacing.xs,
  },
  linkText: {
    color: Colors.primaryDark,
    fontWeight: '700',
    fontSize: 14,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  modeToggle: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  dotSep: {
    color: Colors.textMuted,
  },
  recoveryDesc: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
});
