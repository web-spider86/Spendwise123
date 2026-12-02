import React, { useEffect, useState } from 'react';
import { Bell, CalendarClock, Copy, Trash2, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/currencies';

interface BudgetRow {
  category_id: number;
  name: string;
  color: string;
  kind: string;
  monthly_limit: number | null;
  spent: number;
  pct: number;
  status: 'unset' | 'healthy' | 'warning' | 'exceeded';
}

interface BudgetsData {
  budgets: BudgetRow[];
  dailyLimit: number | null;
  weeklyLimit: number | null;
  dailySpent: number;
  weeklySpent: number;
  upcomingBills: Array<{
    id: number;
    merchant: string;
    amount: number;
    recurrence: string;
    next_due_date: string;
    category_name: string;
  }>;
}

interface FamilyData {
  outgoing: Array<{
    id: number;
    invite_code: string;
    member_email: string;
    member_name: string | null;
    status: string;
  }>;
  incoming: Array<{
    id: number;
    owner_name: string;
    owner_currency: string;
    categories: Array<{ id: number; name: string; monthly_limit: number | null; spent: number }>;
  }>;
}

export const BudgetsPage: React.FC = () => {
  const { user, categories, dataVersion, notifyDataChanged, pushToast } = useApp();
  const [data, setData] = useState<BudgetsData | null>(null);
  const [family, setFamily] = useState<FamilyData | null>(null);
  const [editCatId, setEditCatId] = useState<number>(0);
  const [editLimit, setEditLimit] = useState('');
  const [dailyLimitInput, setDailyLimitInput] = useState('');
  const [weeklyLimitInput, setWeeklyLimitInput] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteCatIds, setInviteCatIds] = useState<number[]>([]);
  const [joinCode, setJoinCode] = useState('');

  const load = async () => {
    try {
      const [bRes, fRes] = await Promise.all([
        apiFetch<BudgetsData>('/api/budgets'),
        apiFetch<FamilyData>('/api/family'),
      ]);
      setData(bRes);
      setFamily(fRes);
      setDailyLimitInput(bRes.dailyLimit ? String(bRes.dailyLimit) : '');
      setWeeklyLimitInput(bRes.weeklyLimit ? String(bRes.weeklyLimit) : '');
      if (!editCatId && categories[0]) setEditCatId(categories[0].id);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load budgets', 'error');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion]);

  const currency = user?.currency || 'PKR';

  const enableBrowserAlerts = async () => {
    if (!('Notification' in window)) {
      pushToast('Browser notifications are not supported on this device.', 'error');
      return;
    }
    const perm = await Notification.requestPermission();
    pushToast(
      perm === 'granted' ? 'Browser alerts enabled for 80% & 100% thresholds!' : 'Notification permission declined.',
      perm === 'granted' ? 'success' : 'info'
    );
  };

  const saveCategoryBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCatId || Number(editLimit) < 0) return;
    try {
      await apiFetch('/api/budgets', {
        method: 'PUT',
        body: JSON.stringify({ category_id: editCatId, monthly_limit: Number(editLimit) }),
      });
      setEditLimit('');
      notifyDataChanged();
      pushToast('Category budget saved', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save budget', 'error');
    }
  };

  const savePeriodLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          daily_limit: dailyLimitInput ? Number(dailyLimitInput) : null,
          weekly_limit: weeklyLimitInput ? Number(weeklyLimitInput) : null,
        }),
      });
      notifyDataChanged();
      pushToast('Daily & weekly limits updated', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update limits', 'error');
    }
  };

  const createInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inviteCatIds.length === 0) {
      pushToast('Select at least one category to share', 'error');
      return;
    }
    try {
      await apiFetch('/api/family/invite', {
        method: 'POST',
        body: JSON.stringify({
          member_email: inviteEmail.trim() || undefined,
          category_ids: inviteCatIds,
        }),
      });
      setInviteEmail('');
      setInviteCatIds([]);
      load();
      pushToast('Family invite code generated!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create invite', 'error');
    }
  };

  const joinFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/family/join', {
        method: 'POST',
        body: JSON.stringify({ invite_code: joinCode.trim() }),
      });
      setJoinCode('');
      load();
      pushToast('Joined shared family budget!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Invalid invite code', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar: Alerts & Period Limits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="sw-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Daily &amp; Weekly Spending Limits</h2>
            <button
              type="button"
              onClick={enableBrowserAlerts}
              className="inline-flex items-center gap-1.5 rounded-xl border sw-border sw-surface-alt px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" /> Enable Browser Alerts
            </button>
          </div>
          <form onSubmit={savePeriodLimits} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs sw-muted mb-1">Daily Limit ({currency})</label>
              <input
                type="number"
                value={dailyLimitInput}
                onChange={(e) => setDailyLimitInput(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs sw-muted mb-1">Weekly Limit ({currency})</label>
              <input
                type="number"
                value={weeklyLimitInput}
                onChange={(e) => setWeeklyLimitInput(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <button type="submit" className="rounded-xl py-2.5 px-4 text-xs font-semibold sw-btn-primary cursor-pointer">
              Save Limits
            </button>
          </form>
          {data && (
            <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
              <div className="p-3 rounded-xl sw-surface-alt">
                <span className="sw-muted block">Spent Today</span>
                <span className="font-mono-num font-bold text-sm">
                  {formatMoney(data.dailySpent, currency)}
                  {data.dailyLimit ? ` / ${formatMoney(data.dailyLimit, currency)}` : ''}
                </span>
              </div>
              <div className="p-3 rounded-xl sw-surface-alt">
                <span className="sw-muted block">Spent Last 7 Days</span>
                <span className="font-mono-num font-bold text-sm">
                  {formatMoney(data.weeklySpent, currency)}
                  {data.weeklyLimit ? ` / ${formatMoney(data.weeklyLimit, currency)}` : ''}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Set Category Budget */}
        <div className="sw-card rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold">Set Monthly Category Budget</h2>
          <form onSubmit={saveCategoryBudget} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs sw-muted mb-1">Category</label>
              <select
                value={editCatId}
                onChange={(e) => setEditCatId(Number(e.target.value))}
                className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs sw-muted mb-1">Monthly Limit ({currency})</label>
              <input
                type="number"
                required
                min="0"
                value={editLimit}
                onChange={(e) => setEditLimit(e.target.value)}
                placeholder="10000"
                className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <button type="submit" className="rounded-xl py-2.5 px-4 text-xs font-semibold sw-btn-primary cursor-pointer">
              Set Budget
            </button>
          </form>

          {/* Upcoming Recurring Bills */}
          <div className="pt-2 border-t sw-border space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold sw-muted">
              <CalendarClock className="w-3.5 h-3.5" /> Upcoming Bill Due-Date Reminders (14 days)
            </div>
            {!data || data.upcomingBills.length === 0 ? (
              <p className="text-xs sw-muted">No recurring bills due in the next 14 days.</p>
            ) : (
              <div className="space-y-1.5">
                {data.upcomingBills.map((b) => (
                  <div key={b.id} className="flex items-center justify-between text-xs">
                    <span>
                      <strong>{b.merchant}</strong> · Due <span className="font-mono-num">{b.next_due_date}</span>
                    </span>
                    <span className="font-mono-num font-semibold">{formatMoney(b.amount, currency)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Category Progress Bars */}
      <div className="sw-card rounded-2xl divide-y sw-border">
        {(data?.budgets || []).map((b) => {
          const barColor =
            b.status === 'exceeded'
              ? 'bg-rose-600'
              : b.status === 'warning'
              ? 'bg-amber-500'
              : 'bg-emerald-600';
          const statusLabel =
            b.status === 'exceeded'
              ? 'Exceeded (100%+)'
              : b.status === 'warning'
              ? 'Approaching limit (80%+)'
              : b.status === 'healthy'
              ? 'On track'
              : 'No limit set';

          return (
            <div key={b.category_id} className="p-4 sm:p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: b.color }} />
                  <span className="font-semibold text-sm">{b.name}</span>
                  <span
                    className={`text-xs font-medium ${
                      b.status === 'exceeded'
                        ? 'text-rose-500'
                        : b.status === 'warning'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'sw-muted'
                    }`}
                  >
                    · {statusLabel}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono-num">
                  <span>
                    {formatMoney(b.spent, currency)}
                    {b.monthly_limit ? ` / ${formatMoney(b.monthly_limit, currency)}` : ''}
                  </span>
                  {b.monthly_limit !== null && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/budgets/${b.category_id}`, { method: 'DELETE' });
                        notifyDataChanged();
                      }}
                      className="sw-muted hover:text-rose-500 cursor-pointer"
                      title="Remove budget"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {b.monthly_limit && b.monthly_limit > 0 ? (
                <div className="h-2.5 rounded-full sw-surface-alt overflow-hidden">
                  <div
                    className={`h-full transition-all ${barColor}`}
                    style={{ width: `${Math.min(100, b.pct)}%` }}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Family / Shared Budget */}
      <div className="sw-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4" />
          <h2 className="text-base font-bold">Family &amp; Shared Budgets</h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={createInvite} className="space-y-3">
            <div className="text-xs font-semibold sw-muted">Share selected categories via invite code</div>
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="Partner / family member email (optional)"
              className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-1.5">
              {categories.slice(0, 10).map((c) => {
                const picked = inviteCatIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setInviteCatIds((prev) =>
                        picked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs border cursor-pointer ${
                      picked ? 'sw-btn-primary border-transparent' : 'sw-surface-alt sw-border'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
            <button type="submit" className="rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary cursor-pointer">
              Generate Invite Code
            </button>

            {family && family.outgoing.length > 0 && (
              <div className="space-y-2 pt-2">
                {family.outgoing.map((o) => (
                  <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl sw-surface-alt text-xs">
                    <span>
                      <strong className="font-mono-num">{o.invite_code}</strong> · {o.status}
                      {o.member_name ? ` (${o.member_name})` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(o.invite_code);
                        pushToast('Invite code copied', 'info');
                      }}
                      className="p-1 hover:opacity-80 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>

          <div className="space-y-3">
            <div className="text-xs font-semibold sw-muted">Join a shared budget</div>
            <form onSubmit={joinFamily} className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Enter invite code (e.g. FAM-A1B2C3)"
                className="flex-1 rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num uppercase"
              />
              <button type="submit" className="rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary cursor-pointer">
                Join
              </button>
            </form>

            {family && family.incoming.length > 0 && (
              <div className="space-y-2 pt-2">
                {family.incoming.map((inc) => (
                  <div key={inc.id} className="p-3 rounded-xl sw-surface-alt space-y-1.5 text-xs">
                    <div className="font-bold">{inc.owner_name}&apos;s Shared Categories</div>
                    {inc.categories.map((cat) => (
                      <div key={cat.id} className="flex justify-between">
                        <span>{cat.name}</span>
                        <span className="font-mono-num">
                          {formatMoney(cat.spent, inc.owner_currency)}
                          {cat.monthly_limit ? ` / ${formatMoney(cat.monthly_limit, inc.owner_currency)}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
