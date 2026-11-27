import type { NextFunction, Request, Response } from 'express';

import { backendConfig } from '../config';
import type { BackendStore } from '../repositories/types';
import { verifyAccessToken, type UserRole } from '../utils/auth';

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    role: UserRole;
  };
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing Bearer access token.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid or expired access token.' });
    return;
  }

  req.auth = { userId: payload.sub, role: payload.role };
  next();
}

/**
 * Protects App Owner / Platform Admin endpoints (/api/v1/admin/*).
 * Accepts either a platform_admin Bearer JWT or a matching x-admin-key header.
 */
export function requirePlatformAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const apiKey = req.headers['x-admin-key'];
  if (typeof apiKey === 'string' && apiKey === backendConfig.adminApiKey) {
    req.auth = req.auth ?? { userId: 'platform-admin-key', role: 'platform_admin' };
    next();
    return;
  }

  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const payload = verifyAccessToken(header.slice('Bearer '.length).trim());
    if (payload && payload.role === 'platform_admin') {
      req.auth = { userId: payload.sub, role: payload.role };
      next();
      return;
    }
  }

  res.status(403).json({
    error: 'FORBIDDEN',
    message: 'App Owner (platform_admin) credentials required.',
  });
}

/**
 * Enforces strict multi-tenant shop isolation before reading or mutating any shop resource.
 */
export function requireShopMember(store: BackendStore, paramName = 'shopId') {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const userId = req.auth?.userId;
    const rawShopId = req.params[paramName];
    const shopId = Array.isArray(rawShopId) ? rawShopId[0] : rawShopId;

    if (!userId || !shopId) {
      res.status(400).json({ error: 'BAD_REQUEST', message: 'Missing shop identifier.' });
      return;
    }

    if (req.auth?.role === 'platform_admin') {
      next();
      return;
    }

    const member = await store.isShopMember(shopId, userId);
    if (!member) {
      res.status(403).json({
        error: 'FORBIDDEN',
        message: 'You do not have permission to access this shop.',
      });
      return;
    }

    next();
  };
}
