import { Check, Copy, RefreshCw, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import QRCode from 'qrcode';
import React, { useCallback, useEffect, useState } from 'react';

import {
  disableTwoFactor,
  enableTwoFactor,
  fetchTwoFactorStatus,
  regenerateRecoveryCodes,
  setupTwoFactor,
  type AdminCredentials,
  type TwoFactorSetupPayload,
  type TwoFactorStatus,
} from '../api/adminApi';

interface TwoFactorSettingsCardProps {
  creds: AdminCredentials;
}

export function TwoFactorSettingsCard({ creds }: TwoFactorSettingsCardProps) {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [setupData, setSetupData] = useState<TwoFactorSetupPayload | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const [regenCode, setRegenCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (creds.mode !== 'jwt') return;
    try {
      const res = await fetchTwoFactorStatus(creds);
      setStatus(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load 2FA status.');
    }
  }, [creds]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!setupData?.otpauthUri) {
      setQrDataUrl(null);
      return;
    }
    void QRCode.toDataURL(setupData.otpauthUri, { width: 200, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(null));
  }, [setupData?.otpauthUri]);

  if (creds.mode !== 'jwt') {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-2">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-slate-500" />
          <h2 className="text-base font-bold text-slate-900">
            Admin Two-Factor Authentication (2FA)
          </h2>
        </div>
        <p className="text-xs text-slate-500">
          Sign in with your platform admin email/phone and password to configure 2FA.
        </p>
      </div>
    );
  }

  const handleStartSetup = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const payload = await setupTwoFactor(creds);
      setSetupData(payload);
      setVerifyCode('');
      setRecoveryCodes(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start 2FA setup.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupData) return;
    setError(null);
    setBusy(true);
    try {
      const res = await enableTwoFactor(creds, {
        setupToken: setupData.setupToken,
        code: verifyCode.trim(),
      });
      setSetupData(null);
      setVerifyCode('');
      setRecoveryCodes(res.recoveryCodes);
      setNotice('Two-factor authentication is now enabled for your admin account.');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await regenerateRecoveryCodes(creds, regenCode.trim());
      setRecoveryCodes(res.recoveryCodes);
      setRegenCode('');
      setNotice('Generated new recovery codes. Previous recovery codes are no longer valid.');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not regenerate recovery codes.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await disableTwoFactor(creds, {
        password: disablePassword,
        code: disableCode.trim(),
      });
      setDisablePassword('');
      setDisableCode('');
      setRecoveryCodes(null);
      setNotice('Two-factor authentication has been disabled.');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disable 2FA.');
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (text: string, which: 'secret' | 'recovery') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'secret') {
        setCopiedSecret(true);
        setTimeout(() => setCopiedSecret(false), 2000);
      } else {
        setCopiedRecovery(true);
        setTimeout(() => setCopiedRecovery(false), 2000);
      }
    } catch {
      // Clipboard may be unavailable in some contexts
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {status?.enabled ? (
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-amber-600" />
          )}
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Admin Two-Factor Authentication (2FA)
            </h2>
            <p className="text-xs text-slate-500">
              Protect admin sign-ins with an authenticator app (Google Authenticator, Authy, etc.)
            </p>
          </div>
        </div>

        <span
          className={`px-3 py-1 rounded-full text-xs font-bold ${
            status?.enabled
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-amber-100 text-amber-800'
          }`}>
          {status?.enabled ? '2FA Enabled' : '2FA Disabled'}
        </span>
      </div>

      {notice ? (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm font-medium text-red-700">
          {error}
        </div>
      ) : null}

      {recoveryCodes && recoveryCodes.length > 0 ? (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-amber-900 uppercase">
                Save Your Recovery Codes Now
              </p>
              <p className="text-xs text-amber-800">
                Each code can be used once if you lose access to your authenticator app.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText(recoveryCodes.join('\n'), 'recovery')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer">
              {copiedRecovery ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedRecovery ? 'Copied' : 'Copy All'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {recoveryCodes.map((code) => (
              <code
                key={code}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-mono font-bold text-slate-900 text-center">
                {code}
              </code>
            ))}
          </div>
        </div>
      ) : null}

      {!status?.enabled ? (
        setupData ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row gap-5 items-start">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="2FA QR Code"
                  className="w-40 h-40 rounded-xl border border-slate-200 bg-white p-2 shrink-0"
                />
              ) : null}
              <div className="space-y-3 flex-1 min-w-0">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    1. Scan QR code in your Authenticator App
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Or enter this setup key manually:
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <code className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900 break-all">
                    {setupData.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText(setupData.secret, 'secret')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                    {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedSecret ? 'Copied' : 'Copy Key'}
                  </button>
                </div>

                <form onSubmit={handleEnable} className="space-y-2 pt-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    2. Enter the 6-digit code from your app to activate
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      required
                      pattern="\d{6}"
                      maxLength={6}
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      placeholder="123456"
                      className="w-36 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer">
                      {busy ? 'Activating...' : 'Verify & Activate 2FA'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSetupData(null);
                        setVerifyCode('');
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStartSetup()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer">
              <ShieldCheck className="w-4 h-4" />
              {busy ? 'Preparing...' : 'Enable 2FA (Authenticator App)'}
            </button>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <form
            onSubmit={handleRegenerateCodes}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Recovery Codes</h3>
              <p className="text-xs text-slate-500">
                {status.recoveryCodesRemaining} unused recovery code(s) remaining.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                pattern="\d{6}"
                maxLength={6}
                value={regenCode}
                onChange={(e) => setRegenCode(e.target.value)}
                placeholder="6-digit code"
                className="w-full sm:w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer">
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate
              </button>
            </div>
          </form>

          <form
            onSubmit={handleDisable}
            className="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-red-900">Disable 2FA</h3>
              <p className="text-xs text-red-700">
                Requires your current password and a valid authenticator/recovery code.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                required
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                placeholder="Current password"
                className="w-full sm:flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <input
                type="text"
                required
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder="2FA code"
                className="w-full sm:w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer">
                <ShieldOff className="w-3.5 h-3.5" />
                Disable
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
