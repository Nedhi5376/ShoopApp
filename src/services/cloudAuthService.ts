import * as SecureStore from 'expo-secure-store';

import { APP_CONFIG } from '@/constants/config';
import type { ShopProfile } from '@/types/domain';
import { type Result, err, ok } from '@/utils/errors';

const CLOUD_SESSION_KEY = 'dsb_cloud_session';

export interface CloudSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  cloudShopId: string;
  fullName?: string;
  phone?: string;
  email?: string;
}

export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

const memoryCloudStore = new Map<string, string>();
let secureAvailable: boolean | null = null;

async function readCloudRaw(): Promise<string | null> {
  if (secureAvailable === null) {
    try {
      secureAvailable =
        typeof SecureStore.isAvailableAsync === 'function'
          ? await SecureStore.isAvailableAsync()
          : false;
    } catch {
      secureAvailable = false;
    }
  }
  if (secureAvailable) {
    return SecureStore.getItemAsync(CLOUD_SESSION_KEY);
  }
  return memoryCloudStore.get(CLOUD_SESSION_KEY) ?? null;
}

async function writeCloudRaw(value: string | null): Promise<void> {
  if (secureAvailable) {
    if (value === null) {
      await SecureStore.deleteItemAsync(CLOUD_SESSION_KEY);
    } else {
      await SecureStore.setItemAsync(CLOUD_SESSION_KEY, value);
    }
    return;
  }
  if (value === null) {
    memoryCloudStore.delete(CLOUD_SESSION_KEY);
  } else {
    memoryCloudStore.set(CLOUD_SESSION_KEY, value);
  }
}

export function resetCloudSessionMemoryForTests(): void {
  memoryCloudStore.clear();
  secureAvailable = false;
}

export const cloudAuthService = {
  async getSession(): Promise<CloudSession | null> {
    const raw = await readCloudRaw();
    if (!raw) return null;
    try {
      return JSON.parse(raw) as CloudSession;
    } catch {
      return null;
    }
  },

  async saveSession(session: CloudSession): Promise<void> {
    await writeCloudRaw(JSON.stringify(session));
  },

  async clearSession(): Promise<void> {
    await writeCloudRaw(null);
  },

  /**
   * Rotates an expired access token using the stored refresh token and persists the updated session.
   */
  async refreshSession(
    session: CloudSession,
    baseUrl: string = APP_CONFIG.api.baseUrl,
    fetchFn?: FetchLike
  ): Promise<CloudSession | null> {
    if (!session.refreshToken) return null;
    const fetchImpl: FetchLike = fetchFn ?? (fetch as unknown as FetchLike);
    try {
      const res = await fetchImpl(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { accessToken?: string; refreshToken?: string };
      if (!body.accessToken || !body.refreshToken) return null;
      const updated: CloudSession = {
        ...session,
        accessToken: body.accessToken,
        refreshToken: body.refreshToken,
      };
      await this.saveSession(updated);
      return updated;
    } catch {
      return null;
    }
  },

  /**
   * Authenticates (login or register) a shop owner cloud account and ensures a remote shop exists.
   */
  async connectAccount(input: {
    mode: 'login' | 'register';
    phone: string;
    password: string;
    shop: ShopProfile;
    deviceId: string;
    baseUrl?: string;
    fetchFn?: FetchLike;
  }): Promise<Result<CloudSession>> {
    const baseUrl = input.baseUrl ?? APP_CONFIG.api.baseUrl;
    const fetchImpl: FetchLike = input.fetchFn ?? (fetch as unknown as FetchLike);

    try {
      const endpoint = input.mode === 'register' ? '/auth/register' : '/auth/login';
      const authRes = await fetchImpl(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: input.phone.trim(),
          password: input.password,
          ...(input.mode === 'register' && input.shop.ownerName
            ? { fullName: input.shop.ownerName }
            : {}),
        }),
      });

      const authBody = (await authRes.json()) as Record<string, unknown>;
      if (!authRes.ok) {
        return err(
          'UNAUTHORIZED',
          typeof authBody.message === 'string' ? authBody.message : 'Cloud authentication failed.'
        );
      }

      const accessToken = String(authBody.accessToken);
      const refreshToken = String(authBody.refreshToken);
      const userObj = (authBody.user ?? {}) as Record<string, unknown>;
      const userId = String(userObj.id ?? '');

      // Resolve or create remote shop for this account
      const shopsRes = await fetchImpl(`${baseUrl}/shops`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const shopsBody = (await shopsRes.json()) as { shops?: Array<{ id: string }> };
      let cloudShopId = shopsBody.shops?.[0]?.id;

      if (!cloudShopId) {
        const createShopRes = await fetchImpl(`${baseUrl}/shops`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            name: input.shop.name,
            ownerName: input.shop.ownerName,
            phone: input.shop.phone ?? input.phone.trim(),
            address: input.shop.address,
            businessType: input.shop.businessType,
            currency: input.shop.currency,
            defaultLanguage: input.shop.defaultLanguage,
            deviceId: input.deviceId,
          }),
        });
        const createdBody = (await createShopRes.json()) as { shop?: { id: string } };
        if (!createShopRes.ok || !createdBody.shop?.id) {
          return err('DATABASE_ERROR', 'Failed to provision cloud shop.');
        }
        cloudShopId = createdBody.shop.id;
      }

      const session: CloudSession = {
        accessToken,
        refreshToken,
        userId,
        cloudShopId,
        fullName:
          typeof userObj.fullName === 'string' && userObj.fullName.trim()
            ? userObj.fullName.trim()
            : input.shop.ownerName,
        phone: input.phone.trim(),
      };
      await this.saveSession(session);
      return ok(session);
    } catch (error) {
      return err('UNKNOWN_ERROR', 'Network error while connecting cloud account.', error);
    }
  },
};
