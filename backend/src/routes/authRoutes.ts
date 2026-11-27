import { Router } from 'express';
import { z } from 'zod';

import { backendConfig } from '../config';
import type { BackendStore } from '../repositories/types';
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

export function createAuthRouter(store: BackendStore): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const { email, phone, password } = parsed.data;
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
      passwordHash,
      role: isAdminSignup ? 'platform_admin' : 'shop_owner',
    });

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, user.role);
    await store.storeRefreshToken(hashCode(refreshToken), user.id);

    res.status(201).json({
      user: { id: user.id, email: user.email, phone: user.phone, role: user.role },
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

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, user.role);
    await store.storeRefreshToken(hashCode(refreshToken), user.id);

    res.json({
      user: { id: user.id, email: user.email, phone: user.phone, role: user.role },
      accessToken,
      refreshToken,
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

  return router;
}
