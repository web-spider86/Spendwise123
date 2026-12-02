import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

export interface CategorySeed {
  name: string;
  icon: string;
  color: string;
  kind: 'need' | 'want' | 'saving';
}

export const DEFAULT_CATEGORIES: CategorySeed[] = [
  { name: 'Rent', icon: 'Home', color: '#0f766e', kind: 'need' },
  { name: 'Utilities', icon: 'Zap', color: '#0284c7', kind: 'need' },
  { name: 'Groceries', icon: 'ShoppingBasket', color: '#16a34a', kind: 'need' },
  { name: 'Transport', icon: 'Car', color: '#2563eb', kind: 'need' },
  { name: 'Health', icon: 'HeartPulse', color: '#dc2626', kind: 'need' },
  { name: 'Education', icon: 'GraduationCap', color: '#7c3aed', kind: 'need' },
  { name: 'Dining Out', icon: 'Utensils', color: '#ea580c', kind: 'want' },
  { name: 'Food Delivery', icon: 'Bike', color: '#e11d48', kind: 'want' },
  { name: 'Subscriptions', icon: 'Repeat', color: '#9333ea', kind: 'want' },
  { name: 'Entertainment', icon: 'Film', color: '#db2777', kind: 'want' },
  { name: 'Shopping', icon: 'ShoppingBag', color: '#d97706', kind: 'want' },
  { name: 'Travel', icon: 'Plane', color: '#0891b2', kind: 'want' },
  { name: 'Personal Care', icon: 'Sparkles', color: '#be185d', kind: 'want' },
  { name: 'Other', icon: 'CircleDot', color: '#64748b', kind: 'want' },
];

export function initDatabase(dbPath?: string): Database.Database {
  const targetPath = dbPath || process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'spendwise.db');
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new Database(targetPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'PKR',
      monthly_income REAL NOT NULL DEFAULT 0,
      plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free', 'premium')),
      theme TEXT NOT NULL DEFAULT 'system' CHECK(theme IN ('system', 'light', 'dark', 'creative')),
      creative_palette TEXT NOT NULL DEFAULT 'emerald-bazaar',
      accent_color TEXT NOT NULL DEFAULT '#0f766e',
      daily_limit REAL DEFAULT NULL,
      weekly_limit REAL DEFAULT NULL,
      cooling_off_threshold REAL NOT NULL DEFAULT 50,
      pin_hash TEXT DEFAULT NULL,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      family_code TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('cash', 'bank', 'wallet', 'card')),
      balance REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER DEFAULT NULL,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'CircleDot',
      color TEXT NOT NULL DEFAULT '#64748b',
      kind TEXT NOT NULL CHECK(kind IN ('need', 'want', 'saving')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      account_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      merchant TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      is_recurring INTEGER NOT NULL DEFAULT 0,
      recurrence TEXT DEFAULT NULL CHECK(recurrence IN ('weekly', 'monthly', 'yearly') OR recurrence IS NULL),
      next_due_date TEXT DEFAULT NULL,
      worth_it TEXT DEFAULT NULL CHECK(worth_it IN ('worth', 'regret') OR worth_it IS NULL),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      monthly_limit REAL NOT NULL,
      UNIQUE(user_id, category_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      target_amount REAL NOT NULL,
      saved_amount REAL NOT NULL DEFAULT 0,
      target_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      monthly_saving REAL NOT NULL DEFAULT 0,
      yearly_saving REAL NOT NULL DEFAULT 0,
      confidence TEXT NOT NULL DEFAULT 'medium' CHECK(confidence IN ('low', 'medium', 'high')),
      alternative_hint TEXT NOT NULL DEFAULT '',
      trigger_expense_ids TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new', 'accepted', 'dismissed', 'snoozed')),
      snoozed_until TEXT DEFAULT NULL,
      goal_id INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS wishlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      account_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      merchant TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      remind_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting', 'purchased', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS categorization_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      keyword TEXT NOT NULL,
      category_id INTEGER NOT NULL,
      hits INTEGER NOT NULL DEFAULT 1,
      UNIQUE(user_id, keyword),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS family_shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      member_email TEXT NOT NULL DEFAULT '',
      invite_code TEXT NOT NULL UNIQUE,
      category_ids_json TEXT NOT NULL DEFAULT '[]',
      member_user_id INTEGER DEFAULT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'active')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (member_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      earned_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, code),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_expenses_user_cat ON expenses(user_id, category_id);
    CREATE INDEX IF NOT EXISTS idx_suggestions_user_status ON suggestions(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id, id);
  `);

  const existingCount = db
    .prepare('SELECT COUNT(*) as cnt FROM categories WHERE user_id IS NULL')
    .get() as { cnt: number };

  if (existingCount.cnt === 0) {
    const insertCat = db.prepare(
      'INSERT INTO categories (user_id, name, icon, color, kind) VALUES (NULL, ?, ?, ?, ?)'
    );
    const tx = db.transaction(() => {
      for (const c of DEFAULT_CATEGORIES) {
        insertCat.run(c.name, c.icon, c.color, c.kind);
      }
    });
    tx();
  }

  return db;
}

let sharedDb: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!sharedDb) {
    sharedDb = initDatabase();
  }
  return sharedDb;
}

export function setDb(db: Database.Database): void {
  sharedDb = db;
}
