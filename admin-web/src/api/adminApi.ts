import type {
  ActivationCodeRecord,
  AdminBusinessSummary,
  AdminStats,
  AdminUser,
  AppSettings,
  BusinessCategoryRecord,
  BusinessSubcategoryRecord,
  CategoryRegistrationStat,
  LicenseStatus,
  ManualPaymentMethod,
  PaymentAccount,
  PaymentSubmission,
  PaymentSubmissionStatus,
} from '../types';

export interface AdminCredentials {
  mode: 'jwt' | 'key';
  accessToken?: string;
  refreshToken?: string;
  adminKey?: string;
  label: string;
}

const STORAGE_KEY = 'dsb_admin_credentials';

export const API_ORIGIN = (
  import.meta.env.VITE_API_URL || 'http://localhost:4000'
).replace(/\/api(\/v1)?\/?$/, '');

export function resolveReceiptUrl(receiptPath?: string): string | null {
  if (!receiptPath) return null;
  if (receiptPath.startsWith('http://') || receiptPath.startsWith('https://') || receiptPath.startsWith('data:')) {
    return receiptPath;
  }
  return `${API_ORIGIN}${receiptPath.startsWith('/') ? '' : '/'}${receiptPath}`;
}

export function loadStoredCredentials(): AdminCredentials | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AdminCredentials) : null;
  } catch {
    return null;
  }
}

export function saveStoredCredentials(creds: AdminCredentials | null): void {
  if (!creds) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(creds));
}

function authHeaders(creds: AdminCredentials): Record<string, string> {
  if (creds.mode === 'jwt' && creds.accessToken) {
    return { Authorization: `Bearer ${creds.accessToken}` };
  }
  if (creds.mode === 'key' && creds.adminKey) {
    return { 'x-admin-key': creds.adminKey };
  }
  return {};
}

let refreshPromise: Promise<boolean> | null = null;

