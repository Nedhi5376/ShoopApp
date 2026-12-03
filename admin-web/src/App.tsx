import {
  Building2,
  CheckSquare,
  FolderTree,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  approvePayment,
  fetchActivationCodes,
  fetchAdminBusinesses,
  fetchAdminPaymentAccounts,
  fetchAdminPayments,
  fetchAdminStats,
  fetchAdminUsers,
  fetchAppSettings,
  fetchBusinessCategories,
  generateActivationCodes,
  loadStoredCredentials,
  rejectPayment,
  saveBusinessCategory,
  saveBusinessSubcategory,
  saveStoredCredentials,
  updateAdminPaymentAccount,
  updateAdminUser,
  updateAppSettings,
  updateBusinessStatus,
  type AdminCredentials,
} from './api/adminApi';
import { BusinessesTab } from './components/BusinessesTab';
import { CategoriesTab } from './components/CategoriesTab';
import { LoginView } from './components/LoginView';
import { OverviewTab } from './components/OverviewTab';
import { PaymentsQueueTab } from './components/PaymentsQueueTab';
import { SettingsTab } from './components/SettingsTab';
import { UsersTab } from './components/UsersTab';
import type {
  ActivationCodeRecord,
  AdminBusinessSummary,
  AdminStats,
  AdminUser,
  AppSettings,
  BusinessCategoryRecord,
  CategoryRegistrationStat,
  LicenseStatus,
  ManualPaymentMethod,
  PaymentAccount,
  PaymentSubmission,
  PaymentSubmissionStatus,
} from './types';

type ActiveSection = 'overview' | 'businesses' | 'categories' | 'payments' | 'users' | 'settings';

