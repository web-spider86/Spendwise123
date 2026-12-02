import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export interface AnalysisExpense {
  id: number;
  category_id: number;
  category_name: string;
  category_kind: 'need' | 'want' | 'saving';
  amount: number;
  merchant: string;
  note: string;
  date: string; // YYYY-MM-DD
  is_recurring: number | boolean;
  recurrence: 'weekly' | 'monthly' | 'yearly' | null;
  worth_it: 'worth' | 'regret' | null;
}

export interface CategoryMeta {
  id: number;
  name: string;
  kind: 'need' | 'want' | 'saving';
}

export interface DetectedSuggestion {
  type:
    | 'subscription_leak'
    | 'recurring_charge'
    | 'category_spike'
    | 'wants_overspend'
    | 'small_expense_leak'
    | 'regret_pattern';
  title: string;
  detail: string;
  reason: string;
  monthly_saving: number;
  yearly_saving: number;
  confidence: 'low' | 'medium' | 'high';
  alternative_hint: string;
  trigger_expense_ids: number[];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let alternativesCache: Record<string, string> | null = null;

export function getAlternativesMap(): Record<string, string> {
  if (alternativesCache) return alternativesCache;
  try {
    const filePath = path.resolve(__dirname, 'alternatives.json');
    const raw = fs.readFileSync(filePath, 'utf-8');
    alternativesCache = JSON.parse(raw) as Record<string, string>;
    return alternativesCache;
  } catch {
    return {};
  }
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function daysBetween(a: string, b: string): number {
  const da = new Date(a + 'T00:00:00Z').getTime();
  const db = new Date(b + 'T00:00:00Z').getTime();
  return Math.abs(db - da) / (1000 * 60 * 60 * 24);
}

function monthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

function getPreviousMonths(refDate: Date, count: number): string[] {
  const res: string[] = [];
  for (let i = 1; i <= count; i++) {
    const d = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth() - i, 1));
    res.push(d.toISOString().slice(0, 7));
  }
  return res;
}

function normalizeMerchant(m: string): string {
  return m.toLowerCase().trim().replace(/\s+/g, ' ');
}

function groupByMerchant(expenses: AnalysisExpense[]): Map<string, AnalysisExpense[]> {
  const map = new Map<string, AnalysisExpense[]>();
  for (const exp of expenses) {
    const key = normalizeMerchant(exp.merchant);
    const arr = map.get(key) || [];
    arr.push(exp);
    map.set(key, arr);
  }
  for (const [, arr] of map) {
    arr.sort((a, b) => a.date.localeCompare(b.date));
  }
  return map;
}

function isRegularInterval(sortedExps: AnalysisExpense[]): { regular: boolean; avgDays: number; cycle: 'weekly' | 'monthly' | 'yearly' } {
  if (sortedExps.length < 2) return { regular: false, avgDays: 0, cycle: 'monthly' };
  const gaps: number[] = [];
  for (let i = 1; i < sortedExps.length; i++) {
    gaps.push(daysBetween(sortedExps[i - 1].date, sortedExps[i].date));
  }
  const avgDays = gaps.reduce((s, g) => s + g, 0) / gaps.length;
  if (avgDays >= 5 && avgDays <= 9.5) {
    const ok = gaps.every((g) => g >= 4 && g <= 11);
    return { regular: ok, avgDays, cycle: 'weekly' };
  }
  if (avgDays >= 24 && avgDays <= 36) {
    const ok = gaps.every((g) => g >= 20 && g <= 40);
    return { regular: ok, avgDays, cycle: 'monthly' };
  }
  if (avgDays >= 350 && avgDays <= 380) {
    return { regular: true, avgDays, cycle: 'yearly' };
  }
  return { regular: false, avgDays, cycle: 'monthly' };
}

function toMonthly(amount: number, cycle: 'weekly' | 'monthly' | 'yearly'): number {
  if (cycle === 'weekly') return round2(amount * 4.33);
  if (cycle === 'yearly') return round2(amount / 12);
  return round2(amount);
}

/**
 * 1. Subscription Leak Detector
 * Finds merchants charged at regular intervals in non-essential/subscription categories;
 * flags duplicates in the same category, price increases, or charges lacking any positive 'worth' signal.
 */