async function refreshAdminJwt(creds: AdminCredentials): Promise<boolean> {
  if (creds.mode !== 'jwt' || !creds.refreshToken) {
    return false;
  }
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_ORIGIN}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: creds.refreshToken }),
      });
      if (!res.ok) {
        saveStoredCredentials(null);
        return false;
      }
      const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
      if (!data.accessToken || !data.refreshToken) {
        saveStoredCredentials(null);
        return false;
      }
      creds.accessToken = data.accessToken;
      creds.refreshToken = data.refreshToken;
      saveStoredCredentials(creds);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function apiFetch<T>(
  path: string,
  creds: AdminCredentials | null,
  init?: RequestInit
): Promise<T> {
  const execute = () =>
    fetch(`${API_ORIGIN}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(creds ? authHeaders(creds) : {}),
        ...(init?.headers as Record<string, string> | undefined),
      },
    });

  let res = await execute();
  if (res.status === 401 && creds?.mode === 'jwt' && creds.refreshToken) {
    const refreshed = await refreshAdminJwt(creds);
    if (refreshed) {
      res = await execute();
    }
  }

  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      typeof body.message === 'string'
        ? body.message
        : `Request failed with status ${res.status}`;
    throw new Error(msg);
  }
  return body as T;
}

export type AdminLoginResult =
  | { status: 'authenticated'; credentials: AdminCredentials }
  | { status: 'requires_2fa'; twoFactorToken: string; label: string };

export async function loginWithAdminCredentials(input: {
  identifier: string;
  password: string;
}): Promise<AdminLoginResult> {
  const trimmed = input.identifier.trim();
  const payload = trimmed.includes('@')
    ? { email: trimmed, password: input.password }
    : { phone: trimmed, password: input.password };

  const res = await apiFetch<{
    requiresTwoFactor?: boolean;
    twoFactorToken?: string;
    user: { id: string; email?: string; phone?: string; role: string };
    accessToken?: string;
    refreshToken?: string;
  }>('/api/auth/login', null, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (res.user.role !== 'platform_admin') {
    throw new Error('This account does not have platform_admin privileges.');
  }

  const label = res.user.email || res.user.phone || 'Platform Admin';

  if (res.requiresTwoFactor && res.twoFactorToken) {
    return {
      status: 'requires_2fa',
      twoFactorToken: res.twoFactorToken,
      label,
    };
  }

  if (!res.accessToken) {
    throw new Error('Authentication failed: missing access token.');
  }

  return {
    status: 'authenticated',
    credentials: {
      mode: 'jwt',
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      label,
    },
  };
}

export async function verifyAdminTwoFactorLogin(input: {
  twoFactorToken: string;
  code: string;
}): Promise<AdminCredentials> {
  const res = await apiFetch<{
    user: { id: string; email?: string; phone?: string; role: string };
    accessToken: string;
    refreshToken?: string;
  }>('/api/auth/2fa/verify-login', null, {
    method: 'POST',
    body: JSON.stringify({
      twoFactorToken: input.twoFactorToken,
      code: input.code.trim(),
    }),
  });

  if (res.user.role !== 'platform_admin') {
    throw new Error('This account does not have platform_admin privileges.');
  }

  return {
    mode: 'jwt',
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
    label: res.user.email || res.user.phone || 'Platform Admin',
  };
}

export interface TwoFactorStatus {
  enabled: boolean;
  recoveryCodesRemaining: number;
}

export interface TwoFactorSetupPayload {
  secret: string;
  otpauthUri: string;
  setupToken: string;
}

export async function fetchTwoFactorStatus(creds: AdminCredentials): Promise<TwoFactorStatus> {
  return apiFetch<TwoFactorStatus>('/api/auth/2fa/status', creds);
}

export async function setupTwoFactor(creds: AdminCredentials): Promise<TwoFactorSetupPayload> {
  return apiFetch<TwoFactorSetupPayload>('/api/auth/2fa/setup', creds, {
    method: 'POST',
  });
}

export async function enableTwoFactor(
  creds: AdminCredentials,
  input: { setupToken: string; code: string }
): Promise<{ enabled: boolean; recoveryCodes: string[] }> {
  return apiFetch<{ enabled: boolean; recoveryCodes: string[] }>('/api/auth/2fa/enable', creds, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function disableTwoFactor(
  creds: AdminCredentials,
  input: { password: string; code: string }
): Promise<{ enabled: boolean }> {
  return apiFetch<{ enabled: boolean }>('/api/auth/2fa/disable', creds, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function regenerateRecoveryCodes(
  creds: AdminCredentials,
  code: string
): Promise<{ recoveryCodes: string[] }> {
  return apiFetch<{ recoveryCodes: string[] }>('/api/auth/2fa/recovery-codes', creds, {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function registerAdminAccount(input: {
  identifier: string;
  password: string;
  fullName: string;
  adminKey: string;
}): Promise<AdminCredentials> {
  const trimmed = input.identifier.trim();
  const payload = trimmed.includes('@')
    ? { email: trimmed, password: input.password, fullName: input.fullName }
    : { phone: trimmed, password: input.password, fullName: input.fullName };

  const res = await apiFetch<{
    user: { id: string; email?: string; phone?: string; role: string };
    accessToken: string;
    refreshToken?: string;
  }>('/api/auth/register', null, {
    method: 'POST',
    headers: { 'x-admin-key': input.adminKey.trim() },
    body: JSON.stringify(payload),
  });

  return {
    mode: 'jwt',
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
    label: res.user.email || res.user.phone || 'Platform Admin',
  };
}

export async function loginWithAdminKey(adminKey: string): Promise<AdminCredentials> {
  const creds: AdminCredentials = {
    mode: 'key',
    adminKey: adminKey.trim(),
    label: 'Platform Owner (API Key)',
  };
  await apiFetch<AdminStats>('/api/admin/stats', creds);
  return creds;
}

export async function fetchAdminStats(creds: AdminCredentials): Promise<AdminStats> {
  return apiFetch<AdminStats>('/api/admin/stats', creds);
}

export async function fetchAdminPayments(
  creds: AdminCredentials,
  filters?: {
    status?: PaymentSubmissionStatus | 'all';
    paymentMethod?: ManualPaymentMethod | 'all';
    search?: string;
  }
): Promise<PaymentSubmission[]> {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.paymentMethod && filters.paymentMethod !== 'all') {
    params.set('paymentMethod', filters.paymentMethod);
  }
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  const qs = params.toString();
  const res = await apiFetch<{ payments: PaymentSubmission[] }>(
    `/api/admin/payments${qs ? `?${qs}` : ''}`,
    creds
  );
  return res.payments;
}

export async function approvePayment(
  creds: AdminCredentials,
  paymentId: string,
  adminNote?: string
): Promise<PaymentSubmission> {
  const res = await apiFetch<{ payment: PaymentSubmission }>(
    `/api/admin/payments/${paymentId}/approve`,
    creds,
    {
      method: 'PATCH',
      body: JSON.stringify({ adminNote }),
    }
  );
  return res.payment;
}

export async function rejectPayment(
  creds: AdminCredentials,
  paymentId: string,
  reason?: string
): Promise<PaymentSubmission> {
  const res = await apiFetch<{ payment: PaymentSubmission }>(
    `/api/admin/payments/${paymentId}/reject`,
    creds,
    {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    }
  );
  return res.payment;
}

export async function fetchAdminUsers(
  creds: AdminCredentials,
  filters?: { search?: string; status?: string }
): Promise<AdminUser[]> {
  const params = new URLSearchParams();
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  const qs = params.toString();
  const res = await apiFetch<{ users: AdminUser[] }>(
    `/api/admin/users${qs ? `?${qs}` : ''}`,
    creds
  );
  return res.users;
}

export async function updateAdminUser(
  creds: AdminCredentials,
  userId: string,
  updates: { isActive?: boolean; subscriptionStatus?: LicenseStatus }
): Promise<AdminUser> {
  const res = await apiFetch<{ user: AdminUser }>(`/api/admin/users/${userId}`, creds, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  return res.user;
}

export async function fetchAdminPaymentAccounts(
  creds: AdminCredentials
): Promise<PaymentAccount[]> {
  const res = await apiFetch<{ accounts: PaymentAccount[] }>(
    '/api/admin/payment-accounts',
    creds
  );
  return res.accounts;
}

export async function updateAdminPaymentAccount(
  creds: AdminCredentials,
  providerKey: ManualPaymentMethod,
  updates: Partial<Pick<PaymentAccount, 'displayName' | 'accountType' | 'accountNumber' | 'accountName' | 'isActive'>>
): Promise<PaymentAccount> {
  const res = await apiFetch<{ account: PaymentAccount }>(
    `/api/admin/payment-accounts/${encodeURIComponent(providerKey)}`,
    creds,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );
  return res.account;
}

export async function fetchAppSettings(creds: AdminCredentials): Promise<AppSettings> {
  const res = await apiFetch<{ settings: AppSettings }>('/api/admin/settings', creds);
  return res.settings;
}

export async function updateAppSettings(
  creds: AdminCredentials,
  updates: Partial<AppSettings>
): Promise<AppSettings> {
  const res = await apiFetch<{ settings: AppSettings }>('/api/admin/settings', creds, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  return res.settings;
}

export async function fetchActivationCodes(
  creds: AdminCredentials
): Promise<ActivationCodeRecord[]> {
  const res = await apiFetch<{ codes: ActivationCodeRecord[] }>('/api/admin/licenses', creds);
  return res.codes;
}

export async function generateActivationCodes(
  creds: AdminCredentials,
  input: { count: number; feeAmount: number; notes?: string }
): Promise<ActivationCodeRecord[]> {
  const res = await apiFetch<{ codes: ActivationCodeRecord[] }>(
    '/api/admin/licenses/generate',
    creds,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  return res.codes;
}

export async function fetchBusinessCategories(
  creds: AdminCredentials
): Promise<BusinessCategoryRecord[]> {
  const res = await apiFetch<{ categories: BusinessCategoryRecord[] }>(
    '/api/admin/business-categories?includeInactive=true',
    creds
  );
  return res.categories;
}

export async function saveBusinessCategory(
  creds: AdminCredentials,
  input: {
    id?: string;
    key: string;
    name: string;
    description?: string;
    businessModel?: 'product' | 'service' | 'hybrid';
    isActive?: boolean;
  }
): Promise<BusinessCategoryRecord> {
  const path = input.id
    ? `/api/admin/business-categories/${encodeURIComponent(input.id)}`
    : '/api/admin/business-categories';
  const res = await apiFetch<{ category: BusinessCategoryRecord }>(path, creds, {
    method: input.id ? 'PATCH' : 'POST',
    body: JSON.stringify(input),
  });
  return res.category;
}

export async function saveBusinessSubcategory(
  creds: AdminCredentials,
  input: {
    id?: string;
    businessCategoryId: string;
    key: string;
    name: string;
    isActive?: boolean;
  }
): Promise<BusinessSubcategoryRecord> {
  const path = input.id
    ? `/api/admin/business-subcategories/${encodeURIComponent(input.id)}`
    : '/api/admin/business-subcategories';
  const res = await apiFetch<{ subcategory: BusinessSubcategoryRecord }>(path, creds, {
    method: input.id ? 'PATCH' : 'POST',
    body: JSON.stringify(input),
  });
  return res.subcategory;
}

export async function fetchAdminBusinesses(
  creds: AdminCredentials,
  filter?: { categoryKey?: string; status?: 'active' | 'suspended'; search?: string }
): Promise<{ businesses: AdminBusinessSummary[]; statsByCategory: CategoryRegistrationStat[] }> {
  const params = new URLSearchParams();
  if (filter?.categoryKey && filter.categoryKey !== 'all') params.set('categoryKey', filter.categoryKey);
  if (filter?.status) params.set('status', filter.status);
  if (filter?.search?.trim()) params.set('search', filter.search.trim());
  const qs = params.toString();
  return apiFetch<{ businesses: AdminBusinessSummary[]; statsByCategory: CategoryRegistrationStat[] }>(
    `/api/admin/businesses${qs ? `?${qs}` : ''}`,
    creds
  );
}

export async function updateBusinessStatus(
  creds: AdminCredentials,
  shopId: string,
  status: 'active' | 'suspended'
): Promise<void> {
  await apiFetch(`/api/admin/businesses/${encodeURIComponent(shopId)}/status`, creds, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
