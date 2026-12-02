import { describe, expect, it } from 'vitest';
import {
  autoCategorize,
  parseVoiceExpense,
  type CategoryInfo,
} from '../server/src/analysis/categorizer.js';
import {
  analyzeSpending,
  detectRecurringCharges,
  detectRegrets,
  detectSmallExpenses,
  detectSpikes,
  detectSubscriptionLeaks,
  detectWantsOverspend,
  type AnalysisExpense,
  type CategoryMeta,
} from '../server/src/analysis/detectors.js';

const CATEGORIES: CategoryMeta[] = [
  { id: 1, name: 'Rent', kind: 'need' },
  { id: 2, name: 'Groceries', kind: 'need' },
  { id: 3, name: 'Transport', kind: 'need' },
  { id: 4, name: 'Dining Out', kind: 'want' },
  { id: 5, name: 'Food Delivery', kind: 'want' },
  { id: 6, name: 'Subscriptions', kind: 'want' },
  { id: 7, name: 'Shopping', kind: 'want' },
  { id: 8, name: 'Personal Care', kind: 'want' },
  { id: 9, name: 'Other', kind: 'want' },
];

const REF_DATE = new Date('2026-12-02T12:00:00Z');

describe('SpendWise Detectors', () => {
  it('detects overlapping subscriptions and price increases', () => {
    const expenses: AnalysisExpense[] = [
      { id: 1, category_id: 6, category_name: 'Subscriptions', category_kind: 'want', amount: 1500, merchant: 'Netflix', note: '', date: '2026-10-05', is_recurring: 1, recurrence: 'monthly', worth_it: null },
      { id: 2, category_id: 6, category_name: 'Subscriptions', category_kind: 'want', amount: 1500, merchant: 'Netflix', note: '', date: '2026-11-05', is_recurring: 1, recurrence: 'monthly', worth_it: null },
      { id: 3, category_id: 6, category_name: 'Subscriptions', category_kind: 'want', amount: 1200, merchant: 'Amazon Prime', note: '', date: '2026-10-09', is_recurring: 1, recurrence: 'monthly', worth_it: null },
      { id: 4, category_id: 6, category_name: 'Subscriptions', category_kind: 'want', amount: 1200, merchant: 'Amazon Prime', note: '', date: '2026-11-09', is_recurring: 1, recurrence: 'monthly', worth_it: null },
    ];
    const res = detectSubscriptionLeaks(expenses, CATEGORIES, REF_DATE);
    expect(res.length).toBeGreaterThanOrEqual(1);
    expect(res[0].type).toBe('subscription_leak');
    expect(res[0].monthly_saving).toBeGreaterThan(0);
  });

  it('detects recurring charges outside Subscriptions category', () => {
    const expenses: AnalysisExpense[] = [
      { id: 10, category_id: 8, category_name: 'Personal Care', category_kind: 'want', amount: 4500, merchant: 'IronCore Gym', note: '', date: '2026-09-03', is_recurring: 1, recurrence: 'monthly', worth_it: null },
      { id: 11, category_id: 8, category_name: 'Personal Care', category_kind: 'want', amount: 4500, merchant: 'IronCore Gym', note: '', date: '2026-10-03', is_recurring: 1, recurrence: 'monthly', worth_it: null },
      { id: 12, category_id: 8, category_name: 'Personal Care', category_kind: 'want', amount: 4500, merchant: 'IronCore Gym', note: '', date: '2026-11-03', is_recurring: 1, recurrence: 'monthly', worth_it: null },
    ];
    const res = detectRecurringCharges(expenses, CATEGORIES, REF_DATE);
    expect(res).toHaveLength(1);
    expect(res[0].monthly_saving).toBe(4500);
  });

  it('detects category spending spikes (> 1.4x 3-month average)', () => {
    const expenses: AnalysisExpense[] = [
      { id: 20, category_id: 5, category_name: 'Food Delivery', category_kind: 'want', amount: 3000, merchant: 'Foodpanda', note: '', date: '2026-09-10', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 21, category_id: 5, category_name: 'Food Delivery', category_kind: 'want', amount: 3000, merchant: 'Foodpanda', note: '', date: '2026-10-10', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 22, category_id: 5, category_name: 'Food Delivery', category_kind: 'want', amount: 3000, merchant: 'Foodpanda', note: '', date: '2026-11-10', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 23, category_id: 5, category_name: 'Food Delivery', category_kind: 'want', amount: 9000, merchant: 'Foodpanda', note: '', date: '2026-12-01', is_recurring: 0, recurrence: null, worth_it: null },
    ];
    const res = detectSpikes(expenses, CATEGORIES, REF_DATE);
    expect(res).toHaveLength(1);
    expect(res[0].type).toBe('category_spike');
    expect(res[0].monthly_saving).toBe(6000);
  });

  it('detects wants overspend above 30%', () => {
    const expenses: AnalysisExpense[] = [
      { id: 30, category_id: 1, category_name: 'Rent', category_kind: 'need', amount: 4000, merchant: 'Landlord', note: '', date: '2026-12-01', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 31, category_id: 7, category_name: 'Shopping', category_kind: 'want', amount: 6000, merchant: 'Daraz', note: '', date: '2026-12-02', is_recurring: 0, recurrence: null, worth_it: null },
    ];
    const res = detectWantsOverspend(expenses, CATEGORIES, REF_DATE);
    expect(res).toHaveLength(1);
    expect(res[0].monthly_saving).toBe(3000);
  });

  it('detects frequent small expense leaks', () => {
    const expenses: AnalysisExpense[] = [
      { id: 40, category_id: 1, category_name: 'Rent', category_kind: 'need', amount: 50000, merchant: 'Rent', note: '', date: '2026-11-01', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 41, category_id: 4, category_name: 'Dining Out', category_kind: 'want', amount: 250, merchant: 'Quetta Chai', note: '', date: '2026-11-05', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 42, category_id: 4, category_name: 'Dining Out', category_kind: 'want', amount: 250, merchant: 'Quetta Chai', note: '', date: '2026-11-10', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 43, category_id: 4, category_name: 'Dining Out', category_kind: 'want', amount: 250, merchant: 'Quetta Chai', note: '', date: '2026-11-15', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 44, category_id: 4, category_name: 'Dining Out', category_kind: 'want', amount: 250, merchant: 'Quetta Chai', note: '', date: '2026-11-20', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 45, category_id: 4, category_name: 'Dining Out', category_kind: 'want', amount: 250, merchant: 'Quetta Chai', note: '', date: '2026-11-25', is_recurring: 0, recurrence: null, worth_it: null },
    ];
    const res = detectSmallExpenses(expenses, CATEGORIES, REF_DATE);
    expect(res.length).toBeGreaterThanOrEqual(1);
    expect(res[0].type).toBe('small_expense_leak');
    expect(res[0].yearly_saving).toBeCloseTo(res[0].monthly_saving * 12, 1);
  });

  it('detects regret-tagged spending patterns and ranks all suggestions descending', () => {
    const expenses: AnalysisExpense[] = [
      { id: 50, category_id: 7, category_name: 'Shopping', category_kind: 'want', amount: 5000, merchant: 'Daraz', note: '', date: '2026-11-20', is_recurring: 0, recurrence: null, worth_it: 'regret' },
      { id: 51, category_id: 7, category_name: 'Shopping', category_kind: 'want', amount: 3000, merchant: 'Outfitters', note: '', date: '2026-11-25', is_recurring: 0, recurrence: null, worth_it: 'regret' },
      { id: 52, category_id: 1, category_name: 'Rent', category_kind: 'need', amount: 10000, merchant: 'Rent', note: '', date: '2026-12-01', is_recurring: 0, recurrence: null, worth_it: null },
      { id: 53, category_id: 5, category_name: 'Food Delivery', category_kind: 'want', amount: 12000, merchant: 'Foodpanda', note: '', date: '2026-12-02', is_recurring: 0, recurrence: null, worth_it: null },
    ];
    const regrets = detectRegrets(expenses, CATEGORIES, REF_DATE);
    expect(regrets).toHaveLength(1);
    expect(regrets[0].type).toBe('regret_pattern');

    const ranked = analyzeSpending(expenses, CATEGORIES, REF_DATE);
    expect(ranked.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1].monthly_saving).toBeGreaterThanOrEqual(ranked[i].monthly_saving);
    }
  });
});

describe('Auto-categorizer & Voice Parser', () => {
  const catList: CategoryInfo[] = CATEGORIES.map((c) => ({ id: c.id, name: c.name, kind: c.kind }));

  it('categorizes Pakistani and international merchants accurately', () => {
    expect(autoCategorize('Careem Ride', '', catList)?.name).toBe('Transport');
    expect(autoCategorize('Foodpanda', 'dinner', catList)?.name).toBe('Food Delivery');
    expect(autoCategorize('Netflix', '', catList)?.name).toBe('Subscriptions');
    expect(autoCategorize('Imtiaz Super Market', '', catList)?.name).toBe('Groceries');
  });

  it('prioritizes user-learned rules over defaults', () => {
    const learned = [{ keyword: 'special hub', category_id: 2, hits: 3 }];
    expect(autoCategorize('Special Hub', '', catList, learned)?.name).toBe('Groceries');
  });

  it('parses spoken expense strings into amount, merchant, and category', () => {
    const parsed = parseVoiceExpense('spent 500 on lunch at quetta chai', catList);
    expect(parsed.amount).toBe(500);
    expect(parsed.category_name).toBe('Dining Out');
  });
});
