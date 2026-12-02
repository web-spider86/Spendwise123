import React, { useEffect, useState } from 'react';
import { Check, Clock, Heart, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/currencies';

interface WishlistItem {
  id: number;
  merchant: string;
  amount: number;
  note: string;
  category_id: number;
  category_name: string;
  account_id: number;
  account_name: string;
  remind_at: string;
  status: 'waiting' | 'purchased' | 'cancelled';
}

export const WishlistPage: React.FC = () => {
  const { user, accounts, categories, dataVersion, notifyDataChanged, pushToast } = useApp();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<number>(0);
  const [accountId, setAccountId] = useState<number>(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!categoryId && categories.length > 0) {
      const shop = categories.find((c) => c.name === 'Shopping') || categories[0];
      setCategoryId(shop.id);
    }
    if (!accountId && accounts.length > 0) {
      setAccountId(accounts[0].id);
    }
  }, [accounts, categories, categoryId, accountId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ items: WishlistItem[] }>('/api/wishlist');
        if (active) setItems(res.items);
      } catch (err) {
        if (active) pushToast(err instanceof Error ? err.message : 'Failed to load wishlist', 'error');
      }
    })();
    return () => {
      active = false;
    };
  }, [dataVersion, pushToast]);

  const currency = user?.currency || 'PKR';

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/wishlist', {
        method: 'POST',
        body: JSON.stringify({
          merchant: merchant.trim(),
          amount: Number(amount),
          category_id: categoryId,
          account_id: accountId,
          note: note.trim(),
          hours: 24,
        }),
      });
      setMerchant('');
      setAmount('');
      setNote('');
      notifyDataChanged();
      pushToast('Added to 24h Cooling-Off Wishlist', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to add item', 'error');
    }
  };

  const confirmPurchase = async (id: number) => {
    try {
      await apiFetch(`/api/wishlist/${id}/confirm`, { method: 'POST' });
      notifyDataChanged();
      pushToast('Converted to expense', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to confirm', 'error');
    }
  };

  const removeItem = async (id: number) => {
    try {
      await apiFetch(`/api/wishlist/${id}`, { method: 'DELETE' });
      notifyDataChanged();
      pushToast('Removed from wishlist — nice restraint!', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete', 'error');
    }
  };

  const waitingItems = items.filter((i) => i.status === 'waiting');
  const completedItems = items.filter((i) => i.status !== 'waiting');

  return (
    <div className="space-y-6">
      <form onSubmit={addItem} className="sw-card rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold sw-muted mb-1">Item / Merchant</label>
          <input
            type="text"
            required
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            placeholder="e.g. Noise-cancelling headphones"
            className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold sw-muted mb-1">Amount ({currency})</label>
          <input
            type="number"
            required
            min="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="8500"
            className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold sw-muted mb-1">Category</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(Number(e.target.value))}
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
          <label className="block text-xs font-semibold sw-muted mb-1">Note</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why wait?"
            className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-4 text-sm font-semibold sw-btn-primary cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Park for 24h
        </button>
      </form>

      {waitingItems.length === 0 ? (
        <div className="sw-card rounded-2xl p-10 text-center space-y-2">
          <Heart className="w-8 h-8 sw-muted mx-auto" />
          <p className="text-sm sw-muted">
            No items waiting in your 24-hour cooling-off list. Impulse wants above your threshold can be parked here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {waitingItems.map((item) => {
            const remindMs = new Date(item.remind_at).getTime() - Date.now();
            const ready = remindMs <= 0;
            const hoursLeft = Math.max(1, Math.ceil(remindMs / 3600000));
            return (
              <div key={item.id} className="sw-card rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold">{item.merchant}</h3>
                    <div className="text-xs sw-muted">
                      {item.category_name} · {item.account_name}
                      {item.note ? ` · ${item.note}` : ''}
                    </div>
                  </div>
                  <div className="text-lg font-extrabold font-mono-num">
                    {formatMoney(item.amount, currency)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span className={ready ? 'text-emerald-600 dark:text-emerald-400' : 'sw-muted'}>
                    {ready ? '24h pause complete — still want it?' : `Wait ${hoursLeft}h more before deciding`}
                  </span>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => confirmPurchase(item.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold sw-btn-primary cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Buy &amp; Log Expense
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border sw-border px-3.5 py-2 text-xs font-semibold text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Skip It
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {completedItems.length > 0 && (
        <div className="sw-card rounded-2xl p-5 space-y-2">
          <h3 className="text-sm font-bold sw-muted">Past Wishlist Decisions</h3>
          <div className="divide-y sw-border">
            {completedItems.map((i) => (
              <div key={i.id} className="py-2 flex justify-between text-xs">
                <span>
                  {i.merchant} · <span className="sw-muted">{i.status}</span>
                </span>
                <span className="font-mono-num">{formatMoney(i.amount, currency)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
