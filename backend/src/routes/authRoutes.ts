import { Router } from 'express';
import { z } from 'zod';

import { backendConfig } from '../config';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import type { BackendStore, UserRecord } from '../repositories/types';
import { issuePinResetOtp, verifyPinResetOtp } from '../services/otpService';
import {
  hashCode,
  hashPassword,
  signAccessToken,
  signRefreshToken,
  signTwoFactorPendingToken,
  signTwoFactorSetupToken,
  verifyPassword,
  verifyRefreshToken,
  verifyTwoFactorPendingToken,
  verifyTwoFactorSetupToken,
} from '../utils/auth';
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from '../utils/totp';

const registerSchema = z
  .object({
    email: z.string().email().optional(),
    phone: z.string().trim().min(7).optional(),
    fullName: z.string().trim().optional(),
    password: z.string().min(6),
  })
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Provide either phone or email.',
  });

const loginSchema = z
  .object({
    email: z.string().email().optional(),
    phone: z.string().trim().min(7).optional(),
    password: z.string().min(1),
  })
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Provide either phone or email.',
  });

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const pinOtpRequestSchema = z.object({
  email: z.string().trim().email(),
});

const pinOtpVerifySchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().regex(/^\d{6}$/),
});

const twoFactorVerifyLoginSchema = z.object({
  twoFactorToken: z.string().min(10),
  code: z.string().trim().min(6).max(16),
});

const twoFactorEnableSchema = z.object({
  setupToken: z.string().min(10),
  code: z.string().trim().regex(/^\d{6}$/),
});

const twoFactorDisableSchema = z.object({
  password: z.string().min(1),
  code: z.string().trim().min(6).max(16),
});

const twoFactorCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/),
});

function serializeUser(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName ?? '',
    role: user.role,
    isActive: user.isActive ?? true,
    subscriptionStatus: user.subscriptionStatus ?? 'trial',
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
  };
}

async function verifyTotpOrRecovery(
  store: BackendStore,
  user: UserRecord,
  rawCode: string,
  consumeRecoveryCode: boolean
): Promise<{ ok: boolean; usedRecoveryCode: boolean }> {
  if (!user.twoFactorSecret) {
    return { ok: false, usedRecoveryCode: false };
  }
  if (verifyTotpCode(user.twoFactorSecret, rawCode)) {
    return { ok: true, usedRecoveryCode: false };
  }

  const recoveryHashes = user.twoFactorRecoveryCodes ?? [];
  if (recoveryHashes.length === 0) {
    return { ok: false, usedRecoveryCode: false };
  }

  const candidateHash = hashCode(rawCode);
  const idx = recoveryHashes.indexOf(candidateHash);
  if (idx === -1) {
    return { ok: false, usedRecoveryCode: false };
  }

  if (consumeRecoveryCode) {
    const remaining = recoveryHashes.filter((_, i) => i !== idx);
    await store.updateUserTwoFactor(user.id, {
      twoFactorEnabled: true,
      twoFactorRecoveryCodes: remaining,
    });
  }

  return { ok: true, usedRecoveryCode: true };
}

