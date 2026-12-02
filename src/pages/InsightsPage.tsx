import React, { useEffect, useState } from 'react';
import { Check, Clock, RefreshCw, Sparkles, X } from 'lucide-react';
import { PremiumGate } from '../components/PremiumGate';
import { useApp } from '../context/AppContext';
import { useTranslation } from '../i18n/en';
import type { GoalItem, SuggestionItem } from '../types';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/currencies';

interface SuggestionsResponse {
  suggestions: SuggestionItem[];
  potentialMonthlySaving: number;
  potentialYearlySaving: number;
  acceptedMonthlySaving: number;
  acceptedYearlySaving: number;
}

export const InsightsPage: React.FC = () => {
  const { user, dataVersion, notifyDataChanged, pushToast, openChat } = useApp();
  const t = useTranslation();
  const [data, setData] = useState<SuggestionsResponse | null>(null);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [selectedGoals, setSelectedGoals] = useState<Record<number, number | ''>>({});
  const [tab, setTab] = useState<'active' | 'accepted' | 'dismissed'>('active');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [sugRes, goalRes] = await Promise.all([
        apiFetch<SuggestionsResponse>('/api/suggestions'),
        apiFetch<{ goals: GoalItem[] }>('/api/goals'),
      ]);
      setData(sugRes);
      setGoals(goalRes.goals);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load insights', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion]);

  const currency = user?.currency || 'PKR';

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await apiFetch('/api/suggestions/refresh', { method: 'POST' });
      await load();
      pushToast('Re-analyzed your latest transactions', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Refresh failed', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const updateStatus = async (
    id: number,
    status: 'accepted' | 'dismissed' | 'snoozed' | 'new'
  ) => {
    try {
      const goalVal = selectedGoals[id];
      await apiFetch(`/api/suggestions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          goal_id: status === 'accepted' && goalVal ? Number(goalVal) : null,
          snooze_days: 7,
        }),
      });
      notifyDataChanged();
      pushToast(
        status === 'accepted'
          ? 'Added to My Cuts!'
          : status === 'snoozed'
          ? 'Snoozed for 7 days'
          : 'Suggestion updated',
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const visibleList = (data?.suggestions || []).filter((s) => {
    if (tab === 'active') return s.status === 'new';
    if (tab === 'accepted') return s.status === 'accepted';
    return s.status === 'dismissed' || s.status === 'snoozed';
  });

  return (
    <PremiumGate
      featureName="What Can I Stop?"
      description="Unlock automated subscription leak detection, spending spike alerts, micro-spend projections, and regret pattern insights."
    >
      <div className="space-y-6">
        {/* Potential Savings Banner */}
        <div className="sw-card rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold sw-muted">{t.insights.potentialBanner}</div>
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-extrabold font-mono-num">
                {formatMoney(data?.potentialMonthlySaving || 0, currency)}/mo
              </span>
              <span className="text-base font-semibold sw-muted font-mono-num">
                ({formatMoney(data?.potentialYearlySaving || 0, currency)}/yr)
              </span>
            </div>
            <p className="text-xs sw-muted">
              Accepted cuts so far:{' '}
              <strong className="font-mono-num">
                {formatMoney(data?.acceptedMonthlySaving || 0, currency)}/mo
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openChat}
              className="inline-flex items-center gap-1.5 rounded-xl border sw-border sw-surface-alt px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" /> Discuss Cuts
            </button>
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Re-analyze
            </button>
          </div>
        </div>

        {/* Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 sw-surface-alt rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === 'active' ? 'sw-card shadow-xs' : 'sw-muted'
            }`}
          >
            New ({(data?.suggestions || []).filter((s) => s.status === 'new').length})
          </button>
          <button
            type="button"
            onClick={() => setTab('accepted')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === 'accepted' ? 'sw-card shadow-xs' : 'sw-muted'
            }`}
          >
            My Cuts ({(data?.suggestions || []).filter((s) => s.status === 'accepted').length})
          </button>
          <button
            type="button"
            onClick={() => setTab('dismissed')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === 'dismissed' ? 'sw-card shadow-xs' : 'sw-muted'
            }`}
          >
            Snoozed / Dismissed (
            {(data?.suggestions || []).filter((s) => s.status === 'dismissed' || s.status === 'snoozed').length})
          </button>
        </div>

        {/* Suggestions List */}
        {loading && !data ? (
          <div className="sw-card rounded-2xl p-8 text-sm sw-muted">Analyzing spending patterns...</div>
        ) : visibleList.length === 0 ? (
          <div className="sw-card rounded-2xl p-10 text-center text-sm sw-muted">
            {t.insights.noSuggestions}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleList.map((s) => (
              <div key={s.id} className="sw-card rounded-2xl p-5 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs sw-muted font-medium">
                      {s.type.replace(/_/g, ' ')} · Confidence: {s.confidence}
                    </div>
                    <h3 className="text-base font-bold">{s.title}</h3>
                    <p className="text-sm sw-muted leading-relaxed">{s.detail}</p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <div className="text-lg font-extrabold font-mono-num text-emerald-600 dark:text-emerald-400">
                      +{formatMoney(s.monthly_saving, currency)}/mo
                    </div>
                    <div className="text-xs sw-muted font-mono-num">
                      {formatMoney(s.yearly_saving, currency)}/yr
                    </div>
                  </div>
                </div>

                {s.alternative_hint && (
                  <div className="rounded-xl sw-surface-alt p-3 text-xs leading-relaxed">
                    <strong>Cheaper alternative: </strong>
                    {s.alternative_hint}
                  </div>
                )}

                {s.triggers && s.triggers.length > 0 && (
                  <div className="text-xs sw-muted flex flex-wrap gap-x-4 gap-y-1">
                    <span>Triggered by:</span>
                    {s.triggers.map((tr) => (
                      <span key={tr.id} className="font-mono-num">
                        {tr.merchant} ({formatMoney(tr.amount, currency)} · {tr.date})
                      </span>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t sw-border flex flex-wrap items-center justify-between gap-3">
                  {tab === 'active' ? (
                    <>
                      <div className="flex items-center gap-2">
                        {goals.length > 0 && (
                          <select
                            value={selectedGoals[s.id] ?? ''}
                            onChange={(e) =>
                              setSelectedGoals((prev) => ({
                                ...prev,
                                [s.id]: e.target.value ? Number(e.target.value) : '',
                              }))
                            }
                            className="rounded-xl border sw-border sw-surface-alt px-3 py-1.5 text-xs"
                          >
                            <option value="">Link cut to goal (optional)</option>
                            {goals.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateStatus(s.id, 'snoozed')}
                          className="inline-flex items-center gap-1 rounded-xl border sw-border px-3 py-1.5 text-xs font-medium hover:opacity-80 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" /> {t.actions.snooze}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateStatus(s.id, 'dismissed')}
                          className="inline-flex items-center gap-1 rounded-xl border sw-border px-3 py-1.5 text-xs font-medium hover:opacity-80 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> {t.actions.dismiss}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateStatus(s.id, 'accepted')}
                          className="inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold sw-btn-primary cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> {t.actions.accept}
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateStatus(s.id, 'new')}
                      className="text-xs font-semibold underline cursor-pointer"
                    >
                      Move back to New
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PremiumGate>
  );
};