export default function App() {
  const [creds, setCreds] = useState<AdminCredentials | null>(() => loadStoredCredentials());
  const [section, setSection] = useState<ActiveSection>('overview');

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [payments, setPayments] = useState<PaymentSubmission[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [codes, setCodes] = useState<ActivationCodeRecord[]>([]);
  const [businessCategories, setBusinessCategories] = useState<BusinessCategoryRecord[]>([]);
  const [businesses, setBusinesses] = useState<AdminBusinessSummary[]>([]);
  const [statsByCategory, setStatsByCategory] = useState<CategoryRegistrationStat[]>([]);

  const [bizCategoryFilter, setBizCategoryFilter] = useState<string>('all');
  const [bizStatusFilter, setBizStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [bizSearch, setBizSearch] = useState<string>('');

  const [paymentStatus, setPaymentStatus] = useState<PaymentSubmissionStatus>('pending');
  const [paymentMethod, setPaymentMethod] = useState<ManualPaymentMethod | 'all'>('all');
  const [paymentSearch, setPaymentSearch] = useState('');

  const [userSearch, setUserSearch] = useState('');
  const [userStatus, setUserStatus] = useState('all');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (silent = false) => {
    if (!creds) return;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [statsRes, paymentsRes, usersRes, acctsRes, settingsRes, codesRes, catsRes, bizRes] = await Promise.all([
        fetchAdminStats(creds),
        fetchAdminPayments(creds, {
          status: paymentStatus,
          paymentMethod,
          search: paymentSearch,
        }),
        fetchAdminUsers(creds, { search: userSearch, status: userStatus }),
        fetchAdminPaymentAccounts(creds),
        fetchAppSettings(creds),
        fetchActivationCodes(creds),
        fetchBusinessCategories(creds),
        fetchAdminBusinesses(creds, {
          categoryKey: bizCategoryFilter,
          status: bizStatusFilter === 'all' ? undefined : bizStatusFilter,
          search: bizSearch,
        }),
      ]);
      setStats(statsRes);
      setPayments(paymentsRes);
      setUsers(usersRes);
      setAccounts(acctsRes);
      setSettings(settingsRes);
      setCodes(codesRes);
      setBusinessCategories(catsRes);
      setBusinesses(bizRes.businesses);
      setStatsByCategory(bizRes.statsByCategory);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load admin data.';
      if (
        msg.includes('App Owner (platform_admin) credentials required') ||
        msg.includes('Invalid or expired') ||
        msg.includes('UNAUTHORIZED')
      ) {
        saveStoredCredentials(null);
        setCreds(null);
        setStats(null);
        return;
      }
      if (!silent) {
        setError(msg);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [creds, paymentStatus, paymentMethod, paymentSearch, userSearch, userStatus, bizCategoryFilter, bizStatusFilter, bizSearch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!creds) return;
    const intervalId = window.setInterval(() => {
      void loadAll(true);
    }, 3000);
    const handleFocus = () => {
      void loadAll(true);
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [creds, loadAll]);

  const handleLoginSuccess = (nextCreds: AdminCredentials) => {
    saveStoredCredentials(nextCreds);
    setCreds(nextCreds);
  };

  const handleLogout = () => {
    saveStoredCredentials(null);
    setCreds(null);
    setStats(null);
  };

  if (!creds) {
    return <LoginView onSuccess={handleLoginSuccess} />;
  }

  const navItems: Array<{
    key: ActiveSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'businesses', label: 'Businesses', icon: Building2 },
    { key: 'categories', label: 'Categories', icon: FolderTree },
    {
      key: 'payments',
      label: 'Payment Queue',
      icon: CheckSquare,
      badge: stats?.pendingVerifications || undefined,
    },
    { key: 'users', label: 'Users', icon: Users },
    { key: 'settings', label: 'Accounts & Settings', icon: Settings },
  ];

  const currency = stats?.currency ?? settings?.currency ?? 'ETB';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-white border-b md:border-b-0 md:border-r border-slate-200 flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-sm text-slate-900 truncate">Digital Shop Book</h1>
            <p className="text-xs text-slate-500 truncate">Admin Dashboard</p>
          </div>
        </div>

        <nav className="p-3 flex md:flex-col gap-1 overflow-x-auto flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}>
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge ? (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500 text-white">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 hidden md:flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">{creds.label}</p>
            <p className="text-[11px] text-slate-500">Platform Admin</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {navItems.find((n) => n.key === section)?.label}
            </h2>
            <p className="text-sm text-slate-500">
              Verify manual Ethiopian payments, manage shopkeepers, and configure accounts
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="md:hidden inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-sm font-semibold text-red-600 cursor-pointer">
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>
        </header>

        {error ? (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 font-medium">
            {error}
          </div>
        ) : null}

        {section === 'overview' ? (
          <OverviewTab
            stats={stats}
            loading={loading}
            onOpenQueue={(status) => {
              if (status) setPaymentStatus(status);
              setSection('payments');
            }}
          />
        ) : null}

        {section === 'businesses' ? (
          <BusinessesTab
            businesses={businesses}
            statsByCategory={statsByCategory}
            categories={businessCategories}
            categoryFilter={bizCategoryFilter}
            statusFilter={bizStatusFilter}
            search={bizSearch}
            onCategoryFilterChange={setBizCategoryFilter}
            onStatusFilterChange={setBizStatusFilter}
            onSearchChange={setBizSearch}
            onToggleStatus={async (shopId, nextStatus) => {
              await updateBusinessStatus(creds, shopId, nextStatus);
              await loadAll();
            }}
          />
        ) : null}

        {section === 'categories' ? (
          <CategoriesTab
            categories={businessCategories}
            onSaveCategory={async (input) => {
              await saveBusinessCategory(creds, input);
              await loadAll();
            }}
            onSaveSubcategory={async (input) => {
              await saveBusinessSubcategory(creds, input);
              await loadAll();
            }}
          />
        ) : null}

        {section === 'payments' ? (
          <PaymentsQueueTab
            payments={payments}
            loading={loading}
            statusFilter={paymentStatus}
            methodFilter={paymentMethod}
            search={paymentSearch}
            currency={currency}
            onStatusChange={setPaymentStatus}
            onMethodChange={setPaymentMethod}
            onSearchChange={setPaymentSearch}
            onApprove={async (id) => {
              await approvePayment(creds, id);
              await loadAll();
            }}
            onReject={async (id, reason) => {
              await rejectPayment(creds, id, reason);
              await loadAll();
            }}
          />
        ) : null}

        {section === 'users' ? (
          <UsersTab
            users={users}
            loading={loading}
            search={userSearch}
            statusFilter={userStatus}
            currency={currency}
            onSearchChange={setUserSearch}
            onStatusFilterChange={setUserStatus}
            onToggleActive={async (id, nextActive) => {
              await updateAdminUser(creds, id, { isActive: nextActive });
              await loadAll();
            }}
            onChangeSubscription={async (id, status: LicenseStatus) => {
              await updateAdminUser(creds, id, { subscriptionStatus: status });
              await loadAll();
            }}
          />
        ) : null}

        {section === 'settings' ? (
          <SettingsTab
            creds={creds}
            accounts={accounts}
            settings={settings}
            codes={codes}
            onSaveAccount={async (providerKey, updates) => {
              await updateAdminPaymentAccount(creds, providerKey, updates);
              await loadAll();
            }}
            onSaveSettings={async (updates) => {
              await updateAppSettings(creds, updates);
              await loadAll();
            }}
            onGenerateCodes={async (count, feeAmount, notes) => {
              const created = await generateActivationCodes(creds, { count, feeAmount, notes });
              await loadAll();
              return created;
            }}
          />
        ) : null}
      </main>
    </div>
  );
}