export function createAuthRouter(store: BackendStore): Router {
  const router = Router();
  const authRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 30,
    message: 'Too many authentication attempts. Please wait a few minutes and try again.',
  });
  const otpRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
    message: 'Too many OTP requests. Please wait a few minutes and try again.',
  });

  router.post('/register', authRateLimit, async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const { email, phone, fullName, password } = parsed.data;
    const existing = await store.findUserByIdentifier({ email, phone });
    if (existing) {
      res.status(409).json({ error: 'CONFLICT', message: 'Account already exists.' });
      return;
    }

    const isAdminSignup =
      typeof req.headers['x-admin-key'] === 'string' &&
      req.headers['x-admin-key'] === backendConfig.adminApiKey;

    const passwordHash = await hashPassword(password);
    const user = await store.createUser({
      email,
      phone,
      fullName: fullName ?? '',
      passwordHash,
      role: isAdminSignup ? 'platform_admin' : 'shop_owner',
      isActive: true,
      subscriptionStatus: 'trial',
    });

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, user.role);
    await store.storeRefreshToken(hashCode(refreshToken), user.id);

    res.status(201).json({
      user: serializeUser(user),
      accessToken,
      refreshToken,
    });
  });

  router.post('/login', authRateLimit, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const { email, phone, password } = parsed.data;
    const user = await store.findUserByIdentifier({ email, phone });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid credentials.' });
      return;
    }

    if (user.isActive === false) {
      res.status(403).json({
        error: 'ACCOUNT_DISABLED',
        message: 'Your account has been deactivated by an administrator.',
      });
      return;
    }

    if (user.twoFactorEnabled && user.twoFactorSecret) {
      const twoFactorToken = signTwoFactorPendingToken(user.id, user.role);
      res.json({
        requiresTwoFactor: true,
        twoFactorToken,
        user: serializeUser(user),
      });
      return;
    }

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, user.role);
    await store.storeRefreshToken(hashCode(refreshToken), user.id);

    res.json({
      user: serializeUser(user),
      accessToken,
      refreshToken,
    });
  });

  router.post('/2fa/verify-login', authRateLimit, async (req, res) => {
    const parsed = twoFactorVerifyLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Two-factor token and verification code are required.',
      });
      return;
    }

    const payload = verifyTwoFactorPendingToken(parsed.data.twoFactorToken);
    if (!payload) {
      res.status(401).json({
        error: 'INVALID_2FA_TOKEN',
        message: 'Two-factor session expired. Please sign in again.',
      });
      return;
    }

    const user = await store.findUserById(payload.sub);
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Two-factor authentication is not active.' });
      return;
    }
    if (user.isActive === false) {
      res.status(403).json({
        error: 'ACCOUNT_DISABLED',
        message: 'Your account has been deactivated by an administrator.',
      });
      return;
    }

    const check = await verifyTotpOrRecovery(store, user, parsed.data.code, true);
    if (!check.ok) {
      res.status(401).json({
        error: 'INVALID_2FA_CODE',
        message: 'Invalid authenticator or recovery code.',
      });
      return;
    }

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, user.role);
    await store.storeRefreshToken(hashCode(refreshToken), user.id);

    res.json({
      user: serializeUser(user),
      accessToken,
      refreshToken,
      usedRecoveryCode: check.usedRecoveryCode,
    });
  });

  router.get('/2fa/status', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = await store.findUserById(req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'User not found.' });
      return;
    }
    res.json({
      enabled: Boolean(user.twoFactorEnabled),
      recoveryCodesRemaining: user.twoFactorRecoveryCodes?.length ?? 0,
    });
  });

  router.post('/2fa/setup', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = await store.findUserById(req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'User not found.' });
      return;
    }

    const secret = generateTotpSecret();
    const accountName = user.email || user.phone || user.id;
    const otpauthUri = buildOtpAuthUri({
      issuer: 'Digital Shop Book Admin',
      accountName,
      secret,
    });
    const setupToken = signTwoFactorSetupToken(user.id, secret);

    res.json({
      secret,
      otpauthUri,
      setupToken,
    });
  });

  router.post('/2fa/enable', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = twoFactorEnableSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Valid setupToken and 6-digit authenticator code are required.',
      });
      return;
    }

    const setupPayload = verifyTwoFactorSetupToken(parsed.data.setupToken);
    if (!setupPayload || setupPayload.sub !== req.auth!.userId) {
      res.status(400).json({
        error: 'INVALID_SETUP_TOKEN',
        message: '2FA setup session expired. Please start setup again.',
      });
      return;
    }

    if (!verifyTotpCode(setupPayload.secret, parsed.data.code)) {
      res.status(400).json({
        error: 'INVALID_2FA_CODE',
        message: 'Invalid 6-digit authenticator code. Please try again.',
      });
      return;
    }

    const { plaintextCodes, hashedCodes } = generateRecoveryCodes(8);
    await store.updateUserTwoFactor(req.auth!.userId, {
      twoFactorEnabled: true,
      twoFactorSecret: setupPayload.secret,
      twoFactorRecoveryCodes: hashedCodes,
    });

    res.json({
      enabled: true,
      recoveryCodes: plaintextCodes,
    });
  });

  router.post('/2fa/disable', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = twoFactorDisableSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Password and 2FA code are required.',
      });
      return;
    }

    const user = await store.findUserById(req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'User not found.' });
      return;
    }

    if (!(await verifyPassword(parsed.data.password, user.passwordHash))) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Incorrect password.' });
      return;
    }

    if (user.twoFactorEnabled && user.twoFactorSecret) {
      const check = await verifyTotpOrRecovery(store, user, parsed.data.code, false);
      if (!check.ok) {
        res.status(401).json({
          error: 'INVALID_2FA_CODE',
          message: 'Invalid authenticator or recovery code.',
        });
        return;
      }
    }

    await store.updateUserTwoFactor(user.id, {
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorRecoveryCodes: null,
    });

    res.json({ enabled: false });
  });

  router.post('/2fa/recovery-codes', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = twoFactorCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'A valid 6-digit authenticator code is required.',
      });
      return;
    }

    const user = await store.findUserById(req.auth!.userId);
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      res.status(400).json({ error: 'NOT_ENABLED', message: '2FA is not enabled.' });
      return;
    }

    if (!verifyTotpCode(user.twoFactorSecret, parsed.data.code)) {
      res.status(401).json({
        error: 'INVALID_2FA_CODE',
        message: 'Invalid authenticator code.',
      });
      return;
    }

    const { plaintextCodes, hashedCodes } = generateRecoveryCodes(8);
    await store.updateUserTwoFactor(user.id, {
      twoFactorEnabled: true,
      twoFactorRecoveryCodes: hashedCodes,
    });

    res.json({ recoveryCodes: plaintextCodes });
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = await store.findUserById(req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'User not found.' });
      return;
    }
    res.json({
      user: serializeUser(user),
    });
  });

  router.post('/refresh', async (req, res) => {
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const { refreshToken } = parsed.data;
    const payload = verifyRefreshToken(refreshToken);
    const tokenHash = hashCode(refreshToken);
    if (!payload || !(await store.hasRefreshToken(tokenHash))) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid or revoked refresh token.' });
      return;
    }

    await store.revokeRefreshToken(tokenHash);
    const user = await store.findUserById(payload.sub);
    if (!user) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'User not found.' });
      return;
    }
    if (user.isActive === false) {
      res.status(403).json({
        error: 'ACCOUNT_DISABLED',
        message: 'Your account has been deactivated by an administrator.',
      });
      return;
    }

    const nextAccess = signAccessToken(user.id, user.role);
    const nextRefresh = signRefreshToken(user.id, user.role);
    await store.storeRefreshToken(hashCode(nextRefresh), user.id);

    res.json({ accessToken: nextAccess, refreshToken: nextRefresh });
  });

  router.post('/logout', async (req, res) => {
    const parsed = refreshSchema.safeParse(req.body);
    if (parsed.success) {
      await store.revokeRefreshToken(hashCode(parsed.data.refreshToken));
    }
    res.json({ ok: true });
  });

  router.post('/pin-otp/request', otpRateLimit, async (req, res) => {
    const parsed = pinOtpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Valid email is required.' });
      return;
    }

    const result = await issuePinResetOtp(parsed.data.email);
    res.json({
      sent: true,
      delivery: result.delivery,
      expiresInMinutes: result.expiresInMinutes,
      ...(result.devOtp ? { devOtp: result.devOtp } : {}),
    });
  });

  router.post('/pin-otp/verify', otpRateLimit, (req, res) => {
    const parsed = pinOtpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Valid email and 6-digit OTP are required.' });
      return;
    }

    const result = verifyPinResetOtp(parsed.data.email, parsed.data.otp);
    if (!result.ok) {
      res.status(400).json({
        error: result.code,
        message:
          result.code === 'OTP_EXPIRED'
            ? 'OTP has expired. Please request a new code.'
            : 'Invalid OTP code.',
      });
      return;
    }

    res.json({ verified: true });
  });

  return router;
}