export function detectSubscriptionLeaks(
  expenses: AnalysisExpense[],
  categories: CategoryMeta[],
  referenceDate: Date = new Date()
): DetectedSuggestion[] {
  const alts = getAlternativesMap();
  const byMerchant = groupByMerchant(expenses);
  const essentialCats = new Set(['Rent', 'Utilities', 'Groceries', 'Health', 'Education']);
  const results: DetectedSuggestion[] = [];

  interface SubCandidate {
    merchantKey: string;
    displayName: string;
    categoryName: string;
    monthlyCost: number;
    latestAmount: number;
    earliestAmount: number;
    hasPriceIncrease: boolean;
    hasUseSignal: boolean;
    ids: number[];
  }

  const candidates: SubCandidate[] = [];
  const refIso = referenceDate.toISOString().slice(0, 10);

  for (const [mKey, items] of byMerchant) {
    if (items.length < 2) continue;
    const latest = items[items.length - 1];
    if (daysBetween(latest.date, refIso) > 75) continue;
    if (essentialCats.has(latest.category_name)) continue;

    const interval = isRegularInterval(items);
    const isSubCat = latest.category_name === 'Subscriptions' || latest.category_name === 'Entertainment';
    const isMarkedRec = items.some((i) => Boolean(i.is_recurring));

    if (!interval.regular && !isSubCat && !isMarkedRec) continue;

    const amounts = items.map((i) => i.amount);
    const earliestAmount = amounts[0];
    const latestAmount = amounts[amounts.length - 1];
    const hasPriceIncrease = latestAmount >= earliestAmount * 1.1;
    const hasUseSignal = items.some((i) => i.worth_it === 'worth');
    const cycle = latest.recurrence || interval.cycle;
    const monthlyCost = toMonthly(latestAmount, cycle);

    candidates.push({
      merchantKey: mKey,
      displayName: latest.merchant,
      categoryName: latest.category_name,
      monthlyCost,
      latestAmount,
      earliestAmount,
      hasPriceIncrease,
      hasUseSignal,
      ids: items.map((i) => i.id),
    });
  }

  // Group candidates by category to detect overlapping duplicates (e.g. 2 streaming services)
  const byCategory = new Map<string, SubCandidate[]>();
  for (const c of candidates) {
    const arr = byCategory.get(c.categoryName) || [];
    arr.push(c);
    byCategory.set(c.categoryName, arr);
  }

  const flaggedKeys = new Set<string>();

  for (const [catName, group] of byCategory) {
    if (group.length >= 2) {
      // Flag overlapping subscriptions (keep the highest-worth or primary one, suggest cutting extras)
      const sorted = [...group].sort((a, b) => Number(a.hasUseSignal) - Number(b.hasUseSignal) || a.monthlyCost - b.monthlyCost);
      const duplicateNames = group.map((g) => g.displayName).join(' & ');
      const toTrim = sorted.slice(0, group.length - 1);
      const totalCut = round2(toTrim.reduce((s, c) => s + c.monthlyCost, 0));
      const triggerIds = toTrim.flatMap((c) => c.ids);
      toTrim.forEach((c) => flaggedKeys.add(c.merchantKey));

      results.push({
        type: 'subscription_leak',
        title: `Overlapping ${catName} plans (${duplicateNames})`,
        detail: `You have ${group.length} active recurring services in ${catName}. Keeping one and cancelling ${toTrim.map((t) => t.displayName).join(', ')} saves immediately.`,
        reason: `Duplicate recurring charges detected in ${catName} (${duplicateNames}).`,
        monthly_saving: totalCut,
        yearly_saving: round2(totalCut * 12),
        confidence: 'high',
        alternative_hint: alts[catName] || alts['Subscriptions'] || '',
        trigger_expense_ids: triggerIds,
      });
    }
  }

  for (const c of candidates) {
    if (flaggedKeys.has(c.merchantKey)) continue;
    if (c.hasPriceIncrease || (!c.hasUseSignal && (c.categoryName === 'Subscriptions' || c.ids.length >= 3))) {
      const reason = c.hasPriceIncrease
        ? `${c.displayName} increased from ${round2(c.earliestAmount)} to ${round2(c.latestAmount)} over recent billing cycles.`
        : `Charged ${c.ids.length} times at regular intervals with no active usage confirmation.`;
      results.push({
        type: 'subscription_leak',
        title: c.hasPriceIncrease
          ? `Price hike on ${c.displayName}`
          : `Review forgotten subscription: ${c.displayName}`,
        detail: c.hasPriceIncrease
          ? `${c.displayName} rose by ${Math.round(((c.latestAmount - c.earliestAmount) / c.earliestAmount) * 100)}%. Downgrade or cancel if underused.`
          : `${c.displayName} charges regularly without any confirmed value tag. Cancelling frees up monthly cash.`,
        reason,
        monthly_saving: c.monthlyCost,
        yearly_saving: round2(c.monthlyCost * 12),
        confidence: c.hasPriceIncrease ? 'high' : 'medium',
        alternative_hint: alts['Subscriptions'] || '',
        trigger_expense_ids: c.ids,
      });
    }
  }

  void categories;
  return results;
}

