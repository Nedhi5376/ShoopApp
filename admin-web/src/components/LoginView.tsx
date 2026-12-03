import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';

import {
  loginWithAdminCredentials,
  verifyAdminTwoFactorLogin,
  type AdminCredentials,
} from '../api/adminApi';

interface LoginViewProps {
  onSuccess: (creds: AdminCredentials) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<{
    twoFactorToken: string;
    label: string;
  } | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await loginWithAdminCredentials({ identifier, password });
      if (result.status === 'requires_2fa') {
        setTwoFactorChallenge({
          twoFactorToken: result.twoFactorToken,
          label: result.label,
        });
        setTwoFactorCode('');
        return;
      }
      onSuccess(result.credentials);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorChallenge) return;
    setError(null);
    setLoading(true);
    try {
      const creds = await verifyAdminTwoFactorLogin({
        twoFactorToken: twoFactorChallenge.twoFactorToken,
        code: twoFactorCode,
      });
      onSuccess(creds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleBackToLogin = () => {
    setTwoFactorChallenge(null);
    setTwoFactorCode('');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
        <div className="bg-emerald-600 px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Digital Shop Book</h1>
              <p className="text-emerald-100 text-sm">Platform Owner &amp; Payment Admin</p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {twoFactorChallenge ? (
            <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
                <p className="text-xs font-semibold text-emerald-900">
                  Two-Factor Authentication Required
                </p>
                <p className="text-xs text-emerald-700 mt-0.5 truncate">
                  Signing in as {twoFactorChallenge.label}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Authenticator or Recovery Code
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    autoFocus
                    autoComplete="one-time-code"
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value)}
                    placeholder="123456 or ABCD-1234"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  Enter the 6-digit code from your authenticator app or an 8-character recovery code.
                </p>
              </div>

              {error ? (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700 font-medium">
                  {error}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition cursor-pointer">
                {loading ? 'Verifying...' : 'Verify & Sign In'}
              </button>

              <button
                type="button"
                onClick={handleBackToLogin}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold py-2 text-sm transition cursor-pointer">
                <ArrowLeft className="w-4 h-4" />
                Back to Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Email or Phone
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="nadhiijemal503@gmail.com"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {error ? (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700 font-medium">
                  {error}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition cursor-pointer">
                {loading ? 'Authenticating...' : 'Sign In to Dashboard'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
