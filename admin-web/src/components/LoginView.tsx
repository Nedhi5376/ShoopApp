import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';

import {
  loginWithAdminCredentials,
  loginWithAdminKey,
  registerAdminAccount,
  type AdminCredentials,
} from '../api/adminApi';

interface LoginViewProps {
  onSuccess: (creds: AdminCredentials) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [authTab, setAuthTab] = useState<'credentials' | 'key' | 'register'>('credentials');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [adminKey, setAdminKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let creds: AdminCredentials;
      if (authTab === 'key') {
        creds = await loginWithAdminKey(adminKey);
      } else if (authTab === 'register') {
        creds = await registerAdminAccount({
          identifier,
          password,
          fullName,
          adminKey,
        });
      } else {
        creds = await loginWithAdminCredentials({ identifier, password });
      }
      onSuccess(creds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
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
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuthTab('credentials');
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                authTab === 'credentials'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}>
              Admin Login
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuthTab('key');
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                authTab === 'key'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}>
              Admin Key
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuthTab('register');
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                authTab === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}>
              Setup Admin
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {authTab !== 'key' ? (
              <>
                {authTab === 'register' ? (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nadhii Jemal Abdulla"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                ) : null}

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Email or Phone
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="admin@digitalshopbook.et or 0924736862"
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
              </>
            ) : null}

            {authTab === 'key' || authTab === 'register' ? (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Platform Admin API Key
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={adminKey}
                    onChange={(e) => setAdminKey(e.target.value)}
                    placeholder="dsb-platform-admin-dev-key"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            ) : null}

            {error ? (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700 font-medium">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition cursor-pointer">
              {loading
                ? 'Authenticating...'
                : authTab === 'register'
                  ? 'Create Admin Account'
                  : 'Sign In to Dashboard'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
