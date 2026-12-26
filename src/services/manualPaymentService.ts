import { Platform } from 'react-native';

import { APP_CONFIG } from '@/constants/config';
import { cloudAuthService, type CloudSession } from '@/services/cloudAuthService';
import type { LicenseStatus, RemoteLicenseConfig } from '@/types/domain';
import { type Result, err, ok } from '@/utils/errors';

export type ManualPaymentMethod = 'Telebirr' | 'CBE' | 'E-Birr' | 'Coopebirr';
export type VerificationMethod = 'transaction_info' | 'screenshot';
export type PaymentSubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentAccountInfo {
  id: string;
  providerKey: ManualPaymentMethod;
  displayName: string;
  accountType: 'Bank Transfer' | 'Mobile Money';
  accountNumber: string;
  accountName: string;
  isActive: boolean;
  sortOrder: number;
}

export interface PaymentSubmission {
  id: string;
  userId: string;
  shopId?: string;
  fullName: string;
  paymentMethod: ManualPaymentMethod;
  verificationMethod: VerificationMethod;
  transactionNumber?: string;
  amountPaid: number;
  receiptImageUrl?: string;
  status: PaymentSubmissionStatus;
  adminNote?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MyPaymentStatus {
  subscriptionStatus: LicenseStatus;
  isActive: boolean;
  latestSubmission: PaymentSubmission | null;
  submissions: PaymentSubmission[];
  subscriptionFee: number;
  currency: string;
  trialEndsAt?: string;
  serverTime?: string;
}

export const DEFAULT_PAYMENT_ACCOUNTS: PaymentAccountInfo[] = [
  {
    id: 'acct-telebirr',
    providerKey: 'Telebirr',
    displayName: 'Telebirr',
    accountType: 'Mobile Money',
    accountNumber: '0924736862',
    accountName: 'Nadhii Jemal Abdulla',
    isActive: true,
    sortOrder: 1,
  },
  {
    id: 'acct-cbe',
    providerKey: 'CBE',
    displayName: 'Commercial Bank of Ethiopia (CBE)',
    accountType: 'Bank Transfer',
    accountNumber: '1000397908961',
    accountName: 'Nadhii Jemal Abdulla',
    isActive: true,
    sortOrder: 2,
  },
  {
    id: 'acct-ebirr',
    providerKey: 'E-Birr',
    displayName: 'E-Birr',
    accountType: 'Mobile Money',
    accountNumber: '0924736862',
    accountName: 'Nadhii Jemal Abdulla',
    isActive: true,
    sortOrder: 3,
  },
  {
    id: 'acct-coopebirr',
    providerKey: 'Coopebirr',
    displayName: 'Coopebirr',
    accountType: 'Mobile Money',
    accountNumber: '0924736862',
    accountName: 'Nadhii Jemal Abdulla',
    isActive: true,
    sortOrder: 4,
  },
];

export function resolveBackendOrigin(baseUrl = APP_CONFIG.api.baseUrl): string {
  return baseUrl.replace(/\/api(\/v1)?\/?$/, '');
}

async function refreshSessionToken(
  session: CloudSession,
  origin: string
): Promise<CloudSession | null> {
  return cloudAuthService.refreshSession(session, `${origin}/api`);
}

let remoteConfigListener: ((cfg: RemoteLicenseConfig, serverTimeMs?: number) => void) | null = null;

export function setRemoteLicenseConfigListener(
  listener: ((cfg: RemoteLicenseConfig, serverTimeMs?: number) => void) | null
): void {
  remoteConfigListener = listener;
}

function parseServerTimeMs(body: Record<string, unknown>, res?: Response): number | undefined {
  if (typeof body.serverTime === 'string') {
    const ms = Date.parse(body.serverTime);
    if (Number.isFinite(ms)) return ms;
  }
  const dateHeader = res?.headers?.get?.('date');
  if (dateHeader) {
    const ms = Date.parse(dateHeader);
    if (Number.isFinite(ms)) return ms;
  }
  return undefined;
}

function applyRemoteLicenseConfig(body: Record<string, unknown>, res?: Response): void {
  if (typeof body.subscriptionFee === 'number' && Number.isFinite(body.subscriptionFee)) {
    APP_CONFIG.license.defaultActivationFee = body.subscriptionFee;
  }
  if (typeof body.currency === 'string' && body.currency.trim()) {
    APP_CONFIG.license.currency = body.currency.trim();
  }
  if (typeof body.trialDays === 'number' && Number.isFinite(body.trialDays)) {
    APP_CONFIG.license.trialDays = body.trialDays;
  }
  if (typeof body.freeUseLimit === 'number' && Number.isFinite(body.freeUseLimit)) {
    APP_CONFIG.license.freeUseLimit = body.freeUseLimit;
  }
  if (typeof body.maxFreeProducts === 'number' && Number.isFinite(body.maxFreeProducts)) {
    APP_CONFIG.license.freeLimits.maxProducts = body.maxFreeProducts;
  }
  if (typeof body.maxFreeCustomers === 'number' && Number.isFinite(body.maxFreeCustomers)) {
    APP_CONFIG.license.freeLimits.maxCustomers = body.maxFreeCustomers;
  }
  if (typeof body.supportPhone === 'string' && body.supportPhone.trim()) {
    APP_CONFIG.license.supportPhone = body.supportPhone.trim();
  }
  if (typeof body.supportEmail === 'string' && body.supportEmail.trim()) {
    APP_CONFIG.license.supportEmail = body.supportEmail.trim();
  }
  const serverTimeMs = parseServerTimeMs(body, res);
  if (remoteConfigListener) {
    const nextCfg: RemoteLicenseConfig = {
      subscriptionFee: APP_CONFIG.license.defaultActivationFee,
      currency: APP_CONFIG.license.currency,
      trialDays: APP_CONFIG.license.trialDays,
      freeUseLimit: APP_CONFIG.license.freeUseLimit,
      maxFreeProducts: APP_CONFIG.license.freeLimits.maxProducts,
      maxFreeCustomers: APP_CONFIG.license.freeLimits.maxCustomers,
      supportPhone: APP_CONFIG.license.supportPhone,
      supportEmail: APP_CONFIG.license.supportEmail,
    };
    if (typeof body.announcementText === 'string') {
      nextCfg.announcementText = body.announcementText.trim();
    }
    remoteConfigListener(nextCfg, serverTimeMs);
  }
}

export async function fetchPaymentAccounts(baseUrl?: string): Promise<{
  accounts: PaymentAccountInfo[];
  subscriptionFee: number;
  currency: string;
}> {
  const origin = resolveBackendOrigin(baseUrl);
  try {
    const res = await fetch(`${origin}/api/payment-accounts`);
    if (!res.ok) {
      return {
        accounts: DEFAULT_PAYMENT_ACCOUNTS,
        subscriptionFee: APP_CONFIG.license.defaultActivationFee,
        currency: APP_CONFIG.license.currency,
      };
    }
    const body = (await res.json()) as {
      accounts?: PaymentAccountInfo[];
      subscriptionFee?: number;
      currency?: string;
      trialDays?: number;
      freeUseLimit?: number;
      maxFreeProducts?: number;
      maxFreeCustomers?: number;
    };
    applyRemoteLicenseConfig(body as Record<string, unknown>, res);
    const accounts =
      Array.isArray(body.accounts) && body.accounts.length > 0
        ? body.accounts
        : DEFAULT_PAYMENT_ACCOUNTS;
    return {
      accounts,
      subscriptionFee: body.subscriptionFee ?? APP_CONFIG.license.defaultActivationFee,
      currency: body.currency ?? APP_CONFIG.license.currency,
    };
  } catch {
    return {
      accounts: DEFAULT_PAYMENT_ACCOUNTS,
      subscriptionFee: APP_CONFIG.license.defaultActivationFee,
      currency: APP_CONFIG.license.currency,
    };
  }
}

export async function fetchMyPaymentStatus(
  session: CloudSession,
  baseUrl?: string,
  shopId?: string
): Promise<Result<MyPaymentStatus>> {
  const origin = resolveBackendOrigin(baseUrl);
  const query = shopId ? `?shopId=${encodeURIComponent(shopId)}` : '';
  try {
    let activeSession = session;
    let res = await fetch(`${origin}/api/payments/my-status${query}`, {
      headers: { Authorization: `Bearer ${activeSession.accessToken}` },
    });

    if (res.status === 401) {
      const refreshed = await refreshSessionToken(activeSession, origin);
      if (refreshed) {
        activeSession = refreshed;
        res = await fetch(`${origin}/api/payments/my-status${query}`, {
          headers: { Authorization: `Bearer ${activeSession.accessToken}` },
        });
      }
    }

    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return err(
        res.status === 401 ? 'UNAUTHORIZED' : 'UNKNOWN_ERROR',
        typeof body.message === 'string' ? body.message : 'Unable to load payment status.'
      );
    }
    applyRemoteLicenseConfig(body, res);
    const licenseObj =
      body.license && typeof body.license === 'object'
        ? (body.license as Record<string, unknown>)
        : undefined;
    const serverTimeMs = parseServerTimeMs(body, res);

    return ok({
      subscriptionStatus: (body.subscriptionStatus as LicenseStatus) ?? 'trial',
      isActive: body.isActive !== false,
      latestSubmission: (body.latestSubmission as PaymentSubmission | null) ?? null,
      submissions: Array.isArray(body.submissions) ? (body.submissions as PaymentSubmission[]) : [],
      subscriptionFee: Number(body.subscriptionFee ?? APP_CONFIG.license.defaultActivationFee),
      currency: String(body.currency ?? APP_CONFIG.license.currency),
      trialEndsAt:
        typeof licenseObj?.trialEndsAt === 'string' ? licenseObj.trialEndsAt : undefined,
      serverTime: serverTimeMs ? new Date(serverTimeMs).toISOString() : undefined,
    });
  } catch (error) {
    return err('UNKNOWN_ERROR', 'Network error while fetching payment status.', error);
  }
}