/**
 * 2. Recurring Charge Detector
 * Same merchant and similar amount repeated 3+ times in a regular cycle.
 */
export function detectRecurringCharges(
  expenses: AnalysisExpense[],
  _categories: CategoryMeta[],
  referenceDate: Date = new Date()
): DetectedSuggestion[] {
  const alts = getAlternativesMap();
  const byMerchant = groupByMerchant(expenses);
  const essentialCats = new Set(['Rent', 'Utilities', 'Groceries', 'Health', 'Education']);
  const results: DetectedSuggestion[] = [];
  const refIso = referenceDate.toISOString().slice(0, 10);

  for (const [, items] of byMerchant) {
    if (items.length < 3) continue;
    const latest = items[items.length - 1];
    if (essentialCats.has(latest.category_name)) continue;
    if (latest.category_name === 'Subscriptions') continue; // Covered by subscription leak detector
    if (daysBetween(latest.date, refIso) > 75) continue;

    const avgAmt = items.reduce((s, i) => s + i.amount, 0) / items.length;
    if (avgAmt <= 0) continue;
    const similarAmount = items.every((i) => Math.abs(i.amount - avgAmt) / avgAmt <= 0.15);
    const interval = isRegularInterval(items);

    if (similarAmount && interval.regular) {
      const monthly = toMonthly(avgAmt, interval.cycle);
      results.push({
        type: 'recurring_charge',
        title: `Recurring ${interval.cycle} charge: ${latest.merchant}`,
        detail: `${latest.merchant} repeats ${items.length} times (~${round2(avgAmt)} every ${Math.round(interval.avgDays)} days).`,
        reason: `Detected ${items.length} regular ${interval.cycle} payments of similar amount to ${latest.merchant}.`,
        monthly_saving: monthly,
        yearly_saving: round2(monthly * 12),
        confidence: items.length >= 4 ? 'high' : 'medium',
        alternative_hint: alts[latest.category_name] || alts['Subscriptions'] || '',
        trigger_expense_ids: items.map((i) => i.id),
      });
    }
  }

  return results;
}

/**
 * 3. Spike Detector
 * Category total this month > 1.4x the user's 3-month average.
 */
export function detectSpikes(
  expenses: AnalysisExpense[],
  categories: CategoryMeta[],
  referenceDate: Date = new Date()
): DetectedSuggestion[] {
  const alts = getAlternativesMap();
  const currentMonth = referenceDate.toISOString().slice(0, 7);
  const prevMonths = getPreviousMonths(referenceDate, 3);
  const results: DetectedSuggestion[] = [];

  for (const cat of categories) {
    if (cat.name === 'Rent') continue;
    const catExps = expenses.filter((e) => e.category_id === cat.id);
    const curItems = catExps.filter((e) => monthKey(e.date) === currentMonth);
    const curTotal = curItems.reduce((s, e) => s + e.amount, 0);
    if (curTotal <= 0) continue;

    const prevTotals = prevMonths.map((m) =>
      catExps.filter((e) => monthKey(e.date) === m).reduce((s, e) => s + e.amount, 0)
    );
    const nonZeroPrev = prevTotals.filter((t) => t > 0);
    if (nonZeroPrev.length === 0) continue;

    const threeMonthAvg = prevTotals.reduce((s, t) => s + t, 0) / 3;
    if (threeMonthAvg <= 0) continue;

    const ratio = curTotal / threeMonthAvg;
    if (ratio > 1.4) {
      const excess = round2(curTotal - threeMonthAvg);
      results.push({
        type: 'category_spike',
        title: `${cat.name} spending spike (${ratio.toFixed(1)}x normal)`,
        detail: `You spent ${round2(curTotal)} on ${cat.name} this month vs your 3-month average of ${round2(threeMonthAvg)}. Trimming back to baseline saves ${excess}/mo.`,
        reason: `${cat.name} is ${Math.round((ratio - 1) * 100)}% above your 3-month average.`,
        monthly_saving: excess,
        yearly_saving: round2(excess * 12),
        confidence: ratio >= 1.75 ? 'high' : 'medium',
        alternative_hint: alts[cat.name] || '',
        trigger_expense_ids: curItems.map((i) => i.id),
      });
    }
  }

  return results;
}

