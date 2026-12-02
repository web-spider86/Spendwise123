import React from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { UserProfile } from '../types';
import { apiFetch } from '../utils/api';

interface PremiumGateProps {
  featureName: string;
  description: string;
  children: React.ReactNode;
}

export const PremiumGate: React.FC<PremiumGateProps> = ({ featureName, description, children }) => {
  const { user, setUser, pushToast } = useApp();

  if (!user || user.plan === 'premium') {
    return <>{children}</>;
  }

  const enablePremiumTest = async () => {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ plan: 'premium' }),
      });
      setUser(res.user);
      pushToast('Premium unlocked for testing', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to switch plan', 'error');
    }
  };

  return (
    <div className="sw-card rounded-2xl p-8 max-w-xl mx-auto my-8 text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl sw-surface-alt mx-auto flex items-center justify-center">
        <Lock className="w-5 h-5" />
      </div>
      <h2 className="text-xl font-bold">{featureName} is a SpendWise Premium Feature</h2>
      <p className="text-sm sw-muted leading-relaxed">{description}</p>
      <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
        <button
          type="button"
          onClick={enablePremiumTest}
          className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold sw-btn-primary cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          Enable Premium (Test Mode)
        </button>
      </div>
      <p className="text-xs sw-muted">You can also toggle Free / Premium anytime in Settings.</p>
    </div>
  );
};
