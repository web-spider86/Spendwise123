import React, { useEffect, useState } from 'react';
import { Plus, Target, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { GoalItem } from '../types';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/currencies';

export const GoalsPage: React.FC = () => {
  const { user, dataVersion, notifyDataChanged, pushToast } = useApp();
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [name, setName] = useState('');
  const [targetAmt, setTargetAmt] = useState('');
  const [savedAmt, setSavedAmt] = useState('0');
  const [targetDate, setTargetDate] = useState(
    new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10)
  );
  const [contribInputs, setContribInputs] = useState<Record<number, string>>({});

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ goals: GoalItem[] }>('/api/goals');
        if (active) setGoals(res.goals);
      } catch (err) {
        if (active) pushToast(err instanceof Error ? err.message : 'Failed to load goals', 'error');
      }
    })();
    return () => {
      active = false;
    };
  }, [dataVersion, pushToast]);

  const currency = user?.currency || 'PKR';

  const createGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/goals', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          target_amount: Number(targetAmt),
          saved_amount: Number(savedAmt) || 0,
          target_date: targetDate,
        }),
      });
      setName('');
      setTargetAmt('');
      setSavedAmt('0');
      notifyDataChanged();
      pushToast('Savings goal created!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create goal', 'error');
    }
  };

  const contribute = async (goalId: number) => {
    const val = Number(contribInputs[goalId]);
    if (!val || val <= 0) return;
    try {
      await apiFetch(`/api/goals/${goalId}/contribute`, {
        method: 'POST',
        body: JSON.stringify({ amount: val }),
      });
      setContribInputs((prev) => ({ ...prev, [goalId]: '' }));
      notifyDataChanged();
      pushToast(`Added ${formatMoney(val, currency)} to goal`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Contribution failed', 'error');
    }
  };

  const deleteGoal = async (goalId: number) => {
    try {
      await apiFetch(`/api/goals/${goalId}`, { method: 'DELETE' });
      notifyDataChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete goal', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={createGoal} className="sw-card rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="block text-xs font-semibold sw-muted mb-1">Goal Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Emergency Fund, Umrah, Laptop"
            className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold sw-muted mb-1">Target ({currency})</label>
          <input
            type="number"
            required
            min="1"
            value={targetAmt}
            onChange={(e) => setTargetAmt(e.target.value)}
            placeholder="100000"
            className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold sw-muted mb-1">Target Date</label>
          <input
            type="date"
            required
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-4 text-sm font-semibold sw-btn-primary cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Goal
        </button>
      </form>

      {goals.length === 0 ? (
        <div className="sw-card rounded-2xl p-10 text-center space-y-2">
          <Target className="w-8 h-8 sw-muted mx-auto" />
          <p className="text-sm sw-muted">Create your first savings goal and link cuts from Insights to reach it faster.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {goals.map((g) => {
            const pct = g.target_amount > 0 ? Math.min(100, Math.round((g.saved_amount / g.target_amount) * 100)) : 0;
            return (
              <div key={g.id} className="sw-card rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold">{g.name}</h3>
                    <div className="text-xs sw-muted font-mono-num">
                      Target date: {g.target_date}
                      {g.predicted_completion_date ? ` · Predicted: ${g.predicted_completion_date}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteGoal(g.id)}
                    aria-label="Delete goal"
                    className="p-1.5 rounded-lg sw-surface-alt text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm font-mono-num">
                    <span className="font-bold">{formatMoney(g.saved_amount, currency)}</span>
                    <span className="sw-muted">of {formatMoney(g.target_amount, currency)} ({pct}%)</span>
                  </div>
                  <div className="h-2.5 rounded-full sw-surface-alt overflow-hidden">
                    <div className="h-full bg-teal-600 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                {g.linked_cuts && g.linked_cuts.length > 0 && (
                  <div className="rounded-xl sw-surface-alt p-3 text-xs space-y-1">
                    <div className="font-semibold">
                      Linked Cuts: +{formatMoney(g.linked_monthly_cut || 0, currency)}/mo
                    </div>
                    {g.linked_cuts.map((c) => (
                      <div key={c.id} className="sw-muted flex justify-between">
                        <span className="truncate">{c.title}</span>
                        <span className="font-mono-num ml-2">+{formatMoney(c.monthly_saving, currency)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <input
                    type="number"
                    min="1"
                    value={contribInputs[g.id] || ''}
                    onChange={(e) => setContribInputs((prev) => ({ ...prev, [g.id]: e.target.value }))}
                    placeholder={`Add savings (${currency})`}
                    className="flex-1 rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => contribute(g.id)}
                    className="rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary cursor-pointer whitespace-nowrap"
                  >
                    Add Savings
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
