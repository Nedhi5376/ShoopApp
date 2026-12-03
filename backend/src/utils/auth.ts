import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { backendConfig } from '../config';

export type UserRole = 'shop_owner' | 'platform_admin';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  role: UserRole;
  type: 'refresh';
  jti: string;
}

export interface TwoFactorPendingPayload {
  sub: string;
  role: UserRole;
  type: '2fa_pending';
}

export interface TwoFactorSetupPayload {
  sub: string;
  secret: string;
  type: '2fa_setup';
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashCode(rawCode: string): string {
  return crypto.createHash('sha256').update(rawCode.trim().toUpperCase()).digest('hex');
}

export function generateActivationCode(): string {
  const part = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `DSB-${part()}-${part()}`;
}

export function signAccessToken(userId: string, role: UserRole): string {
  const payload: AccessTokenPayload = { sub: userId, role, type: 'access' };
  return jwt.sign(payload, backendConfig.jwtAccessSecret, {
    expiresIn: backendConfig.accessTokenExpiresIn,
  });
}

export function signRefreshToken(userId: string, role: UserRole): string {
  const payload: RefreshTokenPayload = {
    sub: userId,
    role,
    type: 'refresh',
    jti: crypto.randomUUID(),
  };
  return jwt.sign(payload, backendConfig.jwtRefreshSecret, {
    expiresIn: backendConfig.refreshTokenExpiresIn,
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, backendConfig.jwtAccessSecret) as AccessTokenPayload;
    return decoded.type === 'access' ? decoded : null;
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload | null {
  try {
    const decoded = jwt.verify(token, backendConfig.jwtRefreshSecret) as RefreshTokenPayload;
    return decoded.type === 'refresh' ? decoded : null;
  } catch {
    return null;
  }
}

export function signTwoFactorPendingToken(userId: string, role: UserRole): string {
  const payload: TwoFactorPendingPayload = { sub: userId, role, type: '2fa_pending' };
  return jwt.sign(payload, backendConfig.jwtAccessSecret, { expiresIn: '5m' });
}

export function verifyTwoFactorPendingToken(token: string): TwoFactorPendingPayload | null {
  try {
    const decoded = jwt.verify(token, backendConfig.jwtAccessSecret) as TwoFactorPendingPayload;
    return decoded.type === '2fa_pending' ? decoded : null;
  } catch {
    return null;
  }
}

export function signTwoFactorSetupToken(userId: string, secret: string): string {
  const payload: TwoFactorSetupPayload = { sub: userId, secret, type: '2fa_setup' };
  return jwt.sign(payload, backendConfig.jwtAccessSecret, { expiresIn: '10m' });
}

export function verifyTwoFactorSetupToken(token: string): TwoFactorSetupPayload | null {
  try {
    const decoded = jwt.verify(token, backendConfig.jwtAccessSecret) as TwoFactorSetupPayload;
    return decoded.type === '2fa_setup' ? decoded : null;
  } catch {
    return null;
  }
}
