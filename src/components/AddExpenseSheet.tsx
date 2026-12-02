import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Clock, Mic, MicOff, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import Tesseract from 'tesseract.js';
import { useApp } from '../context/AppContext';
import type { CategoryItem, ExpenseItem } from '../types';
import { apiFetch } from '../utils/api';
import { formatMoney, getCurrencySymbol } from '../utils/currencies';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export const AddExpenseSheet: React.FC = () => {
  const {
    user,
    accounts,
    categories,
    isAddSheetOpen,
    closeAddSheet,
    notifyDataChanged,
    pushToast,
  } = useApp();

  const today = new Date().toISOString().slice(0, 10);
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [categoryId, setCategoryId] = useState<number>(0);
  const [categoryManuallyPicked, setCategoryManuallyPicked] = useState(false);
  const [accountId, setAccountId] = useState<number>(0);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');

  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [coolingPrompt, setCoolingPrompt] = useState(false);
  const [worthPromptExpense, setWorthPromptExpense] = useState<ExpenseItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const resetForm = () => {
    setAmount('');
    setMerchant('');
    setNote('');
    setDate(new Date().toISOString().slice(0, 10));
    setIsRecurring(false);
    setRecurrence('monthly');
    setCategoryManuallyPicked(false);
    setCoolingPrompt(false);
    setWorthPromptExpense(null);
    if (accounts.length > 0) setAccountId(accounts[0].id);
    if (categories.length > 0) {
      const other = categories.find((c) => c.name === 'Other') || categories[0];
      setCategoryId(other.id);
    }
  };

  useEffect(() => {
    if (isAddSheetOpen) {
      resetForm();
    }
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAddSheetOpen]);

  // Live auto-categorization as user types merchant/note
  useEffect(() => {
    if (!isAddSheetOpen || categoryManuallyPicked) return;
    const trimmed = merchant.trim();
    if (trimmed.length < 2) return;

    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ category: CategoryItem | null }>('/api/expenses/categorize-preview', {
          method: 'POST',
          body: JSON.stringify({ merchant: trimmed, note }),
        });
        if (res.category && !categoryManuallyPicked) {
          setCategoryId(res.category.id);
        }
      } catch {
        // silent fallback
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [merchant, note, isAddSheetOpen, categoryManuallyPicked]);

  if (!isAddSheetOpen || !user) return null;

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const numericAmount = Number(amount);

  const handleVoiceEntry = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      pushToast('Voice recognition is not supported in this browser. Try Chrome or Edge.', 'error');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    recognitionRef.current = rec;
    setListening(true);

    rec.onresult = async (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (!transcript) return;
      try {
        const parsed = await apiFetch<{
          amount: number | null;
          merchant: string;
          note: string;
          category_id: number | null;
        }>('/api/expenses/parse-voice', {
          method: 'POST',
          body: JSON.stringify({ transcript }),
        });
        if (parsed.amount) setAmount(String(parsed.amount));
        if (parsed.merchant) setMerchant(parsed.merchant);
        if (parsed.note) setNote(parsed.note);
        if (parsed.category_id) {
          setCategoryId(parsed.category_id);
          setCategoryManuallyPicked(true);
        }
        pushToast(`Heard: "${transcript}"`, 'info');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not parse voice entry', 'error');
      }
    };

    rec.onerror = () => {
      setListening(false);
      pushToast('Voice capture cancelled or microphone permission denied.', 'error');
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanning(true);
    try {
      const result = await Tesseract.recognize(file, 'eng');
      const text = result.data.text || '';
      const lines = text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 2);

      // Extract merchant from first non-numeric line
      const merchantLine = lines.find((l) => /[a-zA-Z]{3,}/.test(l) && !/total|date|tax|receipt/i.test(l));
      if (merchantLine) {
        setMerchant(merchantLine.slice(0, 50));
      }

      // Extract total amount (prefer lines containing Total/Amount, else largest decimal/number)
      let extractedAmt: number | null = null;
      for (const l of lines) {
        if (/total|amount|net|grand|payable/i.test(l)) {
          const m = l.match(/(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?/);
          if (m) extractedAmt = Number(m[0].replace(/,/g, ''));
        }
      }
      if (!extractedAmt) {
        const nums = Array.from(text.matchAll(/\b(\d+(?:\.\d{1,2})?)\b/g))
          .map((m) => Number(m[1]))
          .filter((n) => n > 0 && n < 1_000_000);
        if (nums.length > 0) extractedAmt = Math.max(...nums);
      }
      if (extractedAmt) setAmount(String(extractedAmt));

      // Extract date YYYY-MM-DD or DD/MM/YYYY
      const isoMatch = text.match(/\b(20\d{2})[-/](\d{2})[-/](\d{2})\b/);
      const dmyMatch = text.match(/\b(\d{2})[-/](\d{2})[-/](20\d{2})\b/);
      if (isoMatch) {
        setDate(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`);
      } else if (dmyMatch) {
        setDate(`${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`);
      }

      setNote('Scanned from receipt');
      pushToast('Receipt scanned — confirm fields and tap Save.', 'success');
    } catch {
      pushToast('Could not read receipt image. Try a clearer photo.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const commitExpense = async (bypassCooling = false) => {
    if (!numericAmount || numericAmount <= 0 || !merchant.trim() || !accountId || !categoryId) {
      pushToast('Enter amount, merchant, category, and account.', 'error');
      return;
    }

    if (
      !bypassCooling &&
      selectedCategory?.kind === 'want' &&
      user.cooling_off_threshold > 0 &&
      numericAmount >= user.cooling_off_threshold
    ) {
      setCoolingPrompt(true);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        expense: ExpenseItem;
        budgetAlerts: Array<{ category: string; pct: number; level: 'warning' | 'exceeded' }>;
      }>('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          account_id: accountId,
          category_id: categoryId,
          amount: numericAmount,
          merchant: merchant.trim(),
          note: note.trim(),
          date,
          is_recurring: isRecurring,
          recurrence: isRecurring ? recurrence : null,
        }),
      });

      notifyDataChanged();
      pushToast(`Saved ${formatMoney(numericAmount, user.currency)} at ${merchant.trim()}`, 'success');

      for (const alert of res.budgetAlerts || []) {
        const msg =
          alert.level === 'exceeded'
            ? `Budget exceeded for ${alert.category} (${alert.pct}%)`
            : `Approaching budget limit for ${alert.category} (${alert.pct}%)`;
        pushToast(msg, 'error');
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('SpendWise Budget Alert', { body: msg });
        }
      }

      if (selectedCategory?.kind === 'want') {
        setCoolingPrompt(false);
        setWorthPromptExpense(res.expense);
      } else {
        closeAddSheet();
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save expense', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const saveToWishlist = async () => {
    setSubmitting(true);
    try {
      await apiFetch('/api/wishlist', {
        method: 'POST',
        body: JSON.stringify({
          category_id: categoryId,
          account_id: accountId,
          amount: numericAmount,
          merchant: merchant.trim(),
          note: note.trim() || '24h cooling-off pause',
          hours: 24,
        }),
      });
      notifyDataChanged();
      pushToast('Saved to 24h Cooling-Off Wishlist!', 'success');
      closeAddSheet();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save wishlist item', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const tagWorthIt = async (val: 'worth' | 'regret') => {
    if (!worthPromptExpense) return;
    try {
      await apiFetch(`/api/expenses/${worthPromptExpense.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ worth_it: val }),
      });
      notifyDataChanged();
      pushToast(val === 'worth' ? 'Tagged as Worth it' : 'Tagged as Regret', 'info');
    } catch {
      // ignore
    } finally {
      closeAddSheet();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl sw-card shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b sw-border sticky top-0 sw-card z-10">
          <h2 className="text-lg font-bold">
            {worthPromptExpense ? 'Quick Reflection' : coolingPrompt ? 'Wait 24 Hours?' : 'Log Expense'}
          </h2>
          <button
            type="button"
            onClick={closeAddSheet}
            aria-label="Close"
            className="w-9 h-9 rounded-xl sw-surface-alt flex items-center justify-center hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {worthPromptExpense ? (
          <div className="p-6 space-y-5 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
            <div>
              <h3 className="text-base font-bold">
                Logged {formatMoney(worthPromptExpense.amount, user.currency)} at {worthPromptExpense.merchant}
              </h3>
              <p className="text-sm sw-muted mt-1">
                Was this non-essential purchase worth it? Tagging helps Spot Regret Leaks.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => tagWorthIt('worth')}
                className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-3 text-sm font-semibold text-emerald-600 dark:text-emerald-400 cursor-pointer"
              >
                <ThumbsUp className="w-4 h-4" /> Worth it
              </button>
              <button
                type="button"
                onClick={() => tagWorthIt('regret')}
                className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 py-3 text-sm font-semibold text-rose-600 dark:text-rose-400 cursor-pointer"
              >
                <ThumbsDown className="w-4 h-4" /> Regret
              </button>
            </div>
            <button
              type="button"
              onClick={closeAddSheet}
              className="text-xs sw-muted hover:underline cursor-pointer"
            >
              Skip for now
            </button>
          </div>
        ) : coolingPrompt ? (
          <div className="p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold">24-Hour Cooling-Off Reminder</h3>
                <p className="text-sm sw-muted mt-1 leading-relaxed">
                  <strong>{merchant}</strong> ({formatMoney(numericAmount, user.currency)}) is a discretionary purchase
                  above your {formatMoney(user.cooling_off_threshold, user.currency)} cooling-off threshold.
                  Want to sleep on it for 24 hours?
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={saveToWishlist}
                className="rounded-xl py-2.5 px-4 text-sm font-semibold sw-btn-primary cursor-pointer"
              >
                Save to 24h Wishlist
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => commitExpense(true)}
                className="rounded-xl py-2.5 px-4 text-sm font-semibold border sw-border sw-surface-alt cursor-pointer"
              >
                Proceed Anyway
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Voice & Receipt Capture Row */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleVoiceEntry}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                  listening
                    ? 'border-rose-500 bg-rose-500/15 text-rose-600'
                    : 'sw-border sw-surface-alt hover:opacity-85'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {listening ? 'Listening...' : 'Voice Entry'}
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-xl border sw-border sw-surface-alt px-3 py-2 text-xs font-semibold hover:opacity-85 transition cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                {scanning ? 'Scanning Receipt...' : 'Scan Receipt'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleReceiptUpload}
                className="hidden"
              />
            </div>

            {/* Amount */}
            <div>
              <label className="block text-xs font-semibold sw-muted mb-1">
                Amount ({user.currency})
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num text-sm font-semibold sw-muted">
                  {getCurrencySymbol(user.currency)}
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  autoFocus
                  className="w-full rounded-xl border sw-border sw-surface-alt pl-12 pr-4 py-3 text-xl font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                />
              </div>
            </div>

            {/* Merchant */}
            <div>
              <label className="block text-xs font-semibold sw-muted mb-1">
                Merchant or Description
              </label>
              <input
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="e.g. Foodpanda, Careem, Quetta Chai, Netflix, Starbucks"
                className="w-full rounded-xl border sw-border sw-surface-alt px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>

            {/* Category & Account */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(Number(e.target.value));
                    setCategoryManuallyPicked(true);
                  }}
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.kind})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Account</label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(Number(e.target.value))}
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Date & Note */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold sw-muted mb-1">Note (optional)</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Lunch, monthly bill..."
                  className="w-full rounded-xl border sw-border sw-surface-alt px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                />
              </div>
            </div>

            {/* Recurring option */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="rounded accent-teal-600 w-4 h-4"
                />
                <span>Repeat automatically</span>
              </label>
              {isRecurring && (
                <select
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as 'weekly' | 'monthly' | 'yearly')}
                  className="rounded-xl border sw-border sw-surface-alt px-3 py-1.5 text-xs font-medium"
                >
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              )}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => commitExpense(false)}
              className="w-full rounded-xl py-3 text-sm font-semibold sw-btn-primary disabled:opacity-50 transition cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
