import React, { useState } from 'react';
import { Download, Lock, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { ThemeCustomizer } from '../components/ThemeCustomizer';
import { useApp } from '../context/AppContext';
import type { UserProfile } from '../types';
import { apiFetch, sha256Hex } from '../utils/api';
import { estimateConversionRate, formatMoney } from '../utils/currencies';

export const SettingsPage: React.FC = () => {
  const { user, accounts, categories, setUser, refreshAll, lockPin, logout, pushToast } = useApp();
  const [name, setName] = useState(user?.name || '');
  const [income, setIncome] = useState(String(user?.monthly_income || 0));
  const [coolingThreshold, setCoolingThreshold] = useState(String(user?.cooling_off_threshold || 50));

  const [selectedCurrency, setSelectedCurrency] = useState(user?.currency || 'PKR');
  const [convertAmounts, setConvertAmounts] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<'cash' | 'bank' | 'wallet' | 'card'>('wallet');
  const [newAccBal, setNewAccBal] = useState('0');

  const [newCatName, setNewCatName] = useState('');
  const [newCatKind, setNewCatKind] = useState<'need' | 'want' | 'saving'>('want');
  const [newCatColor, setNewCatColor] = useState('#0f766e');

  const [pinInput, setPinInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!user) return null;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const rate =
        convertAmounts && selectedCurrency !== user.currency
          ? estimateConversionRate(user.currency, selectedCurrency) || undefined
          : undefined;

      const res = await apiFetch<{ user: UserProfile }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          currency: selectedCurrency,
          monthly_income: Number(income) || 0,
          cooling_off_threshold: Number(coolingThreshold) || 0,
          conversion_rate: rate,
        }),
      });
      setUser(res.user);
      await refreshAll();
      pushToast('Profile & currency updated', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      pushToast('Password updated', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to change password', 'error');
    }
  };

  const togglePlan = async () => {
    const nextPlan = user.plan === 'premium' ? 'free' : 'premium';
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ plan: nextPlan }),
      });
      setUser(res.user);
      pushToast(`Switched to ${nextPlan.toUpperCase()} plan`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not change plan', 'error');
    }
  };

  const savePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.length < 4) {
      pushToast('PIN must be at least 4 digits', 'error');
      return;
    }
    try {
      const hash = await sha256Hex(pinInput);
      const res = await apiFetch<{ user: UserProfile }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ pin_hash: hash }),
      });
      sessionStorage.setItem('sw_pin_unlocked', '1');
      setUser(res.user);
      setPinInput('');
      pushToast('PIN lock enabled', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save PIN', 'error');
    }
  };

  const removePin = async () => {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ pin_hash: null }),
      });
      setUser(res.user);
      pushToast('PIN lock removed', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to remove PIN', 'error');
    }
  };

  const addAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          name: newAccName.trim(),
          type: newAccType,
          balance: Number(newAccBal) || 0,
        }),
      });
      setNewAccName('');
      setNewAccBal('0');
      await refreshAll();
      pushToast('Account added', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not add account', 'error');
    }
  };

  const deleteAccountItem = async (id: number) => {
    try {
      await apiFetch(`/api/accounts/${id}`, { method: 'DELETE' });
      await refreshAll();
      pushToast('Account removed', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Cannot remove account', 'error');
    }
  };

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: newCatName.trim(),
          kind: newCatKind,
          color: newCatColor,
          icon: 'CircleDot',
        }),
      });
      setNewCatName('');
      await refreshAll();
      pushToast('Custom category created', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create category', 'error');
    }
  };

  const exportAllJson = async () => {
    try {
      const dump = await apiFetch<Record<string, unknown>>('/api/settings/export-all');
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `spendwise-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('Full JSON backup downloaded', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  const deleteEntireAccount = async () => {
    try {
      await apiFetch('/api/settings/account', { method: 'DELETE' });
      await logout();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete account', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Theme Customization */}
      <div className="sw-card rounded-2xl p-6 space-y-3">
        <div>
          <h2 className="text-base font-bold">Theme &amp; Creative Studio</h2>
          <p className="text-xs sw-muted">
            Switch between Light, Dark, System Default, or Creative Studio palettes with a custom accent color.
          </p>
        </div>
        <ThemeCustomizer />
      </div>

      {/* Profile & Currency */}
      <form onSubmit={saveProfile} className="sw-card rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold">Profile, Currency &amp; Thresholds</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold sw-muted mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold sw-muted mb-1">
              Monthly Income ({selectedCurrency})
            </label>
            <input
              type="number"
              value={income}
              onChange={(e) => setIncome(e.target.value)}
              className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold sw-muted mb-1">
              24h Cooling-Off Threshold ({selectedCurrency})
            </label>
            <input
              type="number"
              value={coolingThreshold}
              onChange={(e) => setCoolingThreshold(e.target.value)}
              className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold sw-muted">
              Display Currency (Current: {user.currency} · Selected: {selectedCurrency})
            </label>
          </div>
          <CurrencyPicker value={selectedCurrency} onChange={setSelectedCurrency} />
          {selectedCurrency !== user.currency && estimateConversionRate(user.currency, selectedCurrency) && (
            <label className="flex items-center gap-2 text-xs pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={convertAmounts}
                onChange={(e) => setConvertAmounts(e.target.checked)}
                className="accent-teal-600"
              />
              <span>
                Convert existing balances &amp; expenses from {user.currency} to {selectedCurrency} (approx rate ×
                {estimateConversionRate(user.currency, selectedCurrency)})
              </span>
            </label>
          )}
        </div>

        <button type="submit" className="rounded-xl px-5 py-2.5 text-sm font-semibold sw-btn-primary cursor-pointer">
          Save Profile &amp; Currency
        </button>
      </form>

      {/* Accounts Management */}
      <div className="sw-card rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold">Accounts &amp; Wallets</h2>
        <div className="divide-y sw-border">
          {accounts.map((a) => (
            <div key={a.id} className="py-2.5 flex items-center justify-between text-sm">
              <span>
                <strong>{a.name}</strong> · <span className="sw-muted text-xs uppercase">{a.type}</span>
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono-num font-semibold">{formatMoney(a.balance, user.currency)}</span>
                {accounts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteAccountItem(a.id)}
                    className="p-1.5 rounded-lg sw-surface-alt text-rose-500 cursor-pointer"
                    title="Delete account"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={addAccount} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2">
          <input
            type="text"
            required
            value={newAccName}
            onChange={(e) => setNewAccName(e.target.value)}
            placeholder="e.g. JazzCash, Cash, Wise"
            className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          />
          <select
            value={newAccType}
            onChange={(e) => setNewAccType(e.target.value as 'cash' | 'bank' | 'wallet' | 'card')}
            className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          >
            <option value="cash">Cash</option>
            <option value="bank">Bank</option>
            <option value="wallet">Wallet</option>
            <option value="card">Card</option>
          </select>
          <input
            type="number"
            value={newAccBal}
            onChange={(e) => setNewAccBal(e.target.value)}
            placeholder="Balance"
            className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-xl py-2 px-3 text-xs font-semibold sw-btn-primary cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Account
          </button>
        </form>
      </div>

      {/* Custom Categories */}
      <div className="sw-card rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold">Custom Categories</h2>
        <form onSubmit={addCategory} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            required
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="e.g. Charity / Zakat"
            className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          />
          <select
            value={newCatKind}
            onChange={(e) => setNewCatKind(e.target.value as 'need' | 'want' | 'saving')}
            className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          >
            <option value="need">Need</option>
            <option value="want">Want</option>
            <option value="saving">Saving</option>
          </select>
          <input
            type="color"
            value={newCatColor}
            onChange={(e) => setNewCatColor(e.target.value)}
            className="w-full h-10 rounded-xl border sw-border sw-surface-alt p-1 cursor-pointer"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-xl py-2 px-3 text-xs font-semibold sw-btn-primary cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Category
          </button>
        </form>
        <div className="flex flex-wrap gap-2 text-xs">
          {categories.filter((c) => c.user_id !== null).map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg sw-surface-alt">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
              {c.name} ({c.kind})
            </span>
          ))}
        </div>
      </div>

      {/* Password, PIN Lock & Dev Plan Switch */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <form onSubmit={changePassword} className="sw-card rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-bold">Change Password</h2>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (6+ chars)"
            className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary cursor-pointer">
            Update Password
          </button>
        </form>

        <div className="sw-card rounded-2xl p-6 space-y-4">
          <div className="space-y-2">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Lock className="w-4 h-4" /> App PIN Lock
            </h2>
            {user.has_pin ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={lockPin}
                  className="rounded-xl px-3.5 py-2 text-xs font-semibold sw-btn-primary cursor-pointer"
                >
                  Lock Now
                </button>
                <button
                  type="button"
                  onClick={removePin}
                  className="rounded-xl border sw-border px-3.5 py-2 text-xs font-semibold text-rose-500 cursor-pointer"
                >
                  Remove PIN
                </button>
              </div>
            ) : (
              <form onSubmit={savePin} className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="4–8 digit PIN"
                  className="flex-1 rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
                />
                <button type="submit" className="rounded-xl px-3.5 py-2 text-xs font-semibold sw-btn-primary cursor-pointer">
                  Set PIN
                </button>
              </form>
            )}
          </div>

          <div className="pt-3 border-t sw-border flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold">Plan Mode (Dev Testing)</div>
              <div className="text-xs sw-muted">
                Currently: <strong className="uppercase">{user.plan}</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={togglePlan}
              className="rounded-xl border sw-border sw-surface-alt px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              Switch to {user.plan === 'premium' ? 'Free' : 'Premium'}
            </button>
          </div>
        </div>
      </div>

      {/* Privacy: Export & Delete Account */}
      <div className="sw-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold">Your Data &amp; Privacy</h2>
          <p className="text-xs sw-muted">
            Zero third-party analytics. Export all your records as JSON or permanently delete your account.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportAllJson}
            className="inline-flex items-center gap-1.5 rounded-xl border sw-border sw-surface-alt px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export All My Data
          </button>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 px-3.5 py-2 text-xs font-semibold text-rose-500 cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Delete My Account
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={deleteEntireAccount}
                className="rounded-xl bg-rose-600 text-white px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                Confirm Delete Forever
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-xl border sw-border px-3 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
