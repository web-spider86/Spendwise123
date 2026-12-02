import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { ThemeCustomizer } from '../components/ThemeCustomizer';
import { useApp } from '../context/AppContext';
import type { UserProfile } from '../types';
import { apiFetch } from '../utils/api';

export const OnboardingPage: React.FC = () => {
  const { user, categories, accounts, setUser, refreshAll, pushToast } = useApp();
  const [step, setStep] = useState(1);
  const [currency, setCurrency] = useState(user?.currency || 'PKR');
  const [income, setIncome] = useState(user?.monthly_income ? String(user.monthly_income) : '150000');
  const [cashBalance, setCashBalance] = useState('15000');
  const [budgetCategoryId, setBudgetCategoryId] = useState<number>(
    categories.find((c) => c.name === 'Food Delivery')?.id || categories[0]?.id || 1
  );
  const [budgetLimit, setBudgetLimit] = useState('12000');
  const [saving, setSaving] = useState(false);

  const finishOnboarding = async () => {
    setSaving(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          currency,
          monthly_income: Number(income) || 0,
          cooling_off_threshold: currency === 'PKR' ? 5000 : 50,
          onboarding_completed: true,
        }),
      });

      if (accounts[0]) {
        await apiFetch(`/api/accounts/${accounts[0].id}`, {
          method: 'PATCH',
          body: JSON.stringify({ balance: Number(cashBalance) || 0 }),
        });
      }

      if (budgetCategoryId && Number(budgetLimit) > 0) {
        await apiFetch('/api/budgets', {
          method: 'PUT',
          body: JSON.stringify({
            category_id: budgetCategoryId,
            monthly_limit: Number(budgetLimit),
          }),
        });
      }

      setUser(res.user);
      await refreshAll();
      pushToast('Setup complete! Welcome to SpendWise.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save setup', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-xl sw-card rounded-3xl p-7 sm:p-8 space-y-6">
        <div className="flex items-center justify-between text-xs sw-muted font-semibold">
          <span>Quick Setup</span>
          <span className="font-mono-num">Step {step} of 3</span>
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold">Choose your currency & theme</h2>
            <p className="text-sm sw-muted">
              Select PKR or any international currency, plus Light, Dark, or Creative studio theme.
            </p>
            <CurrencyPicker value={currency} onChange={setCurrency} />
            <div className="pt-2">
              <div className="text-xs font-semibold sw-muted mb-2">Appearance</div>
              <ThemeCustomizer compact />
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold sw-btn-primary cursor-pointer"
            >
              Continue <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold">Monthly income & starting cash</h2>
            <p className="text-sm sw-muted">
              This helps predict when you will reach savings goals and project budget surplus.
            </p>
            <div>
              <label className="block text-xs font-semibold sw-muted mb-1">
                Monthly Take-Home Income ({currency})
              </label>
              <input
                type="number"
                value={income}
                onChange={(e) => setIncome(e.target.value)}
                className="w-full rounded-xl border sw-border sw-surface-alt px-4 py-3 text-lg font-mono-num font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold sw-muted mb-1">
                Starting Cash Pocket Balance ({currency})
              </label>
              <input
                type="number"
                value={cashBalance}
                onChange={(e) => setCashBalance(e.target.value)}
                className="w-full rounded-xl border sw-border sw-surface-alt px-4 py-3 text-lg font-mono-num font-bold"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-3 rounded-xl border sw-border sw-surface-alt text-sm font-semibold cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold sw-btn-primary cursor-pointer"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold">Set your first monthly budget</h2>
            <p className="text-sm sw-muted">
              Pick one category you want to watch closely. SpendWise will alert you at 80% and 100%.
            </p>
            <div>
              <label className="block text-xs font-semibold sw-muted mb-1">Category</label>
              <select
                value={budgetCategoryId}
                onChange={(e) => setBudgetCategoryId(Number(e.target.value))}
                className="w-full rounded-xl border sw-border sw-surface-alt px-3.5 py-2.5 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.kind})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold sw-muted mb-1">
                Monthly Limit ({currency})
              </label>
              <input
                type="number"
                value={budgetLimit}
                onChange={(e) => setBudgetLimit(e.target.value)}
                className="w-full rounded-xl border sw-border sw-surface-alt px-4 py-3 text-lg font-mono-num font-bold"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-3 rounded-xl border sw-border sw-surface-alt text-sm font-semibold cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={finishOnboarding}
                className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold sw-btn-primary cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {saving ? 'Saving...' : 'Finish & Open Dashboard'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
