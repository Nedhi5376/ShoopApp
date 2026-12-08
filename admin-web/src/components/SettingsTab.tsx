import { KeyRound, Save, Wallet } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import type { AdminCredentials } from '../api/adminApi';
import type {
  ActivationCodeRecord,
  AppSettings,
  ManualPaymentMethod,
  PaymentAccount,
} from '../types';
import { TwoFactorSettingsCard } from './TwoFactorSettingsCard';

interface SettingsTabProps {
  creds: AdminCredentials;
  accounts: PaymentAccount[];
  settings: AppSettings | null;
  codes: ActivationCodeRecord[];
  onSaveAccount: (
    providerKey: ManualPaymentMethod,
    updates: { accountNumber: string; accountName: string; isActive: boolean }
  ) => Promise<void>;
  onSaveSettings: (updates: Partial<AppSettings>) => Promise<void>;
  onGenerateCodes: (count: number, feeAmount: number, notes?: string) => Promise<ActivationCodeRecord[]>;
}

export function SettingsTab({
  creds,
  accounts,
  settings,
  codes,
  onSaveAccount,
  onSaveSettings,
  onGenerateCodes,
}: SettingsTabProps) {
  const [accountDrafts, setAccountDrafts] = useState<
    Record<string, { accountNumber: string; accountName: string; isActive: boolean }>
  >({});
  const [settingsDraft, setSettingsDraft] = useState<AppSettings>({
    subscriptionFee: 200,
    currency: 'ETB',
    trialDays: 30,
    freeUseLimit: 15,
    maxFreeProducts: 50,
    maxFreeCustomers: 25,
    supportPhone: '0924736862',
    supportEmail: 'nadhiijemal503@gmail.com',
    announcementText: '',
  });
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [codeCount, setCodeCount] = useState('5');
  const [codeFeeAmount, setCodeFeeAmount] = useState('200');
  const [codeNotes, setCodeNotes] = useState('');
  const [newlyGenerated, setNewlyGenerated] = useState<ActivationCodeRecord[]>([]);

  useEffect(() => {
    const next: Record<string, { accountNumber: string; accountName: string; isActive: boolean }> =
      {};
    for (const a of accounts) {
      next[a.providerKey] = {
        accountNumber: a.accountNumber,
        accountName: a.accountName,
        isActive: a.isActive,
      };
    }
    setAccountDrafts(next);
  }, [accounts]);

  useEffect(() => {
    if (settings) {
      setSettingsDraft({
        ...settings,
        freeUseLimit: settings.freeUseLimit ?? 15,
        maxFreeProducts: settings.maxFreeProducts ?? 50,
        maxFreeCustomers: settings.maxFreeCustomers ?? 25,
      });
      setCodeFeeAmount(String(settings.subscriptionFee));
    }
  }, [settings]);

  const notify = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2500);
  };

  const handleSaveAcct = async (providerKey: ManualPaymentMethod) => {
    const draft = accountDrafts[providerKey];
    if (!draft) return;
    setSavingKey(providerKey);
    try {
      await onSaveAccount(providerKey, draft);
      notify(`Updated ${providerKey} account details.`);
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveAppSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKey('settings');
    try {
      await onSaveSettings(settingsDraft);
      notify('App subscription & support settings saved.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleGenerate = async () => {
    setSavingKey('codes');
    try {
      const fee = Math.max(0, Number(codeFeeAmount) || settingsDraft.subscriptionFee);
      const created = await onGenerateCodes(
        Math.max(1, Number(codeCount) || 1),
        fee,
        codeNotes.trim() || undefined
      );
      setNewlyGenerated(created);
      setCodeNotes('');
      notify(`Generated ${created.length} activation code(s).`);
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {savedNotice ? (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-800">
          {savedNotice}
        </div>
      ) : null}

      <TwoFactorSettingsCard creds={creds} />

      {/* Official Receiving Payment Accounts */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <Wallet className="w-5 h-5 text-emerald-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Official Payment Accounts (Synced to Mobile Pay Tab)
            </h2>
            <p className="text-xs text-slate-500">
              Changes made here appear immediately in the mobile app&apos;s Step 1 account details.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {accounts.map((acct) => {
            const draft = accountDrafts[acct.providerKey] ?? {
              accountNumber: acct.accountNumber,
              accountName: acct.accountName,
              isActive: acct.isActive,
            };
            return (
              <div
                key={acct.providerKey}
                className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-sm text-slate-900">{acct.displayName}</h3>
                    <p className="text-xs text-slate-500">{acct.accountType}</p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.isActive}
                      onChange={(e) =>
                        setAccountDrafts((prev) => ({
                          ...prev,
                          [acct.providerKey]: { ...draft, isActive: e.target.checked },
                        }))
                      }
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    Active
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Account Number / Phone
                  </label>
                  <input
                    type="text"
                    value={draft.accountNumber}
                    onChange={(e) =>
                      setAccountDrafts((prev) => ({
                        ...prev,
                        [acct.providerKey]: { ...draft, accountNumber: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Account Name
                  </label>
                  <input
                    type="text"
                    value={draft.accountName}
                    onChange={(e) =>
                      setAccountDrafts((prev) => ({
                        ...prev,
                        [acct.providerKey]: { ...draft, accountName: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingKey === acct.providerKey}
                  onClick={() => void handleSaveAcct(acct.providerKey)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                  <Save className="w-3.5 h-3.5" />
                  {savingKey === acct.providerKey ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* App Content & Subscription Settings */}
      <form
        onSubmit={handleSaveAppSettings}
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <h2 className="text-base font-bold text-slate-900">App Subscription &amp; Support Content</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Subscription Fee
            </label>
            <input
              type="number"
              min={0}
              value={settingsDraft.subscriptionFee}
              onChange={(e) =>
                setSettingsDraft((s) => ({ ...s, subscriptionFee: Number(e.target.value) }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Currency</label>
            <input
              type="text"
              value={settingsDraft.currency}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, currency: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Trial Days</label>
            <input
              type="number"
              min={0}
              value={settingsDraft.trialDays}
              onChange={(e) =>
                setSettingsDraft((s) => ({ ...s, trialDays: Number(e.target.value) }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Free Uses Limit
            </label>
            <input
              type="number"
              min={0}
              value={settingsDraft.freeUseLimit}
              onChange={(e) =>
                setSettingsDraft((s) => ({ ...s, freeUseLimit: Number(e.target.value) }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Free Max Products
            </label>
            <input
              type="number"
              min={0}
              value={settingsDraft.maxFreeProducts}
              onChange={(e) =>
                setSettingsDraft((s) => ({ ...s, maxFreeProducts: Number(e.target.value) }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Free Max Customers
            </label>
            <input
              type="number"
              min={0}
              value={settingsDraft.maxFreeCustomers}
              onChange={(e) =>
                setSettingsDraft((s) => ({ ...s, maxFreeCustomers: Number(e.target.value) }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Support Phone
            </label>
            <input
              type="text"
              value={settingsDraft.supportPhone}
              onChange={(e) =>
                setSettingsDraft((s) => ({ ...s, supportPhone: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Support Email
            </label>
            <input
              type="email"
              value={settingsDraft.supportEmail}
              onChange={(e) =>
                setSettingsDraft((s) => ({ ...s, supportEmail: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            App Announcement / Notice
          </label>
          <input
            type="text"
            value={settingsDraft.announcementText}
            onChange={(e) =>
              setSettingsDraft((s) => ({ ...s, announcementText: e.target.value }))
            }
            placeholder="Optional banner message for shopkeepers"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <button
          type="submit"
          disabled={savingKey === 'settings'}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer">
          <Save className="w-4 h-4" />
          {savingKey === 'settings' ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      {/* Activation Code Batch Generator (Existing Endpoint Integration) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-amber-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Activation Codes</h2>
            <p className="text-xs text-slate-500">
              Issue single-use activation codes or inspect previously generated codes ({codes.length} total)
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="number"
            min={1}
            max={100}
            value={codeCount}
            onChange={(e) => setCodeCount(e.target.value)}
            className="w-full sm:w-28 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            placeholder="Count"
          />
          <input
            type="number"
            min={0}
            value={codeFeeAmount}
            onChange={(e) => setCodeFeeAmount(e.target.value)}
            className="w-full sm:w-32 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            placeholder="Fee amount"
          />
          <input
            type="text"
            value={codeNotes}
            onChange={(e) => setCodeNotes(e.target.value)}
            className="w-full sm:flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            placeholder="Batch note (e.g. Telebirr batch)"
          />
          <button
            type="button"
            disabled={savingKey === 'codes'}
            onClick={() => void handleGenerate()}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold whitespace-nowrap cursor-pointer">
            Generate Codes
          </button>
        </div>

        {newlyGenerated.length > 0 ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2">
            <p className="text-xs font-bold text-amber-900 uppercase">
              Newly Generated Codes (copy &amp; save now)
            </p>
            <div className="flex flex-wrap gap-2">
              {newlyGenerated.map((c) => (
                <code
                  key={c.id}
                  className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-mono font-bold text-slate-900">
                  {c.activationCode}
                </code>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
