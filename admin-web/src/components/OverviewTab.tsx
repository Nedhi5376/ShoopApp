import { ArrowRight, Banknote, Clock, Download, UserCheck, Users } from 'lucide-react';

import type { AdminStats, PaymentSubmission } from '../types';

interface OverviewTabProps {
  stats: AdminStats | null;
  loading: boolean;
  onOpenQueue: (status?: 'pending' | 'approved' | 'rejected') => void;
}

export function OverviewTab({ stats, loading, onOpenQueue }: OverviewTabProps) {
  if (loading && !stats) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 animate-pulse">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-32 rounded-2xl bg-white border border-slate-200" />
        ))}
      </div>
    );
  }

  const currency = stats?.currency ?? 'ETB';
  const kpis = [
    {
      label: 'Pending Payments',
      value: String(stats?.pendingVerifications ?? 0),
      sub: 'Awaiting manual verification',
      icon: Clock,
      iconBg: 'bg-amber-100 text-amber-700',
      onClick: () => onOpenQueue('pending'),
    },
    {
      label: 'Approved Revenue',
      value: `${(stats?.totalRevenue ?? 0).toLocaleString()} ${currency}`,
      sub: `${stats?.approvedPaymentsCount ?? 0} verified payments`,
      icon: Banknote,
      iconBg: 'bg-emerald-100 text-emerald-700',
      onClick: () => onOpenQueue('approved'),
    },
    {
      label: 'Total Users',
      value: String(stats?.totalUsers ?? 0),
      sub: `${stats?.totalShops ?? 0} registered shops`,
      icon: Users,
      iconBg: 'bg-sky-100 text-sky-700',
    },
    {
      label: 'Active Paid Users',
      value: String(stats?.activePaidUsers ?? 0),
      sub: `${stats?.activeUsers ?? 0} active accounts`,
      icon: UserCheck,
      iconBg: 'bg-violet-100 text-violet-700',
    },
    {
      label: 'Total App Installs',
      value: String(stats?.totalInstalls ?? 0),
      sub: 'Unique APK / device installs',
      icon: Download,
      iconBg: 'bg-teal-100 text-teal-700',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              onClick={kpi.onClick}
              className={`bg-white rounded-2xl border border-slate-200 p-5 shadow-xs ${
                kpi.onClick ? 'cursor-pointer hover:border-slate-300 transition' : ''
              }`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-500">{kpi.label}</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 break-words">{kpi.value}</p>
                </div>
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${kpi.iconBg}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-3">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Recent Payment Activity</h2>
            <p className="text-xs text-slate-500">Latest manual payment verifications submitted by shopkeepers</p>
          </div>
          <button
            type="button"
            onClick={() => onOpenQueue('pending')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800 shrink-0 cursor-pointer">
            Review Queue <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {!stats?.recentPayments?.length ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No payment submissions recorded yet.
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-slate-100">
              {stats.recentPayments.map((p: PaymentSubmission) => (
                <div key={p.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{p.fullName}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {p.userPhone || p.userEmail || p.shopName || p.userId}
                      </div>
                    </div>
                    <StatusPill status={p.status} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-medium text-slate-700">{p.paymentMethod}</span>
                    <span className="font-bold text-sm text-slate-900">
                      {p.amountPaid.toLocaleString()} {currency}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="truncate">
                      {p.transactionNumber || (p.receiptImageUrl ? 'Receipt Screenshot' : '-')}
                    </span>
                    <span className="shrink-0">{new Date(p.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 font-semibold">User</th>
                    <th className="px-6 py-3 font-semibold">Method</th>
                    <th className="px-6 py-3 font-semibold">Amount</th>
                    <th className="px-6 py-3 font-semibold">Reference / Proof</th>
                    <th className="px-6 py-3 font-semibold">Status</th>
                    <th className="px-6 py-3 font-semibold">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.recentPayments.map((p: PaymentSubmission) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3.5">
                        <div className="font-semibold text-slate-900">{p.fullName}</div>
                        <div className="text-xs text-slate-500">
                          {p.userPhone || p.userEmail || p.shopName || p.userId}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 font-medium text-slate-700 whitespace-nowrap">
                        {p.paymentMethod}
                      </td>
                      <td className="px-6 py-3.5 font-bold text-slate-900 whitespace-nowrap">
                        {p.amountPaid.toLocaleString()} {currency}
                      </td>
                      <td className="px-6 py-3.5 text-slate-600">
                        {p.transactionNumber || (p.receiptImageUrl ? 'Receipt Screenshot' : '-')}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <StatusPill status={p.status} />
                      </td>
                      <td className="px-6 py-3.5 text-slate-500 text-xs whitespace-nowrap">
                        {new Date(p.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function StatusPill({ status }: { status: 'pending' | 'approved' | 'rejected' }) {
  const styles =
    status === 'approved'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : status === 'rejected'
        ? 'bg-red-100 text-red-800 border-red-200'
        : 'bg-amber-100 text-amber-800 border-amber-200';

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize ${styles}`}>
      {status}
    </span>
  );
}
