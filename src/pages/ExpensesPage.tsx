import React, { useEffect, useState } from 'react';
import { Edit2, Plus, Search, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ExpenseItem } from '../types';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/currencies';

export const ExpensesPage: React.FC = () => {
  const { user, accounts, categories, dataVersion, notifyDataChanged, openAddSheet, pushToast } = useApp();
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('date_desc');

  const [editing, setEditing] = useState<ExpenseItem | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editMerchant, setEditMerchant] = useState('');
  const [editCategoryId, setEditCategoryId] = useState(0);
  const [editAccountId, setEditAccountId] = useState(0);
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (categoryId) params.set('category_id', categoryId);
        if (accountId) params.set('account_id', accountId);
        if (from) params.set('from', from);
        if (to) params.set('to', to);
        params.set('sort', sort);
        const res = await apiFetch<{ expenses: ExpenseItem[] }>(`/api/expenses?${params.toString()}`);
        if (active) setExpenses(res.expenses);
      } catch (err) {
        if (active) pushToast(err instanceof Error ? err.message : 'Failed to load expenses', 'error');
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, categoryId, accountId, from, to, sort, dataVersion, pushToast]);

  const currency = user?.currency || 'PKR';

  const openEdit = (item: ExpenseItem) => {
    setEditing(item);
    setEditAmount(String(item.amount));
    setEditMerchant(item.merchant);
    setEditCategoryId(item.category_id);
    setEditAccountId(item.account_id);
    setEditDate(item.date);
    setEditNote(item.note || '');
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/api/expenses/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: Number(editAmount),
          merchant: editMerchant.trim(),
          category_id: editCategoryId,
          account_id: editAccountId,
          date: editDate,
          note: editNote.trim(),
        }),
      });
      setEditing(null);
      notifyDataChanged();
      pushToast('Expense updated', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update expense', 'error');
    }
  };

  const deleteExpense = async (id: number) => {
    try {
      await apiFetch(`/api/expenses/${id}`, { method: 'DELETE' });
      notifyDataChanged();
      pushToast('Expense deleted', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete expense', 'error');
    }
  };

  const toggleWorth = async (item: ExpenseItem, value: 'worth' | 'regret') => {
    const next = item.worth_it === value ? null : value;
    try {
      await apiFetch(`/api/expenses/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ worth_it: next }),
      });
      notifyDataChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update tag', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Filters Bar */}
      <div className="sw-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 sw-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search merchant, note, category..."
            className="w-full rounded-xl border sw-border sw-surface-alt pl-9 pr-3 py-2 text-sm focus:outline-none"
          />
        </div>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
        >
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          aria-label="From date"
          className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
        />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
        >
          <option value="date_desc">Newest first</option>
          <option value="date_asc">Oldest first</option>
          <option value="amount_desc">Highest amount</option>
          <option value="amount_asc">Lowest amount</option>
          <option value="merchant_asc">Merchant A-Z</option>
        </select>
      </div>

      {from && (
        <div className="flex items-center gap-3 text-xs sw-muted">
          <span>Filtering from {from}</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-label="To date"
            className="rounded-lg border sw-border sw-surface-alt px-2 py-1 font-mono-num"
          />
          <button
            type="button"
            onClick={() => {
              setFrom('');
              setTo('');
            }}
            className="underline cursor-pointer"
          >
            Clear dates
          </button>
        </div>
      )}

      {/* List */}
      <div className="sw-card rounded-2xl overflow-hidden">
        {loading && expenses.length === 0 ? (
          <div className="p-6 text-sm sw-muted">Loading expenses...</div>
        ) : expenses.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm sw-muted">No expenses match your filters yet.</p>
            <button
              type="button"
              onClick={openAddSheet}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold sw-btn-primary cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Log Expense
            </button>
          </div>
        ) : (
          <div className="divide-y sw-border">
            {expenses.map((exp) => (
              <div
                key={exp.id}
                className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-black/2 dark:hover:bg-white/2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm truncate">{exp.merchant}</span>
                    {Boolean(exp.is_recurring) && (
                      <span className="text-xs sw-muted font-medium">· {exp.recurrence}</span>
                    )}
                  </div>
                  <div className="text-xs sw-muted flex flex-wrap items-center gap-1.5">
                    <span>{exp.category_name}</span>
                    <span>·</span>
                    <span>{exp.account_name}</span>
                    <span>·</span>
                    <span className="font-mono-num">{exp.date}</span>
                    {exp.note && (
                      <>
                        <span>·</span>
                        <span className="truncate max-w-xs">{exp.note}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => toggleWorth(exp, 'worth')}
                      title="Mark Worth it"
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        exp.worth_it === 'worth'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'sw-muted hover:opacity-80'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWorth(exp, 'regret')}
                      title="Mark Regret"
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        exp.worth_it === 'regret'
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : 'sw-muted hover:opacity-80'
                      }`}
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="font-mono-num font-bold text-sm min-w-[92px] text-right">
                    {formatMoney(exp.amount, currency)}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(exp)}
                      aria-label="Edit expense"
                      className="p-2 rounded-lg sw-surface-alt hover:opacity-80 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteExpense(exp.id)}
                      aria-label="Delete expense"
                      className="p-2 rounded-lg sw-surface-alt text-rose-500 hover:opacity-80 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveEdit} className="w-full max-w-md sw-card rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Edit Expense</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg sw-surface-alt cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Amount ({currency})</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Merchant</label>
                <input
                  type="text"
                  required
                  value={editMerchant}
                  onChange={(e) => setEditMerchant(e.target.value)}
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold sw-muted mb-1">Category</label>
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(Number(e.target.value))}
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
                  <label className="block text-xs font-semibold sw-muted mb-1">Account</label>
                  <select
                    value={editAccountId}
                    onChange={(e) => setEditAccountId(Number(e.target.value))}
                    className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Note</label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="flex-1 rounded-xl border sw-border py-2.5 text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="flex-1 rounded-xl py-2.5 text-sm font-semibold sw-btn-primary cursor-pointer">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
