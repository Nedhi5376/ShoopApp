import { Check, Eye, Search, X } from 'lucide-react';
import { useState } from 'react';

import { resolveReceiptUrl } from '../api/adminApi';
import type { ManualPaymentMethod, PaymentSubmission, PaymentSubmissionStatus } from '../types';
import { StatusPill } from './OverviewTab';

interface PaymentsQueueTabProps {
  payments: PaymentSubmission[];
  loading: boolean;
  statusFilter: PaymentSubmissionStatus;
  methodFilter: ManualPaymentMethod | 'all';
  search: string;
  currency: string;
  onStatusChange: (status: PaymentSubmissionStatus) => void;
  onMethodChange: (method: ManualPaymentMethod | 'all') => void;
  onSearchChange: (q: string) => void;
  onApprove: (paymentId: string) => Promise<void>;
  onReject: (paymentId: string, reason: string) => Promise<void>;
}

const PROVIDERS: Array<ManualPaymentMethod | 'all'> = ['all', 'Telebirr', 'CBE', 'E-Birr', 'Coopebirr'];

export function PaymentsQueueTab({
  payments,
  loading,
  statusFilter,
  methodFilter,
  search,
  currency,
  onStatusChange,
  onMethodChange,
  onSearchChange,
  onApprove,
  onReject,
}: PaymentsQueueTabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<PaymentSubmission | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentSubmission | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const handleApproveClick = async (id: string) => {
    setBusyId(id);
    try {
      await onApprove(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await onReject(rejectTarget.id, rejectReason.trim() || 'Could not verify transaction.');
      setRejectTarget(null);
      setRejectReason('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Status Tabs + Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="inline-flex max-w-full overflow-x-auto bg-slate-100 p-1 rounded-xl self-start">
          {(['pending', 'approved', 'rejected'] as PaymentSubmissionStatus[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => onStatusChange(tab)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold capitalize whitespace-nowrap transition cursor-pointer ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}>
              {tab}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search name, phone, txn ID..."
              className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <select
            value={methodFilter}
            onChange={(e) => onMethodChange(e.target.value as ManualPaymentMethod | 'all')}
            className="w-full sm:w-auto rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p === 'all' ? 'All Methods' : p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Payments List / Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading payment submissions...</div>
        ) : payments.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No {statusFilter} payment submissions match your filters.
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-slate-100">
              {payments.map((p) => {
                const receiptSrc = resolveReceiptUrl(p.receiptImageUrl);
                return (
                  <div key={p.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{p.fullName}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {p.userPhone || p.userEmail || 'No contact'}
                          {p.shopName ? ` • ${p.shopName}` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-slate-900">
                          {p.amountPaid.toLocaleString()} {currency}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {new Date(p.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-semibold">
                          {p.paymentMethod}
                        </span>
                        <span className="text-slate-500">
                          {p.verificationMethod === 'screenshot' ? 'Screenshot' : 'Txn Info'}
                        </span>
                      </div>
                      {p.transactionNumber ? (
                        <span className="font-mono text-slate-700 break-all">
                          {p.transactionNumber}
                        </span>
                      ) : null}
                    </div>

                    {p.adminNote ? (
                      <div className="text-xs text-red-600">Note: {p.adminNote}</div>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div>
                        {receiptSrc ? (
                          <button
                            type="button"
                            onClick={() => setReceiptPreview(p)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                            <Eye className="w-3.5 h-3.5" /> View Receipt
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">No image</span>
                        )}
                      </div>

                      {p.status === 'pending' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => void handleApproveClick(p.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => {
                              setRejectTarget(p);
                              setRejectReason('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">
                            <X className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      ) : (
                        <StatusPill status={p.status} />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">User Name</th>
                    <th className="px-5 py-3.5 font-semibold">Payment Method</th>
                    <th className="px-5 py-3.5 font-semibold">Amount ({currency})</th>
                    <th className="px-5 py-3.5 font-semibold">Transaction Number</th>
                    <th className="px-5 py-3.5 font-semibold">Submitted</th>
                    <th className="px-5 py-3.5 font-semibold">Receipt</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => {
                    const receiptSrc = resolveReceiptUrl(p.receiptImageUrl);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-4">
                          <div className="font-semibold text-slate-900">{p.fullName}</div>
                          <div className="text-xs text-slate-500">
                            {p.userPhone || p.userEmail || 'No contact'}
                            {p.shopName ? ` • ${p.shopName}` : ''}
                          </div>
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap">
                          <span className="inline-flex px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold">
                            {p.paymentMethod}
                          </span>
                          <div className="text-xs text-slate-400 mt-1">
                            {p.verificationMethod === 'screenshot' ? 'Screenshot' : 'Txn Info'}
                          </div>
                        </td>
                        <td className="px-5 py-4 font-bold text-slate-900 whitespace-nowrap">
                          {p.amountPaid.toLocaleString()} {currency}
                        </td>
                        <td className="px-5 py-4 font-mono text-xs text-slate-700">
                          {p.transactionNumber || '—'}
                          {p.adminNote ? (
                            <div className="font-sans text-xs text-red-600 mt-1">
                              Note: {p.adminNote}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-500 whitespace-nowrap">
                          {new Date(p.createdAt).toLocaleString()}
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap">
                          {receiptSrc ? (
                            <button
                              type="button"
                              onClick={() => setReceiptPreview(p)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                              <Eye className="w-3.5 h-3.5" /> View Receipt
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">No image</span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          {p.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => void handleApproveClick(p.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">
                                <Check className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => {
                                  setRejectTarget(p);
                                  setRejectReason('');
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">
                                <X className="w-3.5 h-3.5" /> Reject
                              </button>
                            </div>
                          ) : (
                            <StatusPill status={p.status} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* View Receipt Full Resolution Modal */}
      {receiptPreview ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setReceiptPreview(null)}>
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900">
                  Receipt Screenshot — {receiptPreview.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  {receiptPreview.paymentMethod} • {receiptPreview.amountPaid} {currency}
                  {receiptPreview.transactionNumber ? ` • Ref: ${receiptPreview.transactionNumber}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptPreview(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 overflow-auto flex-1 flex items-center justify-center">
              <img
                src={resolveReceiptUrl(receiptPreview.receiptImageUrl) ?? ''}
                alt="Payment receipt"
                className="max-h-[68vh] w-auto rounded-lg object-contain shadow-sm"
              />
            </div>
            {receiptPreview.status === 'pending' ? (
              <div className="px-5 py-3.5 border-t border-slate-200 flex flex-wrap justify-end gap-2 bg-white">
                <button
                  type="button"
                  onClick={() => {
                    const target = receiptPreview;
                    setReceiptPreview(null);
                    setRejectTarget(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer">
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = receiptPreview.id;
                    setReceiptPreview(null);
                    void handleApproveClick(id);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer">
                  Approve &amp; Activate
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Reject Reason Modal */}
      {rejectTarget ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}>
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-slate-900">Reject Payment Submission</h3>
            <p className="text-sm text-slate-600">
              Provide an optional reason for rejecting{' '}
              <span className="font-semibold text-slate-900">{rejectTarget.fullName}</span>&apos;s
              payment of {rejectTarget.amountPaid} {currency}:
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Transaction reference not found or blurry screenshot"
              className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={() => void handleConfirmReject()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer">
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
