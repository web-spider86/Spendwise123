export type ThemeMode = 'system' | 'light' | 'dark' | 'creative';
export type CreativePalette = 'emerald-bazaar' | 'indigo-atelier' | 'midnight-jade' | 'saffron-dusk';

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  currency: string;
  monthly_income: number;
  plan: 'free' | 'premium';
  theme: ThemeMode;
  creative_palette: CreativePalette | string;
  accent_color: string;
  daily_limit: number | null;
  weekly_limit: number | null;
  cooling_off_threshold: number;
  onboarding_completed: boolean;
  has_pin: boolean;
  family_code: string | null;
  created_at: string;
}

export interface AccountItem {
  id: number;
  user_id: number;
  name: string;
  type: 'cash' | 'bank' | 'wallet' | 'card';
  balance: number;
}

export interface CategoryItem {
  id: number;
  user_id: number | null;
  name: string;
  icon: string;
  color: string;
  kind: 'need' | 'want' | 'saving';
}

export interface ExpenseItem {
  id: number;
  user_id: number;
  account_id: number;
  category_id: number;
  amount: number;
  merchant: string;
  note: string;
  date: string;
  is_recurring: number | boolean;
  recurrence: 'weekly' | 'monthly' | 'yearly' | null;
  next_due_date: string | null;
  worth_it: 'worth' | 'regret' | null;
  category_name?: string;
  category_color?: string;
  category_kind?: 'need' | 'want' | 'saving';
  account_name?: string;
  account_type?: string;
}

export interface SuggestionItem {
  id: number;
  type: string;
  title: string;
  detail: string;
  reason: string;
  monthly_saving: number;
  yearly_saving: number;
  confidence: 'low' | 'medium' | 'high';
  alternative_hint: string;
  trigger_expense_ids: number[];
  triggers?: Array<{ id: number; merchant: string; amount: number; date: string }>;
  status: 'new' | 'accepted' | 'dismissed' | 'snoozed';
  snoozed_until: string | null;
  goal_id: number | null;
}

export interface GoalItem {
  id: number;
  name: string;
  target_amount: number;
  saved_amount: number;
  target_date: string;
  linked_cuts?: Array<{ id: number; title: string; monthly_saving: number }>;
  linked_monthly_cut?: number;
  months_needed?: number | null;
  predicted_completion_date?: string | null;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}
