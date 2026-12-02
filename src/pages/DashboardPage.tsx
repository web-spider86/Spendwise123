import React, { useEffect, useState } from 'react';
import { AlertTriangle, Award, ArrowDownRight, ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { useTranslation } from '../i18n/en';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/currencies';

interface DashboardData {
  thisMonthTotal: number;
  lastMonthTotal: number;
  monthDeltaPct: number;
  totalBudget: number;
  remainingBudget: number;
  categoryBreakdown: Array<{ id: number; name: string; color: string; kind: string; total: number }>;
  topCategories: Array<{ id: number; name: string; color: string; kind: string; total: number }>;
  topMerchants: Array<{ merchant: string; count: number; total: number }>;
  dailySpending: Array<{ day: string; total: number }>;
  sixMonthTrend: Array<{ month: string; label: string; total: number }>;
  needsVsWants: { needsTotal: number; wantsTotal: number; needsPct: number; wantsPct: number };
  smallSpend: { threshold: number; count: number; projectedMonthly: number; projectedYearly: number };
  weeklySummary: {
    thisWeekTotal: number;
    lastWeekTotal: number;
    recommendedAction: { id: number; title: string; monthly_saving: number; alternative_hint: string } | null;
  };
  badges: Array<{ id: number; code: string; title: string; description: string }>;
  budgetAlerts: Array<{ category: string; spent: number; limit: number; pct: number; level: string }>;
}

export const DashboardPage: React.FC = () => {
  const { user, dataVersion, openAddSheet, openChat } = useApp();
  const t = useTranslation();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await apiFetch<DashboardData>('/api/dashboard');
        if (active) {
          setData(res);
          setError('');
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [dataVersion]);

  const currency = user?.currency || 'PKR';

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="sw-card rounded-2xl h-28" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="sw-card rounded-2xl h-72" />
          <div className="sw-card rounded-2xl h-72 lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="sw-card rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm text-rose-500 font-medium">{error || 'No dashboard data available.'}</p>
        <button type="button" onClick={openAddSheet} className="rounded-xl px-4 py-2 text-sm font-semibold sw-btn-primary">
          Log First Expense
        </button>
      </div>
    );
  }

  const deltaUp = data.monthDeltaPct > 0;

  return (
    <div className="space-y-6">
      {/* Budget Alerts Banner */}
      {data.budgetAlerts.length > 0 && (
        <div className="sw-card rounded-2xl p-4 border-amber-500/40 bg-amber-500/8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="text-sm">
              <span className="font-semibold">Budget Watch: </span>
              {data.budgetAlerts.map((a, idx) => (
                <span key={a.category}>
                  {idx > 0 ? ' · ' : ''}
                  {a.category} at {a.pct}% ({a.level === 'exceeded' ? 'Exceeded' : 'Approaching limit'})
                </span>
              ))}
            </div>
          </div>
          <Link to="/budgets" className="text-xs font-semibold underline whitespace-nowrap">
            Review Budgets
          </Link>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="sw-card rounded-2xl p-5 space-y-2">
          <div className="text-xs font-medium sw-muted">{t.dashboard.thisMonth}</div>
          <div className="text-2xl font-bold font-mono-num">{formatMoney(data.thisMonthTotal, currency)}</div>
          <div className="flex items-center gap-1 text-xs font-medium">
            {deltaUp ? (
              <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5 text-emerald-500" />
            )}
            <span className={deltaUp ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}>
              {data.monthDeltaPct > 0 ? '+' : ''}
              {data.monthDeltaPct}% {t.dashboard.lastMonth}
            </span>
            <span className="sw-muted font-mono-num">({formatMoney(data.lastMonthTotal, currency, true)})</span>
          </div>
        </div>

        <div className="sw-card rounded-2xl p-5 space-y-2">
          <div className="text-xs font-medium sw-muted">{t.dashboard.remainingBudget}</div>
          <div
            className={`text-2xl font-bold font-mono-num ${
              data.remainingBudget < 0 ? 'text-rose-500' : ''
            }`}
          >
            {data.totalBudget > 0 ? formatMoney(data.remainingBudget, currency) : 'No budgets set'}
          </div>
          <div className="text-xs sw-muted font-mono-num">
            {data.totalBudget > 0
              ? `Out of ${formatMoney(data.totalBudget, currency)} planned`
              : 'Create limits in Budgets'}
          </div>
        </div>

        <div className="sw-card rounded-2xl p-5 space-y-2">
          <div className="text-xs font-medium sw-muted">{t.dashboard.needsVsWants}</div>
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-bold font-mono-num">{data.needsVsWants.needsPct}% Needs</span>
            <span className="text-sm font-semibold font-mono-num sw-muted">{data.needsVsWants.wantsPct}% Wants</span>
          </div>
          <div className="h-2.5 rounded-full sw-surface-alt overflow-hidden flex">
            <div
              className="h-full bg-teal-600 transition-all"
              style={{ width: `${data.needsVsWants.needsPct}%` }}
            />
            <div
              className="h-full bg-amber-500 transition-all"
              style={{ width: `${data.needsVsWants.wantsPct}%` }}
            />
          </div>
          <div className="text-xs sw-muted">Target wants share: 30% or under</div>
        </div>

        <div className="sw-card rounded-2xl p-5 space-y-2">
          <div className="text-xs font-medium sw-muted">{t.dashboard.smallSpend}</div>
          <div className="text-2xl font-bold font-mono-num">
            {formatMoney(data.smallSpend.projectedMonthly, currency)}/mo
          </div>
          <div className="text-xs sw-muted font-mono-num">
            {data.smallSpend.count} buys &le; {formatMoney(data.smallSpend.threshold, currency)} ·{' '}
            {formatMoney(data.smallSpend.projectedYearly, currency, true)}/yr
          </div>
        </div>
      </div>

      {/* Weekly Summary + AI Advisor Prompt */}
      <div className="sw-card rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold sw-muted">{t.dashboard.weeklySummary}</div>
          <div className="text-base font-bold">
            {data.weeklySummary.recommendedAction
              ? data.weeklySummary.recommendedAction.title
              : 'You spent ' + formatMoney(data.weeklySummary.thisWeekTotal, currency) + ' in the last 7 days'}
          </div>
          <p className="text-sm sw-muted">
            {data.weeklySummary.recommendedAction
              ? `Potential savings: ${formatMoney(data.weeklySummary.recommendedAction.monthly_saving, currency)}/mo. ${data.weeklySummary.recommendedAction.alternative_hint}`
              : `Last week: ${formatMoney(data.weeklySummary.lastWeekTotal, currency)}. Keep logging daily to spot trends.`}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openChat}
            className="inline-flex items-center gap-1.5 rounded-xl border sw-border sw-surface-alt px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" /> Discuss with Advisor
          </button>
          <Link
            to="/insights"
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary whitespace-nowrap"
          >
            View All Cuts <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Charts Row: Category Donut + Daily Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="sw-card rounded-2xl p-5 flex flex-col">
          <h2 className="text-base font-bold mb-3">{t.dashboard.categoryBreakdown}</h2>
          {data.categoryBreakdown.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm sw-muted py-12">
              Log expenses this month to see your breakdown.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.categoryBreakdown}
                    dataKey="total"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {data.categoryBreakdown.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown) => formatMoney(Number(value), currency)}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid var(--sw-border)',
                      backgroundColor: 'var(--sw-surface)',
                      color: 'var(--sw-text)',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="sw-card rounded-2xl p-5 lg:col-span-2 flex flex-col">
          <h2 className="text-base font-bold mb-3">{t.dashboard.dailySpending}</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailySpending}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--sw-border)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--sw-text-muted)' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--sw-text-muted)' }}
                  tickFormatter={(v) => formatMoney(Number(v), currency, true)}
                  width={68}
                />
                <Tooltip
                  formatter={(value: unknown) => formatMoney(Number(value), currency)}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid var(--sw-border)',
                    backgroundColor: 'var(--sw-surface)',
                    color: 'var(--sw-text)',
                  }}
                />
                <Bar dataKey="total" fill="var(--sw-accent)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 6-Month Trend Line Chart */}
      <div className="sw-card rounded-2xl p-5">
        <h2 className="text-base font-bold mb-3">{t.dashboard.sixMonthTrend}</h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.sixMonthTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--sw-border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--sw-text-muted)' }} />
              <YAxis
                tick={{ fontSize: 11, fill: 'var(--sw-text-muted)' }}
                tickFormatter={(v) => formatMoney(Number(v), currency, true)}
                width={68}
              />
              <Tooltip
                formatter={(value: unknown) => formatMoney(Number(value), currency)}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid var(--sw-border)',
                  backgroundColor: 'var(--sw-surface)',
                  color: 'var(--sw-text)',
                }}
              />
              <Line
                type="monotone"
                dataKey="total"
                stroke="var(--sw-accent)"
                strokeWidth={3}
                dot={{ r: 4, fill: 'var(--sw-accent)' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top 5 Categories & Top 5 Merchants + Badges */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="sw-card rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold">{t.dashboard.topCategories}</h2>
          {data.topCategories.length === 0 ? (
            <p className="text-sm sw-muted">No spending logged this month.</p>
          ) : (
            <div className="divide-y sw-border">
              {data.topCategories.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: c.color }} />
                    <span className="truncate font-medium">{c.name}</span>
                  </span>
                  <span className="font-mono-num font-semibold ml-2">{formatMoney(c.total, currency)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sw-card rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold">{t.dashboard.topMerchants}</h2>
          {data.topMerchants.length === 0 ? (
            <p className="text-sm sw-muted">No merchants logged this month.</p>
          ) : (
            <div className="divide-y sw-border">
              {data.topMerchants.map((m) => (
                <div key={m.merchant} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{m.merchant}</span>
                    <span className="sw-muted text-xs ml-1.5">· {m.count}x</span>
                  </span>
                  <span className="font-mono-num font-semibold ml-2">{formatMoney(m.total, currency)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sw-card rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold">{t.dashboard.badges}</h2>
          {data.badges.length === 0 ? (
            <p className="text-sm sw-muted">Keep logging expenses and accepting cuts to earn badges.</p>
          ) : (
            <div className="space-y-2.5">
              {data.badges.map((b) => (
                <div key={b.id} className="flex items-start gap-2.5 p-2.5 rounded-xl sw-surface-alt">
                  <Award className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold">{b.title}</div>
                    <div className="text-xs sw-muted">{b.description}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
