import type { AdminBusinessSummary, BusinessCategoryRecord, CategoryRegistrationStat } from '../types';

interface BusinessesTabProps {
  businesses: AdminBusinessSummary[];
  statsByCategory: CategoryRegistrationStat[];
  categories: BusinessCategoryRecord[];
  categoryFilter: string;
  statusFilter: 'all' | 'active' | 'suspended';
  search: string;
  onCategoryFilterChange: (key: string) => void;
  onStatusFilterChange: (status: 'all' | 'active' | 'suspended') => void;
  onSearchChange: (q: string) => void;
  onToggleStatus: (shopId: string, nextStatus: 'active' | 'suspended') => Promise<void>;
}

export function BusinessesTab({
  businesses,
  statsByCategory,
  categories,
  categoryFilter,
  statusFilter,
  search,
  onCategoryFilterChange,
  onStatusFilterChange,
  onSearchChange,
  onToggleStatus,
}: BusinessesTabProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        {statsByCategory.map((stat) => (
          <div
            key={stat.categoryId}
            className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
            <div className="text-xs font-medium text-slate-500 truncate">{stat.categoryName}</div>
            <div className="text-2xl font-bold text-slate-900">{stat.totalBusinesses}</div>
            <div className="text-xs text-slate-500">
              <span className="text-emerald-600 font-medium">{stat.activeBusinesses} active</span>
              {' • '}
              <span className="text-red-600 font-medium">{stat.suspendedBusinesses} suspended</span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:items-center">
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search business name, owner, phone..."
          className="w-full sm:flex-1 sm:min-w-[200px] rounded-xl border border-slate-200 px-3 py-2 text-sm"
        />
        <select
          value={categoryFilter}
          onChange={(e) => onCategoryFilterChange(e.target.value)}
          className="w-full sm:w-auto rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.key}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value as 'all' | 'active' | 'suspended')}
          className="w-full sm:w-auto rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-slate-100">
          {businesses.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-400">
              No businesses found.
            </div>
          ) : (
            businesses.map((b) => (
              <div key={b.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{b.name}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {b.ownerName} {b.phone ? `• ${b.phone}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                      b.status === 'active'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-red-100 text-red-700'
                    }`}>
                    {b.status}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="text-slate-700">
                    <span className="font-medium">{b.businessCategoryName ?? b.businessType}</span>
                    {b.businessSubcategoryName ? (
                      <span className="text-slate-500"> • {b.businessSubcategoryName}</span>
                    ) : null}
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 shrink-0">
                    {b.licenseStatus}
                  </span>
                </div>
                <div className="flex justify-end">
                  <button
                    onClick={() =>
                      void onToggleStatus(b.id, b.status === 'active' ? 'suspended' : 'active')
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                      b.status === 'active'
                        ? 'border-red-200 text-red-700 hover:bg-red-50'
                        : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    }`}>
                    {b.status === 'active' ? 'Suspend' : 'Activate'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Category / Subcategory</th>
                <th className="px-4 py-3">License</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {businesses.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{b.name}</div>
                    <div className="text-xs text-slate-500">
                      {b.ownerName} {b.phone ? `• ${b.phone}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">
                      {b.businessCategoryName ?? b.businessType}
                    </div>
                    {b.businessSubcategoryName ? (
                      <div className="text-xs text-slate-500">{b.businessSubcategoryName}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                      {b.licenseStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        b.status === 'active'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-red-100 text-red-700'
                      }`}>
                      {b.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      onClick={() =>
                        void onToggleStatus(b.id, b.status === 'active' ? 'suspended' : 'active')
                      }
                      className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                        b.status === 'active'
                          ? 'border-red-200 text-red-700 hover:bg-red-50'
                          : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                      }`}>
                      {b.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
              {businesses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No businesses found.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
