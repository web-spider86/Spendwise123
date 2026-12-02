import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { PremiumGate } from '../components/PremiumGate';
import { useApp } from '../context/AppContext';
import type { GoalItem } from '../types';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/currencies';

interface SimCategory {
  id: number;
  name: string;
  color: string;
  kind: string;
  current_month: number;
  avg_monthly: number;
  budget_limit: number | null;
}

export const SimulatorPage: React.FC = () => {
  const { user, dataVersion, notifyDataChanged, pushToast } = useApp();
  const [cats, setCats] = useState<SimCategory[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [reductions, setReductions] = useState<Record<number, number>>({});
  const [selectedGoalId, setSelectedGoalId] = useState<number | ''>('');
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ categories: SimCategory[]; goals: GoalItem[] }>('/api/simulator');
        if (!active) return;
        setCats(res.categories);
        setGoals(res.goals);
        if (res.goals[0]) setSelectedGoalId(res.goals[0].id);
      } catch (err) {
        if (active) pushToast(err instanceof Error ? err.message : 'Failed to load simulator', 'error');
      }
    })();
    return () => {
      active = false;
    };
  }, [dataVersion, pushToast]);

  const currency = user?.currency || 'PKR';

  const summary = useMemo(() => {
    let baseline = 0;
    let newSpend = 0;
    for (const c of cats) {
      const base = Math.max(c.current_month, c.avg_monthly);
      const pct = reductions[c.id] || 0;
      baseline += base;
      newSpend += base * (1 - pct / 100);
    }
    const monthlySaving = Math.max(0, baseline - newSpend);
    return {
      baseline: Math.round(baseline * 100) / 100,
      newSpend: Math.round(newSpend * 100) / 100,
      monthlySaving: Math.round(monthlySaving * 100) / 100,
      yearlySaving: Math.round(monthlySaving * 12 * 100) / 100,
    };
  }, [cats, reductions]);

  const selectedGoal = goals.find((g) => g.id === selectedGoalId);
  const goalImpact = useMemo(() => {
    if (!selectedGoal) return null;
    const remaining = Math.max(0, selectedGoal.target_amount - selectedGoal.saved_amount);
    if (remaining === 0) return { monthsSooner: 0, baseMonths: 0, newMonths: 0 };

    const income = user?.monthly_income || 0;
    const baseMonthlySave = Math.max(income > summary.baseline ? (income - summary.baseline) * 0.5 : remaining / 24, 1);
    const newMonthlySave = baseMonthlySave + summary.monthlySaving;
    const baseMonths = Math.ceil(remaining / baseMonthlySave);
    const newMonths = Math.ceil(remaining / newMonthlySave);
    return {
      baseMonths,
      newMonths,
      monthsSooner: Math.max(0, baseMonths - newMonths),
    };
  }, [selectedGoal, summary.baseline, summary.monthlySaving, user?.monthly_income]);

  const applyAsBudget = async () => {
    setApplying(true);
    try {
      const payload = cats.map((c) => {
        const base = Math.max(c.current_month, c.avg_monthly);
        const pct = reductions[c.id] || 0;
        return {
          category_id: c.id,
          new_limit: Math.round(base * (1 - pct / 100)),
        };
      });
      await apiFetch('/api/simulator/apply', {
        method: 'POST',
        body: JSON.stringify({ reductions: payload }),
      });
      notifyDataChanged();
      pushToast('Simulated limits saved as your monthly budgets!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to apply budget', 'error');
    } finally {
      setApplying(false);
    }
  };

  return (
    <PremiumGate
      featureName="What-If Savings Simulator"
      description="Test category spending reductions with interactive sliders, forecast goal acceleration, and turn simulations into live budgets."
    >
      <div className="space-y-6">
        {/* Top Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sw-card rounded-2xl p-5 space-y-1">
            <div className="text-xs font-medium sw-muted">Simulated Monthly Spend</div>
            <div className="text-2xl font-bold font-mono-num">{formatMoney(summary.newSpend, currency)}</div>
            <div className="text-xs sw-muted font-mono-num">
              Down from {formatMoney(summary.baseline, currency)}
            </div>
          </div>

          <div className="sw-card rounded-2xl p-5 space-y-1">
            <div className="text-xs font-medium sw-muted">Monthly &amp; Yearly Savings</div>
            <div className="text-2xl font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
              +{formatMoney(summary.monthlySaving, currency)}/mo
            </div>
            <div className="text-xs sw-muted font-mono-num">
              {formatMoney(summary.yearlySaving, currency)} saved per year
            </div>
          </div>

          <div className="sw-card rounded-2xl p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium sw-muted">Goal Impact</span>
              {goals.length > 0 && (
                <select
                  value={selectedGoalId}
                  onChange={(e) => setSelectedGoalId(Number(e.target.value))}
                  className="rounded-lg border sw-border sw-surface-alt px-2 py-1 text-xs max-w-[160px]"
                >
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {goalImpact ? (
              <>
                <div className="text-2xl font-bold font-mono-num">
                  {goalImpact.monthsSooner} months sooner
                </div>
                <div className="text-xs sw-muted font-mono-num">
                  {goalImpact.newMonths} mo vs {goalImpact.baseMonths} mo baseline
                </div>
              </>
            ) : (
              <div className="text-sm sw-muted">Create a goal to see timeline impact.</div>
            )}
          </div>
        </div>

        {/* Action Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm sw-muted">Drag any category slider to simulate a monthly reduction (0–100%).</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReductions({})}
              className="inline-flex items-center gap-1.5 rounded-xl border sw-border sw-surface-alt px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              disabled={applying || cats.length === 0}
              onClick={applyAsBudget}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {applying ? 'Applying...' : 'Apply as Budget'}
            </button>
          </div>
        </div>

        {/* Sliders */}
        <div className="sw-card rounded-2xl divide-y sw-border">
          {cats.map((c) => {
            const base = Math.max(c.current_month, c.avg_monthly);
            const pct = reductions[c.id] || 0;
            const after = base * (1 - pct / 100);
            const saved = base - after;
            return (
              <div key={c.id} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: c.color }} />
                    <span className="font-semibold text-sm">{c.name}</span>
                    <span className="text-xs sw-muted">· {c.kind}</span>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono-num">
                    <span className="sw-muted">Baseline: {formatMoney(base, currency)}</span>
                    <span className="font-bold">New: {formatMoney(after, currency)}</span>
                    {saved > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        -{pct}% ({formatMoney(saved, currency)} saved)
                      </span>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={pct}
                  onChange={(e) => setReductions((prev) => ({ ...prev, [c.id]: Number(e.target.value) }))}
                  className="w-full accent-teal-600 cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </div>
    </PremiumGate>
  );
};