/**
 * 4. Wants-Overspend Detector
 * Wants exceed 30% of total spending in the current month.
 */
export function detectWantsOverspend(
  expenses: AnalysisExpense[],
  _categories: CategoryMeta[],
  referenceDate: Date = new Date()
): DetectedSuggestion[] {
  const alts = getAlternativesMap();
  const currentMonth = referenceDate.toISOString().slice(0, 7);
  let monthExps = expenses.filter((e) => monthKey(e.date) === currentMonth);
  if (monthExps.length === 0) {
    // fallback to all expenses if analyzing a synthetic window
    monthExps = expenses;
  }
  const totalSpend = monthExps.reduce((s, e) => s + e.amount, 0);
  if (totalSpend <= 0) return [];

  const wantExps = monthExps.filter((e) => e.category_kind === 'want');
  const wantsTotal = wantExps.reduce((s, e) => s + e.amount, 0);
  const wantShare = wantsTotal / totalSpend;

  if (wantShare > 0.3) {
    const excess = round2(wantsTotal - totalSpend * 0.3);
    if (excess <= 0) return [];
    const pct = Math.round(wantShare * 100);
    return [
      {
        type: 'wants_overspend',
        title: `Wants are ${pct}% of spending (target <= 30%)`,
        detail: `Discretionary categories make up ${pct}% of your spending. Bringing wants down to the 30% rule frees ${excess} every month.`,
        reason: `Wants total (${round2(wantsTotal)}) exceeds 30% of total spending (${round2(totalSpend)}).`,
        monthly_saving: excess,
        yearly_saving: round2(excess * 12),
        confidence: pct >= 45 ? 'high' : 'medium',
        alternative_hint: alts['Dining Out'] || alts['Shopping'] || '',
        trigger_expense_ids: wantExps.slice(0, 10).map((e) => e.id),
      },
    ];
  }
  return [];
}

/**
 * 5. Small-Expense Detector
 * Frequent low-value purchases (< 10% of average expense) at the same merchant or category;
 * computes projected monthly & yearly total.
 */
export function detectSmallExpenses(
  expenses: AnalysisExpense[],
  _categories: CategoryMeta[],
  referenceDate: Date = new Date()
): DetectedSuggestion[] {
  if (expenses.length < 5) return [];
  const alts = getAlternativesMap();
  const avgExpense = expenses.reduce((s, e) => s + e.amount, 0) / expenses.length;
  const threshold = Math.max(0.01, avgExpense * 0.1);

  const cutoff = new Date(referenceDate);
  cutoff.setUTCDate(cutoff.getUTCDate() - 60);
  const cutoffIso = cutoff.toISOString().slice(0, 10);

  const recentSmall = expenses.filter((e) => e.date >= cutoffIso && e.amount <= threshold);
  if (recentSmall.length < 4) return [];

  // Group by merchant first, then by category for remaining items
  const byMerchant = groupByMerchant(recentSmall);
  const results: DetectedSuggestion[] = [];
  const usedIds = new Set<number>();

  for (const [, items] of byMerchant) {
    if (items.length >= 4) {
      const spanDays = Math.max(30, daysBetween(items[0].date, referenceDate.toISOString().slice(0, 10)));
      const sum = items.reduce((s, i) => s + i.amount, 0);
      const monthly = round2((sum / spanDays) * 30);
      items.forEach((i) => usedIds.add(i.id));
      results.push({
        type: 'small_expense_leak',
        title: `Frequent small buys at ${items[0].merchant} (${items.length}x)`,
        detail: `${items.length} small purchases under ${round2(threshold)} add up to ${monthly}/mo (${round2(monthly * 12)}/yr).`,
        reason: `Micro-purchases at ${items[0].merchant} repeated ${items.length} times in the past 60 days.`,
        monthly_saving: monthly,
        yearly_saving: round2(monthly * 12),
        confidence: items.length >= 8 ? 'high' : 'medium',
        alternative_hint: alts['Small Expenses'] || alts[items[0].category_name] || '',
        trigger_expense_ids: items.map((i) => i.id),
      });
    }
  }

  // Also check overall category micro-spends not already captured
  const remaining = recentSmall.filter((e) => !usedIds.has(e.id));
  if (remaining.length >= 4) {
    const byCat = new Map<string, AnalysisExpense[]>();
    for (const e of remaining) {
      const arr = byCat.get(e.category_name) || [];
      arr.push(e);
      byCat.set(e.category_name, arr);
    }
    for (const [catName, items] of byCat) {
      if (items.length >= 4) {
        items.sort((a, b) => a.date.localeCompare(b.date));
        const spanDays = Math.max(30, daysBetween(items[0].date, referenceDate.toISOString().slice(0, 10)));
        const sum = items.reduce((s, i) => s + i.amount, 0);
        const monthly = round2((sum / spanDays) * 30);
        results.push({
          type: 'small_expense_leak',
          title: `Small daily ${catName} leaks (${items.length} purchases)`,
          detail: `${items.length} low-value ${catName} purchases project to ${monthly}/mo (${round2(monthly * 12)}/yr).`,
          reason: `Frequent low-value ${catName} transactions under ${round2(threshold)}.`,
          monthly_saving: monthly,
          yearly_saving: round2(monthly * 12),
          confidence: 'medium',
          alternative_hint: alts['Small Expenses'] || alts[catName] || '',
          trigger_expense_ids: items.map((i) => i.id),
        });
      }
    }
  }

  return results;
}

