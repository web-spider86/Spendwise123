import React, { useState } from 'react';
import { ArrowRight, PiggyBank, Sparkles } from 'lucide-react';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { ThemeCustomizer } from '../components/ThemeCustomizer';
import { useApp } from '../context/AppContext';
import type { UserProfile } from '../types';
import { apiFetch } from '../utils/api';

export const AuthPage: React.FC = () => {
  const { refreshAll, pushToast } = useApp();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [currency, setCurrency] = useState('PKR');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fillDemo = () => {
    setMode('login');
    setEmail('demo@spendwise.local');
    setPassword('demo1234');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await apiFetch<{ user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
      } else {
        await apiFetch<{ user: UserProfile }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, currency }),
        });
      }
      await refreshAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      setError(msg);
      pushToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left Value Proposition & Theme Switcher */}
        <div className="sw-card rounded-3xl p-7 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl sw-btn-primary flex items-center justify-center">
                <PiggyBank className="w-5 h-5" />
              </span>
              <span className="text-xl font-extrabold tracking-tight">SpendWise</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight text-balance">
              Spot spending leaks and keep more every month.
            </h1>
            <p className="text-sm sw-muted leading-relaxed">
              Built for Pakistan (PKR) and international households in 160+ currencies. Track cash, bank,
              and wallet spending, uncover silent subscriptions, simulate goal timelines, and discuss choices
              with your AI financial advisor.
            </p>
          </div>

          <div className="space-y-3 pt-4 border-t sw-border">
            <div className="text-xs font-semibold sw-muted">Choose your workspace theme</div>
            <ThemeCustomizer compact />
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="sw-card rounded-3xl p-7 sm:p-8 flex flex-col justify-center space-y-5">
          <div className="flex items-center gap-1 p-1 sw-surface-alt rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'login' ? 'sw-card shadow-xs' : 'sw-muted'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'signup' ? 'sw-card shadow-xs' : 'sw-muted'
              }`}
            >
              Create Account
            </button>
          </div>

          {mode === 'login' && (
            <button
              type="button"
              onClick={fillDemo}
              className="w-full flex items-center justify-center gap-2 rounded-xl border sw-border sw-surface-alt py-2.5 px-4 text-xs font-semibold hover:opacity-85 transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              Fill Demo Account (demo@spendwise.local / demo1234)
            </button>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ayesha Khan"
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold sw-muted mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border sw-border sw-surface-alt px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold sw-muted mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border sw-border sw-surface-alt px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1.5">
                  Preferred Currency ({currency})
                </label>
                <CurrencyPicker value={currency} onChange={setCurrency} compact />
              </div>
            )}

            {error && <p className="text-xs text-rose-500 font-medium">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold sw-btn-primary disabled:opacity-50 transition cursor-pointer"
            >
              <span>{submitting ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