export async function submitManualPayment(
  session: CloudSession,
  input: {
    fullName: string;
    paymentMethod: ManualPaymentMethod;
    verificationMethod: VerificationMethod;
    transactionNumber?: string;
    amountPaid: number;
    shopId?: string;
    receiptImageUri?: string;
    receiptImageBase64?: string;
    receiptMimeType?: string;
    receiptFileName?: string;
  },
  baseUrl?: string
): Promise<Result<PaymentSubmission>> {
  const origin = resolveBackendOrigin(baseUrl);

  const sendJson = async (token: string) =>
    fetch(`${origin}/api/payments/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fullName: input.fullName.trim(),
        paymentMethod: input.paymentMethod,
        verificationMethod: input.verificationMethod,
        transactionNumber: input.transactionNumber?.trim() || undefined,
        amountPaid: input.amountPaid,
        shopId: input.shopId,
        ...(input.verificationMethod === 'screenshot' && input.receiptImageBase64
          ? { receiptImageBase64: input.receiptImageBase64 }
          : {}),
      }),
    });

  const sendMultipart = async (token: string) => {
    const formData = new FormData();
    formData.append('fullName', input.fullName.trim());
    formData.append('paymentMethod', input.paymentMethod);
    formData.append('verificationMethod', input.verificationMethod);
    formData.append('amountPaid', String(input.amountPaid));
    if (input.transactionNumber?.trim()) {
      formData.append('transactionNumber', input.transactionNumber.trim());
    }
    if (input.shopId) {
      formData.append('shopId', input.shopId);
    }

    const fileName = input.receiptFileName ?? `receipt-${Date.now()}.jpg`;
    const uri = input.receiptImageUri!;
    if (Platform.OS === 'web' || uri.startsWith('blob:') || uri.startsWith('data:')) {
      const fileResp = await fetch(uri);
      const blob = await fileResp.blob();
      formData.append('receiptImage', blob, fileName);
    } else {
      formData.append('receiptImage', {
        uri,
        name: fileName,
        type: input.receiptMimeType ?? 'image/jpeg',
      } as unknown as Blob);
    }

    return fetch(`${origin}/api/payments/submit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });
  };

  const sendRequest = async (token: string) => {
    if (input.verificationMethod === 'screenshot') {
      if (input.receiptImageBase64) {
        try {
          const jsonRes = await sendJson(token);
          if (jsonRes.ok || jsonRes.status === 401 || jsonRes.status === 409) {
            return jsonRes;
          }
          if (input.receiptImageUri) {
            return await sendMultipart(token);
          }
          return jsonRes;
        } catch {
          if (input.receiptImageUri) {
            return await sendMultipart(token);
          }
          throw new Error('Upload failed');
        }
      }
      if (input.receiptImageUri) {
        return sendMultipart(token);
      }
    }

    return sendJson(token);
  };

  try {
    let activeSession = session;
    let res = await sendRequest(activeSession.accessToken);
    if (res.status === 401) {
      const refreshed = await refreshSessionToken(activeSession, origin);
      if (refreshed) {
        activeSession = refreshed;
        res = await sendRequest(activeSession.accessToken);
      }
    }

    let body: Record<string, unknown> = {};
    if (typeof res.text === 'function') {
      const rawText = await res.text();
      try {
        body = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        body = {};
      }
    } else if (typeof res.json === 'function') {
      try {
        body = (await res.json()) as Record<string, unknown>;
      } catch {
        body = {};
      }
    }

    if (!res.ok) {
      if (res.status === 409 && body.submission) {
        return ok(body.submission as PaymentSubmission);
      }
      return err(
        res.status === 401 ? 'UNAUTHORIZED' : 'VALIDATION_ERROR',
        typeof body.message === 'string'
          ? body.message
          : `Payment submission failed (HTTP ${res.status}).`
      );
    }

    return ok(body.submission as PaymentSubmission);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';
    return err(
      'UNKNOWN_ERROR',
      detail
        ? `Unable to upload receipt (${detail}). Please check your internet and try again.`
        : 'Unable to reach server. Please check your internet and try again.',
      error
    );
  }
}