/**
 * 6. Regret Detector
 * Categories or merchants with most expenses tagged 'regret'.
 */
export function detectRegrets(
  expenses: AnalysisExpense[],
  _categories: CategoryMeta[],
  referenceDate: Date = new Date()
): DetectedSuggestion[] {
  const alts = getAlternativesMap();
  const regrets = expenses.filter((e) => e.worth_it === 'regret');
  if (regrets.length === 0) return [];

  const byCat = new Map<string, AnalysisExpense[]>();
  for (const r of regrets) {
    const arr = byCat.get(r.category_name) || [];
    arr.push(r);
    byCat.set(r.category_name, arr);
  }

  const results: DetectedSuggestion[] = [];
  for (const [catName, items] of byCat) {
    if (items.length < 2 && regrets.length >= 2) continue;
    items.sort((a, b) => a.date.localeCompare(b.date));
    const spanMonths = Math.max(
      1,
      Math.min(6, Math.ceil(daysBetween(items[0].date, referenceDate.toISOString().slice(0, 10)) / 30))
    );
    const totalRegret = items.reduce((s, i) => s + i.amount, 0);
    const monthly = round2(totalRegret / spanMonths);
    const topMerchants = Array.from(new Set(items.map((i) => i.merchant))).slice(0, 3).join(', ');

    results.push({
      type: 'regret_pattern',
      title: `Regretted ${catName} spend (${items.length} items)`,
      detail: `You tagged ${items.length} ${catName} purchases (${topMerchants}) as "Regret", costing ${monthly}/mo on average.`,
      reason: `${items.length} expenses in ${catName} marked as regret.`,
      monthly_saving: monthly,
      yearly_saving: round2(monthly * 12),
      confidence: items.length >= 3 ? 'high' : 'medium',
      alternative_hint: alts['Regret'] || alts[catName] || '',
      trigger_expense_ids: items.map((i) => i.id),
    });
  }

  return results;
}

/**
 * Runs all 6 detectors and ranks suggestions by monthly_saving descending.
 */
export function analyzeSpending(
  expenses: AnalysisExpense[],
  categories: CategoryMeta[],
  referenceDate: Date = new Date()
): DetectedSuggestion[] {
  const all: DetectedSuggestion[] = [
    ...detectSubscriptionLeaks(expenses, categories, referenceDate),
    ...detectRecurringCharges(expenses, categories, referenceDate),
    ...detectSpikes(expenses, categories, referenceDate),
    ...detectWantsOverspend(expenses, categories, referenceDate),
    ...detectSmallExpenses(expenses, categories, referenceDate),
    ...detectRegrets(expenses, categories, referenceDate),
  ];

  return all
    .filter((s) => s.monthly_saving > 0)
    .sort((a, b) => b.monthly_saving - a.monthly_saving);
}
