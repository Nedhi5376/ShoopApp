import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PinPad } from '@/components/forms/PinPad';
import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

type AuthStep = 'login' | 'create' | 'confirm';

export default function PinAuthScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const hasPinConfigured = usePrototypeStore((s) => s.hasPinConfigured);
  const hasCompletedShopSetup = usePrototypeStore((s) => s.hasCompletedShopSetup);
  const unlockWithPin = usePrototypeStore((s) => s.unlockWithPin);
  const setPinAndUnlock = usePrototypeStore((s) => s.setPinAndUnlock);

  const [step, setStep] = useState<AuthStep>(hasPinConfigured ? 'login' : 'create');
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState<string | undefined>();

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState('');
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

    if (step === 'login') {
      const ok = unlockWithPin(pin);
      if (ok) {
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
        setPinAndUnlock(pin);
        setPin('');
        setError(undefined);
        router.replace('/(auth)/shop-setup');
      } else {
        setError(t('auth.pinMismatch'));
        setPin('');
        setStep('create');
      }
    }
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

  const handleRecoveryVerify = () => {
    if (recoveryKey.trim().toUpperCase() !== 'HARAR-2026') {
      setRecoveryError(t('auth.recoveryInvalid'));
      return;
    }
    setRecoveryError(undefined);
    setRecoveryOpen(false);
    setRecoveryKey('');
    setPin('');
    setStep('create');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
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
            <>
              <AppButton
                title={t('auth.useDemoUser')}
                variant="secondary"
                onPress={() => {
                  unlockWithPin('1234');
                  proceedAfterAuth();
                }}
              />
              <Pressable onPress={() => setRecoveryOpen(true)} style={styles.linkBtn}>
                <Text style={styles.linkText}>{t('auth.forgotPin')}</Text>
              </Pressable>
            </>
          ) : null}

          <View style={styles.modeRow}>
            <Pressable
              onPress={() => {
                setPin('');
                setError(undefined);
                setStep(step === 'login' ? 'create' : 'login');
              }}>
              <Text style={styles.modeToggle}>
                {step === 'login' ? t('auth.createPinTitle') : t('auth.loginTitle')}
              </Text>
            </Pressable>
            <Text style={styles.dotSep}>•</Text>
            <Pressable onPress={() => router.push('/(auth)/shop-setup')}>
              <Text style={styles.modeToggle}>{t('shopSetup.title')}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      <ModalSheet
        visible={recoveryOpen}
        title={t('auth.recoveryTitle')}
        onClose={() => setRecoveryOpen(false)}>
        <Text style={styles.recoveryDesc}>{t('auth.recoveryDesc')}</Text>
        <AppInput
          label={t('auth.recoveryCodeLabel')}
          value={recoveryKey}
          onChangeText={setRecoveryKey}
          placeholder={t('auth.recoveryCodePlaceholder')}
          error={recoveryError}
          required
        />
        <AppButton title={t('common.confirm')} onPress={handleRecoveryVerify} />
      </ModalSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