export async function redeemActivationCodeRemote(
  session: CloudSession,
  input: {
    activationCode: string;
    deviceId: string;
    linkedAccountPhone?: string;
  },
  baseUrl?: string
): Promise<Result<{ status: LicenseStatus; feeAmount: number; currency: string }>> {
  const origin = resolveBackendOrigin(baseUrl);
  const sendRequest = async (token: string) =>
    fetch(`${origin}/api/shops/${encodeURIComponent(session.cloudShopId)}/licenses/redeem`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        activationCode: input.activationCode.trim().toUpperCase(),
        deviceId: input.deviceId,
        linkedAccountPhone: input.linkedAccountPhone?.trim() || undefined,
      }),
    });

  try {
    let activeSession = session;
    let res = await sendRequest(activeSession.accessToken);
    if (res.status === 401) {
      const refreshed = await refreshSessionToken(activeSession, origin);
      if (refreshed) {
        activeSession = refreshed;
        res = await sendRequest(activeSession.accessToken);
      }
    }

    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return err(
        res.status === 401 ? 'UNAUTHORIZED' : 'VALIDATION_ERROR',
        typeof body.message === 'string' ? body.message : 'Invalid or already used activation code.'
      );
    }

    const license = (body.license ?? {}) as Record<string, unknown>;
    return ok({
      status: (license.status as LicenseStatus) ?? 'active',
      feeAmount: Number(license.feeAmount ?? APP_CONFIG.license.defaultActivationFee),
      currency: String(license.currency ?? APP_CONFIG.license.currency),
    });
  } catch (error) {
    return err('UNKNOWN_ERROR', 'Network error while verifying activation code.', error);
  }
}

export async function syncRemotePaymentStatusInBackground(
  onSynced?: (status: MyPaymentStatus) => void,
  baseUrl?: string,
  shopId?: string
): Promise<void> {
  try {
    if (typeof fetch !== 'function') return;
    const session = await cloudAuthService.getSession();
    if (!session) return;
    const targetShopId = shopId ?? session.cloudShopId;
    const res = await fetchMyPaymentStatus(session, baseUrl, targetShopId);
    if (res.ok && onSynced) {
      onSynced(res.data);
    }
  } catch {
    // Offline-first startup ignores background network errors
  }
}

/**
 * Fetches latest public subscription & free-trial limits from backend (works even without cloud login).
 */
export async function syncRemoteAppConfigInBackground(baseUrl?: string): Promise<void> {
  try {
    if (typeof fetch !== 'function') return;
    await fetchPaymentAccounts(baseUrl);
  } catch {
    // Offline-first: keep cached/default limits when offline
  }
}
