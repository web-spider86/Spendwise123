import { z } from 'zod';

export const signupSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  email: z.string().trim().email('Valid email is required').max(120),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  currency: z.string().trim().min(3).max(6).optional().default('PKR'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const updateSettingsSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  currency: z.string().trim().min(3).max(6).optional(),
  monthly_income: z.number().min(0).max(1e9).optional(),
  plan: z.enum(['free', 'premium']).optional(),
  theme: z.enum(['system', 'light', 'dark', 'creative']).optional(),
  creative_palette: z.string().trim().min(1).max(40).optional(),
  accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  daily_limit: z.number().min(0).max(1e9).nullable().optional(),
  weekly_limit: z.number().min(0).max(1e9).nullable().optional(),
  cooling_off_threshold: z.number().min(0).max(1e9).optional(),
  pin_hash: z.string().max(128).nullable().optional(),
  onboarding_completed: z.boolean().optional(),
  current_password: z.string().optional(),
  new_password: z.string().min(6).max(128).optional(),
  conversion_rate: z.number().positive().max(100000).optional(),
});

export const accountSchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(['cash', 'bank', 'wallet', 'card']),
  balance: z.number().min(-1e9).max(1e9),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1).max(40),
  icon: z.string().trim().min(1).max(32).default('CircleDot'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0f766e'),
  kind: z.enum(['need', 'want', 'saving']),
});

export const expenseSchema = z.object({
  account_id: z.number().int().positive(),
  category_id: z.number().int().positive(),
  amount: z.number().positive('Amount must be greater than 0').max(1e9),
  merchant: z.string().trim().min(1, 'Merchant is required').max(100),
  note: z.string().trim().max(240).optional().default(''),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  is_recurring: z.boolean().optional().default(false),
  recurrence: z.enum(['weekly', 'monthly', 'yearly']).nullable().optional().default(null),
  worth_it: z.enum(['worth', 'regret']).nullable().optional().default(null),
});

export const expensePatchSchema = expenseSchema.partial();

export const budgetUpsertSchema = z.object({
  category_id: z.number().int().positive(),
  monthly_limit: z.number().min(0).max(1e9),
});

export const goalSchema = z.object({
  name: z.string().trim().min(1).max(80),
  target_amount: z.number().positive().max(1e9),
  saved_amount: z.number().min(0).max(1e9).optional().default(0),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const goalContributionSchema = z.object({
  amount: z.number().positive().max(1e9),
});

export const suggestionStatusSchema = z.object({
  status: z.enum(['new', 'accepted', 'dismissed', 'snoozed']),
  goal_id: z.number().int().positive().nullable().optional(),
  snooze_days: z.number().int().min(1).max(90).optional().default(7),
});

export const simulatorApplySchema = z.object({
  reductions: z.array(
    z.object({
      category_id: z.number().int().positive(),
      new_limit: z.number().min(0).max(1e9),
    })
  ),
});

export const wishlistSchema = z.object({
  category_id: z.number().int().positive(),
  account_id: z.number().int().positive(),
  amount: z.number().positive().max(1e9),
  merchant: z.string().trim().min(1).max(100),
  note: z.string().trim().max(240).optional().default(''),
  hours: z.number().int().min(1).max(168).optional().default(24),
});

export const csvImportSchema = z.object({
  account_id: z.number().int().positive(),
  rows: z
    .array(
      z.object({
        amount: z.number().positive(),
        merchant: z.string().trim().min(1).max(100),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        note: z.string().max(240).optional().default(''),
        category_id: z.number().int().positive().optional(),
      })
    )
    .min(1)
    .max(500),
});

export const familyInviteSchema = z.object({
  member_email: z.string().trim().email().optional().default(''),
  category_ids: z.array(z.number().int().positive()).min(1, 'Select at least one category'),
});

export const familyJoinSchema = z.object({
  invite_code: z.string().trim().min(4).max(20),
});

export const chatMessageSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

export function parseBody<T>(schema: z.ZodSchema<T>, data: unknown): { ok: true; data: T } | { ok: false; error: string } {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    return { ok: false, error: first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'Invalid input' };
  }
  return { ok: true, data: result.data };
}
