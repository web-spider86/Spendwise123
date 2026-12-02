import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import crypto from 'crypto';
import express, { type Express, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type Database from 'better-sqlite3';
import {
  clearAuthCookie,
  createRequireAuth,
  csrfOriginCheck,
  setAuthCookie,
  signAuthToken,
  type AuthedRequest,
} from './auth.js';
import {
  autoCategorize,
  learnCategorizationRule,
  parseVoiceExpense,
  type CategoryInfo,
  type LearnedRule,
} from './analysis/categorizer.js';
import { generateFinancialAdvisorReply } from './chatbot.js';
import { computeNextDueDate, processRecurringExpenses } from './recurring.js';
import { awardBadges, refreshUserSuggestions } from './suggestionsSync.js';
import {
  accountSchema,
  budgetUpsertSchema,
  categorySchema,
  chatMessageSchema,
  csvImportSchema,
  expensePatchSchema,
  expenseSchema,
  familyInviteSchema,
  familyJoinSchema,
  goalContributionSchema,
  goalSchema,
  loginSchema,
  parseBody,
  signupSchema,
  simulatorApplySchema,
  suggestionStatusSchema,
  updateSettingsSchema,
  wishlistSchema,
} from './validate.js';

function sanitizeUser(row: Record<string, unknown>) {
  const { password_hash: _pw, pin_hash, ...rest } = row;
  return {
    ...rest,
    onboarding_completed: Boolean(row.onboarding_completed),
    has_pin: Boolean(pin_hash),
  };
}

function getUserCategories(db: Database.Database, userId: number): CategoryInfo[] {
  return db
    .prepare('SELECT id, name, kind FROM categories WHERE user_id IS NULL OR user_id = ?')
    .all(userId) as CategoryInfo[];
}

function getUserRules(db: Database.Database, userId: number): LearnedRule[] {
  return db
    .prepare('SELECT keyword, category_id, hits FROM categorization_rules WHERE user_id = ?')
    .all(userId) as LearnedRule[];
}

export function createApp(db: Database.Database, options?: { disableRateLimit?: boolean }): Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const appUrl = process.env.APP_URL;
        const allowed =
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:') ||
          (appUrl && origin === appUrl) ||
          /^https:\/\/[a-z0-9-]+\.[a-z0-9.-]*run\.app$/i.test(origin);
        callback(null, Boolean(allowed));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', csrfOriginCheck);

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: options?.disableRateLimit ? 10000 : 80,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please wait a few minutes.' },
  });

  const requireAuth = createRequireAuth(db);

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // --- AUTH ---
  app.post('/api/auth/signup', authLimiter, (req, res) => {
    const parsed = parseBody(signupSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { name, email, password, currency } = parsed.data;
    const normalizedEmail = email.toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const familyCode = `SW-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const insertUser = db.prepare(
      `INSERT INTO users (name, email, password_hash, currency, plan, theme, family_code)
       VALUES (?, ?, ?, ?, 'free', 'system', ?)`
    );
    const info = insertUser.run(name, normalizedEmail, passwordHash, currency.toUpperCase(), familyCode);
    const userId = Number(info.lastInsertRowid);

    // Default starter accounts
    const insAcc = db.prepare('INSERT INTO accounts (user_id, name, type, balance) VALUES (?, ?, ?, ?)');
    insAcc.run(userId, 'Cash Pocket', 'cash', 0);
    insAcc.run(userId, 'Primary Bank', 'bank', 0);

    const token = signAuthToken({ userId, email: normalizedEmail });
    setAuthCookie(req, res, token);

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
    return res.status(201).json({ user: sanitizeUser(userRow) });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const parsed = parseBody(loginSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { email, password } = parsed.data;
    const userRow = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.toLowerCase()) as Record<string, unknown> | undefined;

    if (!userRow || !bcrypt.compareSync(password, String(userRow.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const userId = Number(userRow.id);
    processRecurringExpenses(db, userId);

    const token = signAuthToken({ userId, email: String(userRow.email) });
    setAuthCookie(req, res, token);

    return res.json({ user: sanitizeUser(userRow) });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearAuthCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as Record<string, unknown>;
    res.json({ user: sanitizeUser(userRow) });
  });

  // --- SETTINGS ---
  app.patch('/api/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(updateSettingsSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const userId = req.user!.id;
    const data = parsed.data;
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;

    if (data.new_password) {
      if (!data.current_password || !bcrypt.compareSync(data.current_password, String(current.password_hash))) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }
      const newHash = bcrypt.hashSync(data.new_password, 10);
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, userId);
    }

    const tx = db.transaction(() => {
      // Optional currency conversion across existing records
      if (data.currency && data.conversion_rate && data.conversion_rate !== 1) {
        const rate = data.conversion_rate;
        db.prepare('UPDATE accounts SET balance = ROUND(balance * ?, 2) WHERE user_id = ?').run(rate, userId);
        db.prepare('UPDATE expenses SET amount = ROUND(amount * ?, 2) WHERE user_id = ?').run(rate, userId);
        db.prepare('UPDATE budgets SET monthly_limit = ROUND(monthly_limit * ?, 2) WHERE user_id = ?').run(rate, userId);
        db.prepare('UPDATE goals SET target_amount = ROUND(target_amount * ?, 2), saved_amount = ROUND(saved_amount * ?, 2) WHERE user_id = ?').run(rate, rate, userId);
        db.prepare('UPDATE wishlist SET amount = ROUND(amount * ?, 2) WHERE user_id = ?').run(rate, userId);
        db.prepare('UPDATE users SET monthly_income = ROUND(monthly_income * ?, 2), cooling_off_threshold = ROUND(cooling_off_threshold * ?, 2), daily_limit = CASE WHEN daily_limit IS NOT NULL THEN ROUND(daily_limit * ?, 2) ELSE NULL END, weekly_limit = CASE WHEN weekly_limit IS NOT NULL THEN ROUND(weekly_limit * ?, 2) ELSE NULL END WHERE id = ?').run(rate, rate, rate, rate, userId);
      }

      const fields: string[] = [];
      const values: unknown[] = [];
      const setCol = (col: string, val: unknown) => {
        fields.push(`${col} = ?`);
        values.push(val);
      };

      if (data.name !== undefined) setCol('name', data.name);
      if (data.currency !== undefined) setCol('currency', data.currency.toUpperCase());
      if (data.monthly_income !== undefined) setCol('monthly_income', data.monthly_income);
      if (data.plan !== undefined) setCol('plan', data.plan);
      if (data.theme !== undefined) setCol('theme', data.theme);
      if (data.creative_palette !== undefined) setCol('creative_palette', data.creative_palette);
      if (data.accent_color !== undefined) setCol('accent_color', data.accent_color);
      if (data.daily_limit !== undefined) setCol('daily_limit', data.daily_limit);
      if (data.weekly_limit !== undefined) setCol('weekly_limit', data.weekly_limit);
      if (data.cooling_off_threshold !== undefined) setCol('cooling_off_threshold', data.cooling_off_threshold);
      if (data.pin_hash !== undefined) setCol('pin_hash', data.pin_hash);
      if (data.onboarding_completed !== undefined) setCol('onboarding_completed', data.onboarding_completed ? 1 : 0);

      if (fields.length > 0) {
        values.push(userId);
        db.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).run(...values);
      }
    });

    tx();
    if (data.conversion_rate && data.conversion_rate !== 1) {
      refreshUserSuggestions(db, userId);
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
    res.json({ user: sanitizeUser(updated) });
  });

  app.post('/api/settings/verify-pin', requireAuth, (req: AuthedRequest, res: Response) => {
    const pinHash = typeof req.body?.pin_hash === 'string' ? req.body.pin_hash : '';
    const row = db.prepare('SELECT pin_hash FROM users WHERE id = ?').get(req.user!.id) as { pin_hash: string | null };
    if (!row.pin_hash) return res.json({ valid: true });
    res.json({ valid: row.pin_hash === pinHash });
  });

  app.get('/api/settings/export-all', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
    const payload = {
      exportedAt: new Date().toISOString(),
      user: sanitizeUser(userRow),
      accounts: db.prepare('SELECT * FROM accounts WHERE user_id = ?').all(userId),
      categories: db.prepare('SELECT * FROM categories WHERE user_id IS NULL OR user_id = ?').all(userId),
      expenses: db.prepare('SELECT * FROM expenses WHERE user_id = ? ORDER BY date DESC').all(userId),
      budgets: db.prepare('SELECT * FROM budgets WHERE user_id = ?').all(userId),
      goals: db.prepare('SELECT * FROM goals WHERE user_id = ?').all(userId),
      suggestions: db.prepare('SELECT * FROM suggestions WHERE user_id = ?').all(userId),
      wishlist: db.prepare('SELECT * FROM wishlist WHERE user_id = ?').all(userId),
      badges: db.prepare('SELECT * FROM badges WHERE user_id = ?').all(userId),
    };
    res.json(payload);
  });

  app.delete('/api/settings/account', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user!.id);
    clearAuthCookie(req, res);
    res.json({ ok: true });
  });

  // --- ACCOUNTS ---
  app.get('/api/accounts', requireAuth, (req: AuthedRequest, res: Response) => {
    const accounts = db
      .prepare('SELECT * FROM accounts WHERE user_id = ? ORDER BY id ASC')
      .all(req.user!.id);
    res.json({ accounts });
  });

  app.post('/api/accounts', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(accountSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const info = db
      .prepare('INSERT INTO accounts (user_id, name, type, balance) VALUES (?, ?, ?, ?)')
      .run(req.user!.id, parsed.data.name, parsed.data.type, parsed.data.balance);
    const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ account });
  });

  app.patch('/api/accounts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const parsed = parseBody(accountSchema.partial(), req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const existing = db.prepare('SELECT * FROM accounts WHERE id = ? AND user_id = ?').get(id, req.user!.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Account not found' });

    db.prepare('UPDATE accounts SET name = ?, type = ?, balance = ? WHERE id = ? AND user_id = ?').run(
      parsed.data.name ?? existing.name,
      parsed.data.type ?? existing.type,
      parsed.data.balance ?? existing.balance,
      id,
      req.user!.id
    );
    const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
    res.json({ account });
  });

  app.delete('/api/accounts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const count = db.prepare('SELECT COUNT(*) as cnt FROM accounts WHERE user_id = ?').get(req.user!.id) as {
      cnt: number;
    };
    if (count.cnt <= 1) {
      return res.status(400).json({ error: 'You must keep at least one account' });
    }
    const del = db.prepare('DELETE FROM accounts WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    if (del.changes === 0) return res.status(404).json({ error: 'Account not found' });
    res.json({ ok: true });
  });

  // --- CATEGORIES ---
  app.get('/api/categories', requireAuth, (req: AuthedRequest, res: Response) => {
    const categories = db
      .prepare('SELECT * FROM categories WHERE user_id IS NULL OR user_id = ? ORDER BY id ASC')
      .all(req.user!.id);
    res.json({ categories });
  });

  app.post('/api/categories', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(categorySchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const info = db
      .prepare('INSERT INTO categories (user_id, name, icon, color, kind) VALUES (?, ?, ?, ?, ?)')
      .run(req.user!.id, parsed.data.name, parsed.data.icon, parsed.data.color, parsed.data.kind);
    const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ category });
  });

  app.delete('/api/categories/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const del = db.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    if (del.changes === 0) return res.status(404).json({ error: 'Custom category not found' });
    res.json({ ok: true });
  });

  // --- EXPENSES ---
  app.get('/api/expenses', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
    const accountId = req.query.account_id ? Number(req.query.account_id) : null;
    const from = typeof req.query.from === 'string' ? req.query.from : '';
    const to = typeof req.query.to === 'string' ? req.query.to : '';
    const worthIt = typeof req.query.worth_it === 'string' ? req.query.worth_it : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'date_desc';

    const where: string[] = ['e.user_id = ?'];
    const params: unknown[] = [userId];

    if (q) {
      where.push('(LOWER(e.merchant) LIKE ? OR LOWER(e.note) LIKE ? OR LOWER(c.name) LIKE ?)');
      const pat = `%${q.toLowerCase()}%`;
      params.push(pat, pat, pat);
    }
    if (categoryId) {
      where.push('e.category_id = ?');
      params.push(categoryId);
    }
    if (accountId) {
      where.push('e.account_id = ?');
      params.push(accountId);
    }
    if (from) {
      where.push('e.date >= ?');
      params.push(from);
    }
    if (to) {
      where.push('e.date <= ?');
      params.push(to);
    }
    if (worthIt === 'worth' || worthIt === 'regret') {
      where.push('e.worth_it = ?');
      params.push(worthIt);
    }

    const orderMap: Record<string, string> = {
      date_desc: 'e.date DESC, e.id DESC',
      date_asc: 'e.date ASC, e.id ASC',
      amount_desc: 'e.amount DESC, e.date DESC',
      amount_asc: 'e.amount ASC, e.date DESC',
      merchant_asc: 'LOWER(e.merchant) ASC, e.date DESC',
    };
    const orderBy = orderMap[sort] || orderMap.date_desc;

    const rows = db
      .prepare(
        `SELECT e.*, c.name as category_name, c.color as category_color, c.kind as category_kind,
                c.icon as category_icon, a.name as account_name, a.type as account_type
         FROM expenses e
         JOIN categories c ON c.id = e.category_id
         JOIN accounts a ON a.id = e.account_id
         WHERE ${where.join(' AND ')}
         ORDER BY ${orderBy}`
      )
      .all(...params);

    res.json({ expenses: rows });
  });

  app.post('/api/expenses', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(expenseSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const userId = req.user!.id;
    const d = parsed.data;

    const acc = db.prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?').get(d.account_id, userId);
    if (!acc) return res.status(404).json({ error: 'Account not found' });

    const cat = db
      .prepare('SELECT id, name, kind FROM categories WHERE id = ? AND (user_id IS NULL OR user_id = ?)')
      .get(d.category_id, userId) as CategoryInfo | undefined;
    if (!cat) return res.status(404).json({ error: 'Category not found' });

    const nextDue = d.is_recurring && d.recurrence ? computeNextDueDate(d.date, d.recurrence) : null;

    let newId = 0;
    const tx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO expenses (
            user_id, account_id, category_id, amount, merchant, note, date,
            is_recurring, recurrence, next_due_date, worth_it
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          d.account_id,
          d.category_id,
          d.amount,
          d.merchant,
          d.note,
          d.date,
          d.is_recurring ? 1 : 0,
          d.is_recurring ? d.recurrence : null,
          nextDue,
          d.worth_it
        );
      newId = Number(info.lastInsertRowid);
      db.prepare('UPDATE accounts SET balance = balance - ? WHERE id = ? AND user_id = ?').run(
        d.amount,
        d.account_id,
        userId
      );
      learnCategorizationRule(db, userId, d.merchant, d.category_id);
    });
    tx();

    refreshUserSuggestions(db, userId);
    awardBadges(db, userId);

    // Check 80% / 100% budget alerts for this category in current month
    const month = d.date.slice(0, 7);
    const budgetRow = db
      .prepare('SELECT monthly_limit FROM budgets WHERE user_id = ? AND category_id = ?')
      .get(userId, d.category_id) as { monthly_limit: number } | undefined;

    const budgetAlerts: Array<{ category: string; pct: number; level: 'warning' | 'exceeded'; spent: number; limit: number }> = [];
    if (budgetRow && budgetRow.monthly_limit > 0) {
      const spentRow = db
        .prepare('SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE user_id = ? AND category_id = ? AND substr(date, 1, 7) = ?')
        .get(userId, d.category_id, month) as { total: number };
      const pct = Math.round((spentRow.total / budgetRow.monthly_limit) * 100);
      if (pct >= 100) {
        budgetAlerts.push({
          category: cat.name,
          pct,
          level: 'exceeded',
          spent: spentRow.total,
          limit: budgetRow.monthly_limit,
        });
      } else if (pct >= 80) {
        budgetAlerts.push({
          category: cat.name,
          pct,
          level: 'warning',
          spent: spentRow.total,
          limit: budgetRow.monthly_limit,
        });
      }
    }

    const expense = db
      .prepare(
        `SELECT e.*, c.name as category_name, c.color as category_color, c.kind as category_kind,
                c.icon as category_icon, a.name as account_name
         FROM expenses e
         JOIN categories c ON c.id = e.category_id
         JOIN accounts a ON a.id = e.account_id
         WHERE e.id = ?`
      )
      .get(newId);

    res.status(201).json({ expense, budgetAlerts });
  });

  app.patch('/api/expenses/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const parsed = parseBody(expensePatchSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const userId = req.user!.id;
    const existing = db
      .prepare('SELECT * FROM expenses WHERE id = ? AND user_id = ?')
      .get(id, userId) as
      | {
          id: number;
          account_id: number;
          category_id: number;
          amount: number;
          merchant: string;
          note: string;
          date: string;
          is_recurring: number;
          recurrence: 'weekly' | 'monthly' | 'yearly' | null;
          next_due_date: string | null;
          worth_it: 'worth' | 'regret' | null;
        }
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Expense not found' });

    const d = parsed.data;
    const nextAccId = d.account_id ?? existing.account_id;
    const nextCatId = d.category_id ?? existing.category_id;
    const nextAmount = d.amount ?? existing.amount;
    const nextMerchant = d.merchant ?? existing.merchant;
    const nextNote = d.note ?? existing.note;
    const nextDate = d.date ?? existing.date;
    const nextIsRec = d.is_recurring !== undefined ? (d.is_recurring ? 1 : 0) : existing.is_recurring;
    const nextRecurrence = nextIsRec ? (d.recurrence ?? existing.recurrence ?? 'monthly') : null;
    const nextDue = nextIsRec && nextRecurrence ? computeNextDueDate(nextDate, nextRecurrence) : null;
    const nextWorth = d.worth_it !== undefined ? d.worth_it : existing.worth_it;

    const tx = db.transaction(() => {
      // Restore old balance then deduct new balance
      db.prepare('UPDATE accounts SET balance = balance + ? WHERE id = ? AND user_id = ?').run(
        existing.amount,
        existing.account_id,
        userId
      );
      db.prepare('UPDATE accounts SET balance = balance - ? WHERE id = ? AND user_id = ?').run(
        nextAmount,
        nextAccId,
        userId
      );
      db.prepare(
        `UPDATE expenses
         SET account_id = ?, category_id = ?, amount = ?, merchant = ?, note = ?, date = ?,
             is_recurring = ?, recurrence = ?, next_due_date = ?, worth_it = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        nextAccId,
        nextCatId,
        nextAmount,
        nextMerchant,
        nextNote,
        nextDate,
        nextIsRec,
        nextRecurrence,
        nextDue,
        nextWorth,
        id,
        userId
      );

      if (d.category_id !== undefined || d.merchant !== undefined) {
        learnCategorizationRule(db, userId, nextMerchant, nextCatId);
      }
    });
    tx();

    refreshUserSuggestions(db, userId);

    const updated = db
      .prepare(
        `SELECT e.*, c.name as category_name, c.color as category_color, c.kind as category_kind,
                c.icon as category_icon, a.name as account_name
         FROM expenses e
         JOIN categories c ON c.id = e.category_id
         JOIN accounts a ON a.id = e.account_id
         WHERE e.id = ?`
      )
      .get(id);

    res.json({ expense: updated });
  });

  app.delete('/api/expenses/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const userId = req.user!.id;
    const existing = db
      .prepare('SELECT id, account_id, amount FROM expenses WHERE id = ? AND user_id = ?')
      .get(id, userId) as { id: number; account_id: number; amount: number } | undefined;
    if (!existing) return res.status(404).json({ error: 'Expense not found' });

    const tx = db.transaction(() => {
      db.prepare('UPDATE accounts SET balance = balance + ? WHERE id = ? AND user_id = ?').run(
        existing.amount,
        existing.account_id,
        userId
      );
      db.prepare('DELETE FROM expenses WHERE id = ? AND user_id = ?').run(id, userId);
    });
    tx();

    refreshUserSuggestions(db, userId);
    res.json({ ok: true });
  });

  app.post('/api/expenses/categorize-preview', requireAuth, (req: AuthedRequest, res: Response) => {
    const merchant = typeof req.body?.merchant === 'string' ? req.body.merchant : '';
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    const cats = getUserCategories(db, req.user!.id);
    const rules = getUserRules(db, req.user!.id);
    const matched = autoCategorize(merchant, note, cats, rules);
    res.json({ category: matched });
  });

  app.post('/api/expenses/parse-voice', requireAuth, (req: AuthedRequest, res: Response) => {
    const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript : '';
    if (!transcript.trim()) return res.status(400).json({ error: 'Transcript is required' });
    const cats = getUserCategories(db, req.user!.id);
    const rules = getUserRules(db, req.user!.id);
    const parsed = parseVoiceExpense(transcript, cats, rules);
    res.json(parsed);
  });

  // --- DASHBOARD ---
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const now = new Date();
    const thisMonth = now.toISOString().slice(0, 7);
    const lastMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const lastMonth = lastMonthDate.toISOString().slice(0, 7);

    const totals = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN substr(date, 1, 7) = ? THEN amount ELSE 0 END), 0) as thisMonthTotal,
          COALESCE(SUM(CASE WHEN substr(date, 1, 7) = ? THEN amount ELSE 0 END), 0) as lastMonthTotal
         FROM expenses WHERE user_id = ?`
      )
      .get(thisMonth, lastMonth, userId) as { thisMonthTotal: number; lastMonthTotal: number };

    const monthDeltaPct =
      totals.lastMonthTotal > 0
        ? Math.round(((totals.thisMonthTotal - totals.lastMonthTotal) / totals.lastMonthTotal) * 100)
        : 0;

    const totalBudgetRow = db
      .prepare('SELECT COALESCE(SUM(monthly_limit), 0) as total FROM budgets WHERE user_id = ?')
      .get(userId) as { total: number };

    const remainingBudget = Math.round((totalBudgetRow.total - totals.thisMonthTotal) * 100) / 100;

    const categoryBreakdown = db
      .prepare(
        `SELECT c.id, c.name, c.color, c.kind, ROUND(COALESCE(SUM(e.amount), 0), 2) as total
         FROM categories c
         JOIN expenses e ON e.category_id = c.id
         WHERE e.user_id = ? AND substr(e.date, 1, 7) = ?
         GROUP BY c.id
         HAVING total > 0
         ORDER BY total DESC`
      )
      .all(userId, thisMonth) as Array<{ id: number; name: string; color: string; kind: 'need' | 'want' | 'saving'; total: number }>;

    const dailyRows = db
      .prepare(
        `SELECT substr(date, 9, 2) as day, ROUND(SUM(amount), 2) as total
         FROM expenses
         WHERE user_id = ? AND substr(date, 1, 7) = ?
         GROUP BY day
         ORDER BY day ASC`
      )
      .all(userId, thisMonth) as Array<{ day: string; total: number }>;

    const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    const dailyMap = new Map(dailyRows.map((r) => [Number(r.day), r.total]));
    const dailySpending = Array.from({ length: daysInMonth }, (_, idx) => ({
      day: String(idx + 1).padStart(2, '0'),
      total: dailyMap.get(idx + 1) || 0,
    }));

    const sixMonthTrend: Array<{ month: string; label: string; total: number }> = [];
    for (let m = 5; m >= 0; m--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1));
      const ym = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
      const row = db
        .prepare('SELECT ROUND(COALESCE(SUM(amount), 0), 2) as total FROM expenses WHERE user_id = ? AND substr(date, 1, 7) = ?')
        .get(userId, ym) as { total: number };
      sixMonthTrend.push({ month: ym, label, total: row.total });
    }

    const topMerchants = db
      .prepare(
        `SELECT merchant, COUNT(*) as count, ROUND(SUM(amount), 2) as total
         FROM expenses
         WHERE user_id = ? AND substr(date, 1, 7) = ?
         GROUP BY LOWER(merchant)
         ORDER BY total DESC LIMIT 5`
      )
      .all(userId, thisMonth);

    const needsTotal = categoryBreakdown
      .filter((c) => c.kind === 'need')
      .reduce((s, c) => s + c.total, 0);
    const wantsTotal = categoryBreakdown
      .filter((c) => c.kind === 'want')
      .reduce((s, c) => s + c.total, 0);
    const nwSum = needsTotal + wantsTotal;
    const needsPct = nwSum > 0 ? Math.round((needsTotal / nwSum) * 100) : 0;
    const wantsPct = nwSum > 0 ? 100 - needsPct : 0;

    // Small-spend projection (under 10% of average expense)
    const avgRow = db
      .prepare('SELECT COALESCE(AVG(amount), 0) as avgAmt FROM expenses WHERE user_id = ?')
      .get(userId) as { avgAmt: number };
    const smallThreshold = Math.round(avgRow.avgAmt * 0.1 * 100) / 100;
    const cutoff30 = new Date(now);
    cutoff30.setUTCDate(cutoff30.getUTCDate() - 30);
    const cutoff30Iso = cutoff30.toISOString().slice(0, 10);

    const smallRow =
      smallThreshold > 0
        ? (db
            .prepare(
              `SELECT COUNT(*) as count, ROUND(COALESCE(SUM(amount), 0), 2) as total
               FROM expenses WHERE user_id = ? AND date >= ? AND amount <= ?`
            )
            .get(userId, cutoff30Iso, smallThreshold) as { count: number; total: number })
        : { count: 0, total: 0 };

    // Weekly summary
    const cutoff7 = new Date(now);
    cutoff7.setUTCDate(cutoff7.getUTCDate() - 7);
    const cutoff14 = new Date(now);
    cutoff14.setUTCDate(cutoff14.getUTCDate() - 14);
    const weekRow = db
      .prepare(
        `SELECT
          ROUND(COALESCE(SUM(CASE WHEN date >= ? THEN amount ELSE 0 END), 0), 2) as thisWeek,
          ROUND(COALESCE(SUM(CASE WHEN date >= ? AND date < ? THEN amount ELSE 0 END), 0), 2) as prevWeek
         FROM expenses WHERE user_id = ?`
      )
      .get(cutoff7.toISOString().slice(0, 10), cutoff14.toISOString().slice(0, 10), cutoff7.toISOString().slice(0, 10), userId) as {
        thisWeek: number;
        prevWeek: number;
      };

    const topAction = db
      .prepare(
        `SELECT id, title, monthly_saving, alternative_hint FROM suggestions
         WHERE user_id = ? AND status = 'new'
         ORDER BY monthly_saving DESC LIMIT 1`
      )
      .get(userId);

    const badges = db.prepare('SELECT * FROM badges WHERE user_id = ? ORDER BY earned_at DESC').all(userId);

    // Budget alerts
    const alerts = db
      .prepare(
        `SELECT c.name as category, b.monthly_limit as limit_amount,
                ROUND(COALESCE(SUM(e.amount), 0), 2) as spent
         FROM budgets b
         JOIN categories c ON c.id = b.category_id
         LEFT JOIN expenses e ON e.category_id = b.category_id AND e.user_id = b.user_id AND substr(e.date, 1, 7) = ?
         WHERE b.user_id = ?
         GROUP BY b.category_id`
      )
      .all(thisMonth, userId) as Array<{ category: string; limit_amount: number; spent: number }>;

    const budgetAlerts = alerts
      .filter((a) => a.limit_amount > 0 && a.spent / a.limit_amount >= 0.8)
      .map((a) => ({
        category: a.category,
        spent: a.spent,
        limit: a.limit_amount,
        pct: Math.round((a.spent / a.limit_amount) * 100),
        level: a.spent >= a.limit_amount ? 'exceeded' : 'warning',
      }));

    res.json({
      thisMonthTotal: Math.round(totals.thisMonthTotal * 100) / 100,
      lastMonthTotal: Math.round(totals.lastMonthTotal * 100) / 100,
      monthDeltaPct,
      totalBudget: Math.round(totalBudgetRow.total * 100) / 100,
      remainingBudget,
      categoryBreakdown,
      topCategories: categoryBreakdown.slice(0, 5),
      topMerchants,
      dailySpending,
      sixMonthTrend,
      needsVsWants: {
        needsTotal: Math.round(needsTotal * 100) / 100,
        wantsTotal: Math.round(wantsTotal * 100) / 100,
        needsPct,
        wantsPct,
      },
      smallSpend: {
        threshold: smallThreshold,
        count: smallRow.count,
        projectedMonthly: smallRow.total,
        projectedYearly: Math.round(smallRow.total * 12 * 100) / 100,
      },
      weeklySummary: {
        thisWeekTotal: weekRow.thisWeek,
        lastWeekTotal: weekRow.prevWeek,
        recommendedAction: topAction || null,
      },
      badges,
      budgetAlerts,
    });
  });

  // --- SUGGESTIONS ("What can I stop?") ---
  app.get('/api/suggestions', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const rows = db
      .prepare('SELECT * FROM suggestions WHERE user_id = ? ORDER BY monthly_saving DESC')
      .all(userId) as Array<{
        id: number;
        status: string;
        monthly_saving: number;
        trigger_expense_ids: string;
        [key: string]: unknown;
      }>;

    const enriched = rows.map((r) => {
      let triggerIds: number[] = [];
      try {
        triggerIds = JSON.parse(String(r.trigger_expense_ids || '[]')) as number[];
      } catch {
        triggerIds = [];
      }
      let triggers: unknown[] = [];
      if (triggerIds.length > 0) {
        const placeholders = triggerIds.slice(0, 6).map(() => '?').join(',');
        triggers = db
          .prepare(`SELECT id, merchant, amount, date FROM expenses WHERE user_id = ? AND id IN (${placeholders}) ORDER BY date DESC`)
          .all(userId, ...triggerIds.slice(0, 6));
      }
      return { ...r, trigger_expense_ids: triggerIds, triggers };
    });

    const active = enriched.filter((s) => s.status === 'new' || s.status === 'accepted');
    const accepted = enriched.filter((s) => s.status === 'accepted');
    const potentialMonthlySaving = Math.round(active.reduce((sum, s) => sum + Number(s.monthly_saving), 0) * 100) / 100;
    const potentialYearlySaving = Math.round(potentialMonthlySaving * 12 * 100) / 100;
    const acceptedMonthlySaving = Math.round(accepted.reduce((sum, s) => sum + Number(s.monthly_saving), 0) * 100) / 100;

    res.json({
      suggestions: enriched,
      potentialMonthlySaving,
      potentialYearlySaving,
      acceptedMonthlySaving,
      acceptedYearlySaving: Math.round(acceptedMonthlySaving * 12 * 100) / 100,
    });
  });

  app.post('/api/suggestions/refresh', requireAuth, (req: AuthedRequest, res: Response) => {
    refreshUserSuggestions(db, req.user!.id);
    const rows = db
      .prepare('SELECT * FROM suggestions WHERE user_id = ? ORDER BY monthly_saving DESC')
      .all(req.user!.id);
    res.json({ suggestions: rows });
  });

  app.patch('/api/suggestions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const parsed = parseBody(suggestionStatusSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const userId = req.user!.id;
    const existing = db.prepare('SELECT id FROM suggestions WHERE id = ? AND user_id = ?').get(id, userId);
    if (!existing) return res.status(404).json({ error: 'Suggestion not found' });

    let snoozedUntil: string | null = null;
    if (parsed.data.status === 'snoozed') {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + parsed.data.snooze_days);
      snoozedUntil = d.toISOString().slice(0, 10);
    }

    db.prepare(
      'UPDATE suggestions SET status = ?, goal_id = ?, snoozed_until = ? WHERE id = ? AND user_id = ?'
    ).run(parsed.data.status, parsed.data.goal_id ?? null, snoozedUntil, id, userId);

    awardBadges(db, userId);

    const updated = db.prepare('SELECT * FROM suggestions WHERE id = ?').get(id);
    res.json({ suggestion: updated });
  });

  // --- SIMULATOR ---
  app.get('/api/simulator', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const now = new Date();
    const thisMonth = now.toISOString().slice(0, 7);
    const threeMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1))
      .toISOString()
      .slice(0, 10);

    const categories = db
      .prepare(
        `SELECT c.id, c.name, c.color, c.kind,
                ROUND(COALESCE(SUM(CASE WHEN substr(e.date, 1, 7) = ? THEN e.amount ELSE 0 END), 0), 2) as current_month,
                ROUND(COALESCE(SUM(e.amount), 0) / 3.0, 2) as avg_monthly,
                b.monthly_limit as budget_limit
         FROM categories c
         LEFT JOIN expenses e ON e.category_id = c.id AND e.user_id = ? AND e.date >= ?
         LEFT JOIN budgets b ON b.category_id = c.id AND b.user_id = ?
         WHERE c.user_id IS NULL OR c.user_id = ?
         GROUP BY c.id
         HAVING current_month > 0 OR avg_monthly > 0 OR budget_limit IS NOT NULL
         ORDER BY current_month DESC, avg_monthly DESC`
      )
      .all(thisMonth, userId, threeMonthsAgo, userId, userId) as Array<{
        id: number;
        name: string;
        color: string;
        kind: string;
        current_month: number;
        avg_monthly: number;
        budget_limit: number | null;
      }>;

    const goals = db.prepare('SELECT * FROM goals WHERE user_id = ? ORDER BY id ASC').all(userId);
    res.json({ categories, goals });
  });

  app.post('/api/simulator/apply', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(simulatorApplySchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const userId = req.user!.id;
    const upsert = db.prepare(`
      INSERT INTO budgets (user_id, category_id, monthly_limit)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, category_id) DO UPDATE SET monthly_limit = excluded.monthly_limit
    `);

    const tx = db.transaction(() => {
      for (const item of parsed.data.reductions) {
        upsert.run(userId, item.category_id, Math.round(item.new_limit * 100) / 100);
      }
    });
    tx();
    res.json({ ok: true, count: parsed.data.reductions.length });
  });

  // --- BUDGETS & BILL REMINDERS ---
  app.get('/api/budgets', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const now = new Date();
    const thisMonth = now.toISOString().slice(0, 7);
    const today = now.toISOString().slice(0, 10);
    const weekAgo = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
    const weekAhead = new Date(now.getTime() + 14 * 86400000).toISOString().slice(0, 10);

    const rows = db
      .prepare(
        `SELECT c.id as category_id, c.name, c.color, c.kind,
                b.monthly_limit,
                ROUND(COALESCE(SUM(e.amount), 0), 2) as spent
         FROM categories c
         LEFT JOIN budgets b ON b.category_id = c.id AND b.user_id = ?
         LEFT JOIN expenses e ON e.category_id = c.id AND e.user_id = ? AND substr(e.date, 1, 7) = ?
         WHERE c.user_id IS NULL OR c.user_id = ?
         GROUP BY c.id
         ORDER BY COALESCE(b.monthly_limit, 0) DESC, spent DESC, c.id ASC`
      )
      .all(userId, userId, thisMonth, userId) as Array<{
        category_id: number;
        name: string;
        color: string;
        kind: string;
        monthly_limit: number | null;
        spent: number;
      }>;

    const budgets = rows.map((r) => {
      const pct = r.monthly_limit && r.monthly_limit > 0 ? Math.round((r.spent / r.monthly_limit) * 100) : 0;
      const status =
        !r.monthly_limit || r.monthly_limit <= 0
          ? 'unset'
          : pct >= 100
          ? 'exceeded'
          : pct >= 80
          ? 'warning'
          : 'healthy';
      return { ...r, pct, status };
    });

    const userLimits = db
      .prepare('SELECT daily_limit, weekly_limit FROM users WHERE id = ?')
      .get(userId) as { daily_limit: number | null; weekly_limit: number | null };

    const periodSpend = db
      .prepare(
        `SELECT
          ROUND(COALESCE(SUM(CASE WHEN date = ? THEN amount ELSE 0 END), 0), 2) as daily_spent,
          ROUND(COALESCE(SUM(CASE WHEN date >= ? THEN amount ELSE 0 END), 0), 2) as weekly_spent
         FROM expenses WHERE user_id = ?`
      )
      .get(today, weekAgo, userId) as { daily_spent: number; weekly_spent: number };

    const upcomingBills = db
      .prepare(
        `SELECT e.id, e.merchant, e.amount, e.recurrence, e.next_due_date, c.name as category_name
         FROM expenses e
         JOIN categories c ON c.id = e.category_id
         WHERE e.user_id = ? AND e.is_recurring = 1 AND e.next_due_date IS NOT NULL AND e.next_due_date <= ?
         ORDER BY e.next_due_date ASC`
      )
      .all(userId, weekAhead);

    res.json({
      budgets,
      dailyLimit: userLimits.daily_limit,
      weeklyLimit: userLimits.weekly_limit,
      dailySpent: periodSpend.daily_spent,
      weeklySpent: periodSpend.weekly_spent,
      upcomingBills,
    });
  });

  app.put('/api/budgets', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(budgetUpsertSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    db.prepare(`
      INSERT INTO budgets (user_id, category_id, monthly_limit)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, category_id) DO UPDATE SET monthly_limit = excluded.monthly_limit
    `).run(req.user!.id, parsed.data.category_id, parsed.data.monthly_limit);
    res.json({ ok: true });
  });

  app.delete('/api/budgets/:categoryId', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM budgets WHERE user_id = ? AND category_id = ?').run(
      req.user!.id,
      Number(req.params.categoryId)
    );
    res.json({ ok: true });
  });

  // --- FAMILY / SHARED BUDGETS ---
  app.get('/api/family', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const thisMonth = new Date().toISOString().slice(0, 7);

    const outgoing = db
      .prepare(
        `SELECT fs.*, u.name as member_name FROM family_shares fs
         LEFT JOIN users u ON u.id = fs.member_user_id
         WHERE fs.owner_user_id = ? ORDER BY fs.id DESC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    const incoming = db
      .prepare(
        `SELECT fs.*, u.name as owner_name, u.currency as owner_currency
         FROM family_shares fs
         JOIN users u ON u.id = fs.owner_user_id
         WHERE fs.member_user_id = ? ORDER BY fs.id DESC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    const sharedViews = incoming.map((share) => {
      let catIds: number[] = [];
      try {
        catIds = JSON.parse(String(share.category_ids_json || '[]')) as number[];
      } catch {
        catIds = [];
      }
      if (catIds.length === 0) return { ...share, categories: [] };
      const placeholders = catIds.map(() => '?').join(',');
      const categories = db
        .prepare(
          `SELECT c.id, c.name, b.monthly_limit,
                  ROUND(COALESCE(SUM(e.amount), 0), 2) as spent
           FROM categories c
           LEFT JOIN budgets b ON b.category_id = c.id AND b.user_id = ?
           LEFT JOIN expenses e ON e.category_id = c.id AND e.user_id = ? AND substr(e.date, 1, 7) = ?
           WHERE c.id IN (${placeholders})
           GROUP BY c.id`
        )
        .all(share.owner_user_id, share.owner_user_id, thisMonth, ...catIds);
      return { ...share, categories };
    });

    res.json({ outgoing, incoming: sharedViews });
  });

  app.post('/api/family/invite', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(familyInviteSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const code = `FAM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const info = db
      .prepare(
        'INSERT INTO family_shares (owner_user_id, member_email, invite_code, category_ids_json) VALUES (?, ?, ?, ?)'
      )
      .run(
        req.user!.id,
        parsed.data.member_email,
        code,
        JSON.stringify(parsed.data.category_ids)
      );
    const share = db.prepare('SELECT * FROM family_shares WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ share });
  });

  app.post('/api/family/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(familyJoinSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const share = db
      .prepare('SELECT * FROM family_shares WHERE invite_code = ?')
      .get(parsed.data.invite_code.toUpperCase()) as { id: number; owner_user_id: number } | undefined;

    if (!share) return res.status(404).json({ error: 'Invite code not found' });
    if (share.owner_user_id === req.user!.id) {
      return res.status(400).json({ error: 'Cannot join your own family invite' });
    }
    db.prepare(`UPDATE family_shares SET member_user_id = ?, status = 'active' WHERE id = ?`).run(
      req.user!.id,
      share.id
    );
    res.json({ ok: true });
  });

  app.delete('/api/family/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM family_shares WHERE id = ? AND (owner_user_id = ? OR member_user_id = ?)').run(
      id,
      req.user!.id,
      req.user!.id
    );
    res.json({ ok: true });
  });

  // --- GOALS ---
  app.get('/api/goals', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const goals = db.prepare('SELECT * FROM goals WHERE user_id = ? ORDER BY id ASC').all(userId) as Array<{
      id: number;
      name: string;
      target_amount: number;
      saved_amount: number;
      target_date: string;
    }>;

    const userRow = db.prepare('SELECT monthly_income FROM users WHERE id = ?').get(userId) as {
      monthly_income: number;
    };

    const thisMonth = new Date().toISOString().slice(0, 7);
    const spendRow = db
      .prepare('SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE user_id = ? AND substr(date, 1, 7) = ?')
      .get(userId, thisMonth) as { total: number };

    const baseSurplus = userRow.monthly_income > spendRow.total ? userRow.monthly_income - spendRow.total : 0;

    const enriched = goals.map((g) => {
      const linked = db
        .prepare(
          `SELECT id, title, monthly_saving FROM suggestions
           WHERE user_id = ? AND goal_id = ? AND status = 'accepted'`
        )
        .all(userId, g.id) as Array<{ id: number; title: string; monthly_saving: number }>;

      const linkedMonthlyCut = linked.reduce((s, l) => s + l.monthly_saving, 0);
      const effectiveMonthlyPace = linkedMonthlyCut > 0 ? linkedMonthlyCut + baseSurplus * 0.25 : baseSurplus * 0.25;
      const remaining = Math.max(0, g.target_amount - g.saved_amount);
      let predictedDate: string | null = null;
      let monthsNeeded: number | null = null;
      if (remaining === 0) {
        predictedDate = new Date().toISOString().slice(0, 10);
        monthsNeeded = 0;
      } else if (effectiveMonthlyPace > 0) {
        monthsNeeded = Math.ceil(remaining / effectiveMonthlyPace);
        const d = new Date();
        d.setUTCMonth(d.getUTCMonth() + monthsNeeded);
        predictedDate = d.toISOString().slice(0, 10);
      }

      return {
        ...g,
        linked_cuts: linked,
        linked_monthly_cut: Math.round(linkedMonthlyCut * 100) / 100,
        months_needed: monthsNeeded,
        predicted_completion_date: predictedDate,
      };
    });

    res.json({ goals: enriched });
  });

  app.post('/api/goals', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(goalSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const info = db
      .prepare('INSERT INTO goals (user_id, name, target_amount, saved_amount, target_date) VALUES (?, ?, ?, ?, ?)')
      .run(
        req.user!.id,
        parsed.data.name,
        parsed.data.target_amount,
        parsed.data.saved_amount,
        parsed.data.target_date
      );
    awardBadges(db, req.user!.id);
    const goal = db.prepare('SELECT * FROM goals WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ goal });
  });

  app.post('/api/goals/:id/contribute', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const parsed = parseBody(goalContributionSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const upd = db
      .prepare('UPDATE goals SET saved_amount = saved_amount + ? WHERE id = ? AND user_id = ?')
      .run(parsed.data.amount, id, req.user!.id);
    if (upd.changes === 0) return res.status(404).json({ error: 'Goal not found' });
    const goal = db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
    res.json({ goal });
  });

  app.delete('/api/goals/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const del = db.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
    if (del.changes === 0) return res.status(404).json({ error: 'Goal not found' });
    res.json({ ok: true });
  });

  // --- WISHLIST (24h Cooling-Off) ---
  app.get('/api/wishlist', requireAuth, (req: AuthedRequest, res: Response) => {
    const items = db
      .prepare(
        `SELECT w.*, c.name as category_name, c.color as category_color, a.name as account_name
         FROM wishlist w
         JOIN categories c ON c.id = w.category_id
         JOIN accounts a ON a.id = w.account_id
         WHERE w.user_id = ?
         ORDER BY w.status ASC, w.created_at DESC`
      )
      .all(req.user!.id);
    res.json({ items });
  });

  app.post('/api/wishlist', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(wishlistSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const remindAt = new Date(Date.now() + parsed.data.hours * 3600 * 1000).toISOString();
    const info = db
      .prepare(
        `INSERT INTO wishlist (user_id, category_id, account_id, amount, merchant, note, remind_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting')`
      )
      .run(
        req.user!.id,
        parsed.data.category_id,
        parsed.data.account_id,
        parsed.data.amount,
        parsed.data.merchant,
        parsed.data.note,
        remindAt
      );
    const item = db.prepare('SELECT * FROM wishlist WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ item });
  });

  app.post('/api/wishlist/:id/confirm', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const userId = req.user!.id;
    const item = db
      .prepare(`SELECT * FROM wishlist WHERE id = ? AND user_id = ? AND status = 'waiting'`)
      .get(id, userId) as
      | {
          id: number;
          category_id: number;
          account_id: number;
          amount: number;
          merchant: string;
          note: string;
        }
      | undefined;

    if (!item) return res.status(404).json({ error: 'Wishlist item not found' });

    const today = new Date().toISOString().slice(0, 10);
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO expenses (user_id, account_id, category_id, amount, merchant, note, date)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, item.account_id, item.category_id, item.amount, item.merchant, item.note, today);
      db.prepare('UPDATE accounts SET balance = balance - ? WHERE id = ? AND user_id = ?').run(
        item.amount,
        item.account_id,
        userId
      );
      db.prepare(`UPDATE wishlist SET status = 'purchased' WHERE id = ?`).run(id);
    });
    tx();
    refreshUserSuggestions(db, userId);
    res.json({ ok: true });
  });

  app.delete('/api/wishlist/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const del = db
      .prepare('DELETE FROM wishlist WHERE id = ? AND user_id = ?')
      .run(Number(req.params.id), req.user!.id);
    if (del.changes === 0) return res.status(404).json({ error: 'Wishlist item not found' });
    res.json({ ok: true });
  });

  // --- IMPORT / EXPORT / REPORTS ---
  app.post('/api/import/csv', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(csvImportSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const userId = req.user!.id;
    const acc = db.prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?').get(parsed.data.account_id, userId);
    if (!acc) return res.status(404).json({ error: 'Account not found' });

    const cats = getUserCategories(db, userId);
    const rules = getUserRules(db, userId);

    const insertExp = db.prepare(
      `INSERT INTO expenses (user_id, account_id, category_id, amount, merchant, note, date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const updBal = db.prepare('UPDATE accounts SET balance = balance - ? WHERE id = ? AND user_id = ?');

    let imported = 0;
    const tx = db.transaction(() => {
      for (const row of parsed.data.rows) {
        const catId =
          row.category_id ||
          autoCategorize(row.merchant, row.note, cats, rules)?.id ||
          cats[0].id;
        insertExp.run(userId, parsed.data.account_id, catId, row.amount, row.merchant, row.note, row.date);
        updBal.run(row.amount, parsed.data.account_id, userId);
        imported++;
      }
    });
    tx();

    refreshUserSuggestions(db, userId);
    awardBadges(db, userId);

    res.status(201).json({ imported });
  });

  app.get('/api/reports/monthly', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const month =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : new Date().toISOString().slice(0, 7);

    const expenses = db
      .prepare(
        `SELECT e.id, e.date, e.merchant, e.note, e.amount, e.worth_it,
                c.name as category_name, c.kind as category_kind, a.name as account_name
         FROM expenses e
         JOIN categories c ON c.id = e.category_id
         JOIN accounts a ON a.id = e.account_id
         WHERE e.user_id = ? AND substr(e.date, 1, 7) = ?
         ORDER BY e.date DESC, e.id DESC`
      )
      .all(userId, month) as Array<{
        id: number;
        date: string;
        merchant: string;
        note: string;
        amount: number;
        worth_it: string | null;
        category_name: string;
        category_kind: string;
        account_name: string;
      }>;

    const totalSpent = Math.round(expenses.reduce((s, e) => s + e.amount, 0) * 100) / 100;
    const byCategory = db
      .prepare(
        `SELECT c.name as category, c.kind, ROUND(SUM(e.amount), 2) as total, COUNT(*) as count
         FROM expenses e
         JOIN categories c ON c.id = e.category_id
         WHERE e.user_id = ? AND substr(e.date, 1, 7) = ?
         GROUP BY c.id
         ORDER BY total DESC`
      )
      .all(userId, month);

    res.json({ month, totalSpent, count: expenses.length, byCategory, expenses });
  });

  // --- AI FINANCIAL ADVISOR CHATBOT ---
  app.get('/api/chat', requireAuth, (req: AuthedRequest, res: Response) => {
    const messages = db
      .prepare('SELECT id, role, content, created_at FROM chat_messages WHERE user_id = ? ORDER BY id ASC')
      .all(req.user!.id);
    res.json({ messages });
  });

  app.post('/api/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = parseBody(chatMessageSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const userId = req.user!.id;
    const userText = parsed.data.message;

    try {
      const reply = await generateFinancialAdvisorReply(db, userId, userText);

      const ins = db.prepare('INSERT INTO chat_messages (user_id, role, content) VALUES (?, ?, ?)');
      const uInfo = ins.run(userId, 'user', userText);
      const aInfo = ins.run(userId, 'assistant', reply);

      const userMsg = db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(uInfo.lastInsertRowid);
      const assistantMsg = db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(aInfo.lastInsertRowid);

      res.json({ userMessage: userMsg, assistantMessage: assistantMsg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI advisor right now';
      res.status(502).json({ error: msg });
    }
  });

  app.delete('/api/chat', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM chat_messages WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  return app;
}
