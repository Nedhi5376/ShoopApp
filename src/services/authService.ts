import * as SecureStore from 'expo-secure-store';

import { APP_CONFIG } from '@/constants/config';
import { generateSalt, hashSecret, verifySecretHash } from '@/utils/crypto';
import { AppError, type Result, err, ok } from '@/utils/errors';

const KEYS = {
  PIN_HASH: 'dsb_pin_hash',
  PIN_SALT: 'dsb_pin_salt',
  RECOVERY_HASH: 'dsb_recovery_hash',
  RECOVERY_SALT: 'dsb_recovery_salt',
  SESSION_STATE: 'dsb_session_state',
} as const;

const DEFAULT_DEMO_RECOVERY_KEY = 'HARAR-2026';

export interface SecureStorageAdapter {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface AuthSessionState {
  unlocked: boolean;
  userId: string;
  shopId: string;
  unlockedAt?: string;
}

const memoryFallbackStore = new Map<string, string>();
let customAdapter: SecureStorageAdapter | null = null;
let secureStoreAvailability: boolean | null = null;

async function canUseNativeSecureStore(): Promise<boolean> {
  if (secureStoreAvailability !== null) {
    return secureStoreAvailability;
  }
  try {
    secureStoreAvailability =
      typeof SecureStore.isAvailableAsync === 'function'
        ? await SecureStore.isAvailableAsync()
        : false;
  } catch {
    secureStoreAvailability = false;
  }
  return secureStoreAvailability;
}

async function getStorage(): Promise<SecureStorageAdapter> {
  if (customAdapter) {
    return customAdapter;
  }
  if (await canUseNativeSecureStore()) {
    return {
      getItemAsync: (k) => SecureStore.getItemAsync(k),
      setItemAsync: (k, v) => SecureStore.setItemAsync(k, v),
      deleteItemAsync: (k) => SecureStore.deleteItemAsync(k),
    };
  }
  return {
    getItemAsync: async (k) => memoryFallbackStore.get(k) ?? null,
    setItemAsync: async (k, v) => {
      memoryFallbackStore.set(k, v);
    },
    deleteItemAsync: async (k) => {
      memoryFallbackStore.delete(k);
    },
  };
}

/**
 * Injects a custom SecureStorageAdapter for Jest tests.
 */
export function setSecureStorageForTests(adapter: SecureStorageAdapter | null): void {
  customAdapter = adapter;
  memoryFallbackStore.clear();
  secureStoreAvailability = null;
}

function validatePinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/**
 * Secure PIN, recovery key, and local session manager backed by expo-secure-store.
 */
export const authService = {
  async hasConfiguredPin(): Promise<boolean> {
    try {
      const storage = await getStorage();
      const hash = await storage.getItemAsync(KEYS.PIN_HASH);
      const salt = await storage.getItemAsync(KEYS.PIN_SALT);
      return Boolean(hash && salt);
    } catch (error) {
      throw new AppError('STORAGE_ERROR', 'Unable to read PIN configuration.', error);
    }
  },

  async ensureDemoSecurityInitialized(defaultPin = '1234'): Promise<void> {
    const storage = await getStorage();
    const hasPin = await this.hasConfiguredPin();
    if (!hasPin) {
      const salt = generateSalt();
      const hash = await hashSecret(defaultPin, salt);
      await storage.setItemAsync(KEYS.PIN_SALT, salt);
      await storage.setItemAsync(KEYS.PIN_HASH, hash);
    }
    const existingRecovery = await storage.getItemAsync(KEYS.RECOVERY_HASH);
    if (!existingRecovery) {
      const recSalt = generateSalt();
      const recHash = await hashSecret(DEFAULT_DEMO_RECOVERY_KEY, recSalt);
      await storage.setItemAsync(KEYS.RECOVERY_SALT, recSalt);
      await storage.setItemAsync(KEYS.RECOVERY_HASH, recHash);
    }
  },

  async setPin(pin: string, userId = 'user-owner-1', shopId = 'shop-001'): Promise<Result<void>> {
    if (!validatePinFormat(pin)) {
      return err('VALIDATION_ERROR', 'PIN must be exactly 4 digits.');
    }
    try {
      const storage = await getStorage();
      const salt = generateSalt();
      const hash = await hashSecret(pin, salt);
      await storage.setItemAsync(KEYS.PIN_SALT, salt);
      await storage.setItemAsync(KEYS.PIN_HASH, hash);
      await this.setSessionUnlocked(userId, shopId);
      return ok(undefined);
    } catch (error) {
      return err('STORAGE_ERROR', 'Failed to store PIN securely.', error);
    }
  },

  async verifyPin(pin: string, userId = 'user-owner-1', shopId = 'shop-001'): Promise<Result<boolean>> {
    if (!validatePinFormat(pin)) {
      return ok(false);
    }
    try {
      const storage = await getStorage();
      const [hash, salt] = await Promise.all([
        storage.getItemAsync(KEYS.PIN_HASH),
        storage.getItemAsync(KEYS.PIN_SALT),
      ]);
      if (!hash || !salt) {
        return err('NOT_FOUND', 'No PIN configured yet.');
      }
      const matched = await verifySecretHash(pin, salt, hash);
      if (matched) {
        await this.setSessionUnlocked(userId, shopId);
      }
      return ok(matched);
    } catch (error) {
      return err('STORAGE_ERROR', 'Failed to verify PIN.', error);
    }
  },

  async verifyRecoveryKey(key: string): Promise<Result<boolean>> {
    const normalized = key.trim().toUpperCase();
    if (!normalized) {
      return ok(false);
    }
    try {
      const storage = await getStorage();
      const [hash, salt] = await Promise.all([
        storage.getItemAsync(KEYS.RECOVERY_HASH),
        storage.getItemAsync(KEYS.RECOVERY_SALT),
      ]);
      if (!hash || !salt) {
        return ok(normalized === DEFAULT_DEMO_RECOVERY_KEY);
      }
      const matched = await verifySecretHash(normalized, salt, hash);
      return ok(matched);
    } catch (error) {
      return err('STORAGE_ERROR', 'Failed to verify recovery key.', error);
    }
  },

  async setSessionUnlocked(userId = 'user-owner-1', shopId = 'shop-001'): Promise<void> {
    const storage = await getStorage();
    const session: AuthSessionState = {
      unlocked: true,
      userId,
      shopId,
      unlockedAt: new Date().toISOString(),
    };
    await storage.setItemAsync(KEYS.SESSION_STATE, JSON.stringify(session));
  },

  async lockSession(): Promise<void> {
    const storage = await getStorage();
    const current = await this.getSessionState();
    const locked: AuthSessionState = {
      unlocked: false,
      userId: current?.userId ?? 'user-owner-1',
      shopId: current?.shopId ?? 'shop-001',
    };
    await storage.setItemAsync(KEYS.SESSION_STATE, JSON.stringify(locked));
  },

  async getSessionState(): Promise<AuthSessionState | null> {
    const storage = await getStorage();
    const raw = await storage.getItemAsync(KEYS.SESSION_STATE);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthSessionState;
    } catch {
      return null;
    }
  },

  async requestPinResetOtp(email: string): Promise<Result<{ expiresInMinutes: number }>> {
    try {
      const response = await fetch(`${APP_CONFIG.api.baseUrl}/auth/pin-otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        expiresInMinutes?: number;
        message?: string;
      };
      if (!response.ok) {
        return err('VALIDATION_ERROR', data.message ?? 'Failed to send OTP.');
      }
      return ok({ expiresInMinutes: data.expiresInMinutes ?? 10 });
    } catch (error) {
      return err('UNKNOWN_ERROR', 'Unable to reach server.', error);
    }
  },

  async verifyPinResetOtp(email: string, otp: string): Promise<Result<boolean>> {
    try {
      const response = await fetch(`${APP_CONFIG.api.baseUrl}/auth/pin-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        verified?: boolean;
        message?: string;
      };
      if (!response.ok) {
        return err('UNAUTHORIZED', data.message ?? 'Invalid or expired OTP.');
      }
      return ok(Boolean(data.verified));
    } catch (error) {
      return err('UNKNOWN_ERROR', 'Unable to reach server.', error);
    }
  },
};
