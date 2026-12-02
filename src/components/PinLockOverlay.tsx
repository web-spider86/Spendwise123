import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, sha256Hex } from '../utils/api';

export const PinLockOverlay: React.FC = () => {
  const { isPinLocked, unlockPin, logout } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  if (!isPinLocked) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setError('');
    try {
      const hash = await sha256Hex(pin);
      const res = await apiFetch<{ valid: boolean }>('/api/settings/verify-pin', {
        method: 'POST',
        body: JSON.stringify({ pin_hash: hash }),
      });
      if (res.valid) {
        setPin('');
        unlockPin();
      } else {
        setError('Incorrect PIN. Please try again.');
      }
    } catch {
      setError('Unable to verify PIN right now.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
      <div className="w-full max-w-sm rounded-2xl sw-card p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl sw-surface-alt flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">SpendWise Locked</h2>
            <p className="text-xs sw-muted">Enter your security PIN to continue</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            maxLength={12}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter PIN"
            autoFocus
            className="w-full rounded-xl border sw-border sw-surface-alt px-4 py-3 text-center text-lg font-mono-num tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-600/40"
          />
          {error && <p className="text-xs text-rose-500 font-medium">{error}</p>}
          <button
            type="submit"
            disabled={checking || !pin}
            className="w-full rounded-xl py-2.5 text-sm font-semibold sw-btn-primary disabled:opacity-50 cursor-pointer"
          >
            {checking ? 'Verifying...' : 'Unlock'}
          </button>
        </form>

        <button
          type="button"
          onClick={logout}
          className="w-full text-xs sw-muted hover:underline cursor-pointer"
        >
          Sign out instead
        </button>
      </div>
    </div>
  );
};
