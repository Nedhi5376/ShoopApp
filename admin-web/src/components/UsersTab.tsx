import { History, Search, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';

import type { AdminUser, LicenseStatus } from '../types';
import { StatusPill } from './OverviewTab';

interface UsersTabProps {
  users: AdminUser[];
  loading: boolean;
  search: string;
  statusFilter: string;
  currency: string;
  onSearchChange: (q: string) => void;
  onStatusFilterChange: (s: string) => void;
  onToggleActive: (userId: string, nextActive: boolean) => Promise<void>;
  onChangeSubscription: (userId: string, status: LicenseStatus) => Promise<void>;
}

export function UsersTab({
  users,
  loading,
  search,
  statusFilter,
  currency,
  onSearchChange,
  onStatusFilterChange,
  onToggleActive,
  onChangeSubscription,
}: UsersTabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [historyUser, setHistoryUser] = useState<AdminUser | null>(null);

  const handleToggle = async (u: AdminUser) => {
    setBusyId(u.id);
    try {
      await onToggleActive(u.id, !u.isActive);
    } finally {
      setBusyId(null);
    }
  };

  const handlePlanChange = async (u: AdminUser, status: LicenseStatus) => {
    setBusyId(u.id);
    try {
      await onChangeSubscription(u.id, status);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search name, phone, email, or shop..."
            className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm w-full focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          className="w-full sm:w-auto rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          <option value="all">All Users</option>
          <option value="paid">Premium Paid</option>
          <option value="trial">Trial</option>
          <option value="free_basic">Free Basic</option>
          <option value="active">Account Active</option>
          <option value="inactive">Deactivated</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading registered users...</div>
        ) : users.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No registered users match your filters.
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-slate-100">
              {users.map((u) => (
                <div key={u.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {u.fullName || u.shops[0]?.name || 'Shop Owner'}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {u.phone || u.email || u.id}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                        u.isActive
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}>
                      {u.isActive ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" /> Active
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5" /> Disabled
                        </>
                      )}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-600">
                      {u.shops.length > 0
                        ? u.shops.map((s) => s.name).join(', ')
                        : 'No shop yet'}
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-slate-900">
                        {u.totalPaid.toLocaleString()} {currency}
                      </span>
                      <span className="text-slate-500"> ({u.paymentCount})</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <select
                      disabled={busyId === u.id}
                      value={u.subscriptionStatus}
                      onChange={(e) =>
                        void handlePlanChange(u, e.target.value as LicenseStatus)
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border cursor-pointer ${
                        u.subscriptionStatus === 'active'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : u.subscriptionStatus === 'trial'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}>
                      <option value="trial">Trial</option>
                      <option value="free_basic">Free Basic</option>
                      <option value="active">Premium Active</option>
                    </select>

                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHistoryUser(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                        <History className="w-3.5 h-3.5" /> History
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void handleToggle(u)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50 ${
                          u.isActive
                            ? 'bg-red-600 hover:bg-red-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}>
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">User &amp; Contact</th>
                    <th className="px-5 py-3.5 font-semibold">Shops</th>
                    <th className="px-5 py-3.5 font-semibold">Subscription</th>
                    <th className="px-5 py-3.5 font-semibold">Total Paid</th>
                    <th className="px-5 py-3.5 font-semibold">Access</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-slate-900">
                          {u.fullName || u.shops[0]?.name || 'Shop Owner'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {u.phone || u.email || u.id}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        {u.shops.length > 0 ? (
                          <div className="space-y-1">
                            {u.shops.map((s) => (
                              <div key={s.id} className="text-xs font-medium text-slate-700">
                                {s.name}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No shop yet</span>
                        )}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <select
                          disabled={busyId === u.id}
                          value={u.subscriptionStatus}
                          onChange={(e) =>
                            void handlePlanChange(u, e.target.value as LicenseStatus)
                          }
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold border cursor-pointer ${
                            u.subscriptionStatus === 'active'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : u.subscriptionStatus === 'trial'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}>
                          <option value="trial">Trial</option>
                          <option value="free_basic">Free Basic</option>
                          <option value="active">Premium Active</option>
                        </select>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {u.totalPaid.toLocaleString()} {currency}
                        </div>
                        <div className="text-xs text-slate-500">{u.paymentCount} submissions</div>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            u.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-red-100 text-red-800'
                          }`}>
                          {u.isActive ? (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5" /> Active
                            </>
                          ) : (
                            <>
                              <ShieldAlert className="w-3.5 h-3.5" /> Disabled
                            </>
                          )}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setHistoryUser(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                            <History className="w-3.5 h-3.5" /> History
                          </button>
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => void handleToggle(u)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50 ${
                              u.isActive
                                ? 'bg-red-600 hover:bg-red-700'
                                : 'bg-emerald-600 hover:bg-emerald-700'
                            }`}>
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* User Payment History Modal */}
      {historyUser ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setHistoryUser(null)}>
          <div
            className="bg-white rounded-2xl max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900">
                  Payment History — {historyUser.fullName || historyUser.phone || historyUser.email}
                </h3>
                <p className="text-xs text-slate-500">
                  Plan: {historyUser.subscriptionStatus} • Total Verified: {historyUser.totalPaid}{' '}
                  {currency}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryUser(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-auto space-y-3">
              {historyUser.payments.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  No manual payment submissions from this user yet.
                </p>
              ) : (
                historyUser.payments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900">
                        {p.paymentMethod} • {p.amountPaid} {currency}
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.transactionNumber ? `Txn: ${p.transactionNumber} • ` : ''}
                        {new Date(p.createdAt).toLocaleString()}
                      </div>
                      {p.adminNote ? (
                        <div className="text-xs text-slate-600 mt-1">Note: {p.adminNote}</div>
                      ) : null}
                    </div>
                    <StatusPill status={p.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
