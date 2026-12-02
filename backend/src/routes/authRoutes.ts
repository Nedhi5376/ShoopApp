import { Router } from 'express';
import { z } from 'zod';

import { backendConfig } from '../config';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import type { BackendStore } from '../repositories/types';
import { issuePinResetOtp, verifyPinResetOtp } from '../services/otpService';
import {
  hashCode,
  hashPassword,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from '../utils/auth';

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

export function createAuthRouter(store: BackendStore): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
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
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName ?? '',
        role: user.role,
        isActive: user.isActive ?? true,
        subscriptionStatus: user.subscriptionStatus ?? 'trial',
      },
      accessToken,
      refreshToken,
    });
  });

  router.post('/login', async (req, res) => {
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

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, user.role);
    await store.storeRefreshToken(hashCode(refreshToken), user.id);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName ?? '',
        role: user.role,
        isActive: user.isActive ?? true,
        subscriptionStatus: user.subscriptionStatus ?? 'trial',
      },
      accessToken,
      refreshToken,
    });
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = await store.findUserById(req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'User not found.' });
      return;
    }
    res.json({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName ?? '',
        role: user.role,
        isActive: user.isActive ?? true,
        subscriptionStatus: user.subscriptionStatus ?? 'trial',
      },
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

  router.post('/pin-otp/request', async (req, res) => {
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

  router.post('/pin-otp/verify', (req, res) => {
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
