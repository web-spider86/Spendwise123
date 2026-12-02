import bcrypt from 'bcryptjs';
import type Database from 'better-sqlite3';
import { pathToFileURL } from 'url';
import { initDatabase } from './database.js';
import { refreshUserSuggestions, awardBadges } from './suggestionsSync.js';

function isoDateOffset(ref: Date, monthsAgo: number, day: number): string {
  const d = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() - monthsAgo, 1));
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const safeDay = Math.min(day, lastDay);
  d.setUTCDate(safeDay);
  return d.toISOString().slice(0, 10);
}

function isoDaysAgo(ref: Date, daysAgo: number): string {
  const d = new Date(ref);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export function seedDemoData(db: Database.Database, forceReset = false): number {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@spendwise.local') as
    | { id: number }
    | undefined;

  if (existing && !forceReset) {
    return existing.id;
  }

  if (existing && forceReset) {
    db.prepare('DELETE FROM users WHERE id = ?').run(existing.id);
  }

  const passwordHash = bcrypt.hashSync('demo1234', 10);
  const now = new Date();

  const userRes = db
    .prepare(
      `INSERT INTO users (
        name, email, password_hash, currency, monthly_income, plan, theme,
        creative_palette, accent_color, daily_limit, weekly_limit,
        cooling_off_threshold, onboarding_completed, family_code
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(
      'Amina Tariq',
      'demo@spendwise.local',
      passwordHash,
      'PKR',
      220000,
      'premium',
      'light',
      'emerald-bazaar',
      '#0f766e',
      6000,
      38000,
      5000,
      'SW-DEMO-2026'
    );

  const userId = Number(userRes.lastInsertRowid);

  // Accounts (Cash + Bank + Digital Wallet + Credit Card)
  const insertAcc = db.prepare('INSERT INTO accounts (user_id, name, type, balance) VALUES (?, ?, ?, ?)');
  const cashAccId = Number(insertAcc.run(userId, 'Cash Pocket', 'cash', 18500).lastInsertRowid);
  const bankAccId = Number(insertAcc.run(userId, 'Meezan Bank', 'bank', 184000).lastInsertRowid);
  const walletAccId = Number(insertAcc.run(userId, 'SadaPay Wallet', 'wallet', 32400).lastInsertRowid);
  const cardAccId = Number(insertAcc.run(userId, 'HBL Credit Card', 'card', -14500).lastInsertRowid);

  // Lookup category IDs
  const cats = db
    .prepare('SELECT id, name FROM categories WHERE user_id IS NULL')
    .all() as Array<{ id: number; name: string }>;
  const catMap = new Map(cats.map((c) => [c.name, c.id]));
  const cat = (name: string) => catMap.get(name) || cats[0].id;

  const insertExp = db.prepare(`
    INSERT INTO expenses (
      user_id, account_id, category_id, amount, merchant, note, date,
      is_recurring, recurrence, next_due_date, worth_it
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    // 1. 6 months of Rent, Utilities, Groceries, Transport, Health
    for (let m = 5; m >= 0; m--) {
      const isLatest = m === 0;
      const nextDueRent = isoDateOffset(now, -1, 1);
      insertExp.run(
        userId,
        bankAccId,
        cat('Rent'),
        45000,
        'DHA Apartment Rent',
        'Monthly apartment rent',
        isoDateOffset(now, m, 1),
        isLatest ? 1 : 0,
        isLatest ? 'monthly' : null,
        isLatest ? nextDueRent : null,
        'worth'
      );

      insertExp.run(
        userId,
        bankAccId,
        cat('Utilities'),
        11800 + (m % 2) * 1400,
        'K-Electric',
        'Monthly electricity bill',
        isoDateOffset(now, m, 6),
        0,
        null,
        null,
        'worth'
      );

      insertExp.run(
        userId,
        bankAccId,
        cat('Utilities'),
        3800,
        'StormFiber',
        'Home fiber internet',
        isoDateOffset(now, m, 8),
        isLatest ? 1 : 0,
        isLatest ? 'monthly' : null,
        isLatest ? isoDateOffset(now, -1, 8) : null,
        'worth'
      );

      // Groceries (twice a month)
      insertExp.run(
        userId,
        bankAccId,
        cat('Groceries'),
        12500 + m * 200,
        'Imtiaz Super Market',
        'Monthly pantry & staples',
        isoDateOffset(now, m, 4),
        0,
        null,
        null,
        'worth'
      );
      insertExp.run(
        userId,
        cashAccId,
        cat('Groceries'),
        4800,
        'Al-Fatah Fresh',
        'Produce & dairy',
        isoDateOffset(now, m, 16),
        0,
        null,
        null,
        'worth'
      );

      // Transport
      insertExp.run(
        userId,
        walletAccId,
        cat('Transport'),
        3200,
        'PSO Fuel',
        'Fuel refill',
        isoDateOffset(now, m, 10),
        0,
        null,
        null,
        'worth'
      );
      insertExp.run(
        userId,
        walletAccId,
        cat('Transport'),
        1450,
        'Careem',
        'Airport & office rides',
        isoDateOffset(now, m, 18),
        0,
        null,
        null,
        'worth'
      );

      // Health (occasional)
      if (m % 2 === 0) {
        insertExp.run(
          userId,
          cashAccId,
          cat('Health'),
          2400,
          'D.Watson Pharmacy',
          'Vitamins & essentials',
          isoDateOffset(now, m, 12),
          0,
          null,
          null,
          'worth'
        );
      }

      // 2. Forgotten & overlapping subscriptions (Netflix + Amazon Prime + CloudDrive Pro with price increase!)
      insertExp.run(
        userId,
        cardAccId,
        cat('Subscriptions'),
        1500,
        'Netflix',
        'Streaming HD plan',
        isoDateOffset(now, m, 5),
        isLatest ? 1 : 0,
        isLatest ? 'monthly' : null,
        isLatest ? isoDateOffset(now, -1, 5) : null,
        null
      );

      insertExp.run(
        userId,
        cardAccId,
        cat('Subscriptions'),
        1350,
        'Amazon Prime Video',
        'Second streaming subscription',
        isoDateOffset(now, m, 9),
        isLatest ? 1 : 0,
        isLatest ? 'monthly' : null,
        isLatest ? isoDateOffset(now, -1, 9) : null,
        null
      );

      // Price increase on CloudDrive Pro (from 1800 -> 2600 in last 2 months)
      const cloudAmt = m <= 1 ? 2600 : 1800;
      insertExp.run(
        userId,
        cardAccId,
        cat('Subscriptions'),
        cloudAmt,
        'CloudDrive Pro',
        '2TB storage plan',
        isoDateOffset(now, m, 14),
        isLatest ? 1 : 0,
        isLatest ? 'monthly' : null,
        isLatest ? isoDateOffset(now, -1, 14) : null,
        null
      );

      // Recurring Fitness Club membership (3+ months in Entertainment/Personal Care)
      insertExp.run(
        userId,
        walletAccId,
        cat('Personal Care'),
        4500,
        'IronCore Gym',
        'Monthly club dues',
        isoDateOffset(now, m, 3),
        isLatest ? 1 : 0,
        isLatest ? 'monthly' : null,
        isLatest ? isoDateOffset(now, -1, 3) : null,
        null
      );

      // 3. Baseline Food Delivery for months 5..1 (~4,200/mo)
      if (m > 0) {
        insertExp.run(
          userId,
          walletAccId,
          cat('Food Delivery'),
          2100,
          'Foodpanda',
          'Weekend dinner delivery',
          isoDateOffset(now, m, 11),
          0,
          null,
          null,
          'worth'
        );
        insertExp.run(
          userId,
          walletAccId,
          cat('Food Delivery'),
          2150,
          'Foodpanda',
          'Late work order',
          isoDateOffset(now, m, 22),
          0,
          null,
          null,
          null
        );
      }

      // Baseline Dining Out
      insertExp.run(
        userId,
        cardAccId,
        cat('Dining Out'),
        3600,
        'Monsoon Bistro',
        'Friends dinner',
        isoDateOffset(now, m, 19),
        0,
        null,
        null,
        'worth'
      );
    }

    // 4. Current month Food Delivery SPIKE (> 1.4x 3-month avg of ~4,250 -> ~14,500 this month!)
    const curDay = Math.min(now.getUTCDate(), 26);
    const spikeDays = [2, 4, 7, 10, 13, 16, 19].filter((d) => d <= Math.max(curDay, 2));
    // Always ensure at least 5 spike entries in current month (up to today)
    for (let i = 0; i < 6; i++) {
      const daysBack = i * 3 + 1;
      const dStr = isoDaysAgo(now, Math.min(daysBack, Math.max(1, curDay - 1)));
      // Keep inside current month
      const safeDate = dStr.slice(0, 7) === now.toISOString().slice(0, 7) ? dStr : now.toISOString().slice(0, 10);
      insertExp.run(
        userId,
        walletAccId,
        cat('Food Delivery'),
        2450,
        i % 2 === 0 ? 'Foodpanda' : 'Cheetay',
        'Quick meal delivery',
        safeDate,
        0,
        null,
        null,
        i >= 3 ? 'regret' : null
      );
    }
    void spikeDays;

    // 5. Many small daily Chai / Snack purchases in past 45 days (under 10% of avg expense)
    for (let i = 1; i <= 14; i++) {
      const dStr = isoDaysAgo(now, i * 2);
      insertExp.run(
        userId,
        cashAccId,
        cat('Dining Out'),
        320,
        'Quetta Chai Corner',
        'Afternoon doodh patti & samosa',
        dStr,
        0,
        null,
        null,
        null
      );
    }

    // 6. Regret-tagged impulse Shopping purchases
    const regretMerchants = [
      { merchant: 'Daraz Flash Sale', amt: 4900, note: 'Impulse gadget accessory', days: 5 },
      { merchant: 'Daraz Flash Sale', amt: 3600, note: 'Unneeded desk lamp', days: 12 },
      { merchant: 'Outfitters', amt: 6200, note: 'Extra jacket on impulse', days: 18 },
      { merchant: 'Khaadi Studio', amt: 5400, note: 'Bought during promo rush', days: 27 },
    ];
    for (const r of regretMerchants) {
      insertExp.run(
        userId,
        cardAccId,
        cat('Shopping'),
        r.amt,
        r.merchant,
        r.note,
        isoDaysAgo(now, r.days),
        0,
        null,
        null,
        'regret'
      );
    }

    // Budgets
    const insertBudget = db.prepare('INSERT INTO budgets (user_id, category_id, monthly_limit) VALUES (?, ?, ?)');
    insertBudget.run(userId, cat('Rent'), 45000);
    insertBudget.run(userId, cat('Utilities'), 18000);
    insertBudget.run(userId, cat('Groceries'), 20000);
    insertBudget.run(userId, cat('Transport'), 10000);
    insertBudget.run(userId, cat('Food Delivery'), 8000);
    insertBudget.run(userId, cat('Dining Out'), 10000);
    insertBudget.run(userId, cat('Subscriptions'), 4000);
    insertBudget.run(userId, cat('Shopping'), 12000);

    // Savings Goals
    const insertGoal = db.prepare(
      'INSERT INTO goals (user_id, name, target_amount, saved_amount, target_date) VALUES (?, ?, ?, ?, ?)'
    );
    insertGoal.run(userId, 'Emergency Reserve (6 Months)', 450000, 165000, isoDateOffset(now, -10, 1));
    insertGoal.run(userId, 'Northern Areas Family Trip', 180000, 52000, isoDateOffset(now, -5, 15));

    // Wishlist items (24h cooling-off)
    const insertWish = db.prepare(
      'INSERT INTO wishlist (user_id, category_id, account_id, amount, merchant, note, remind_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const tomorrow = new Date(now.getTime() + 18 * 3600 * 1000).toISOString();
    const ready = new Date(now.getTime() - 2 * 3600 * 1000).toISOString();
    insertWish.run(
      userId,
      cat('Shopping'),
      cardAccId,
      14500,
      'Sony Wireless Earbuds',
      'Wait 24h before checking out',
      tomorrow,
      'waiting'
    );
    insertWish.run(
      userId,
      cat('Shopping'),
      walletAccId,
      7800,
      'Mechanical Keyboard',
      'Cooling-off period completed',
      ready,
      'waiting'
    );

    // Seed initial learned rule
    db.prepare(
      'INSERT INTO categorization_rules (user_id, keyword, category_id, hits) VALUES (?, ?, ?, ?)'
    ).run(userId, 'quetta chai corner', cat('Dining Out'), 5);
  });

  tx();

  refreshUserSuggestions(db, userId, now);
  awardBadges(db, userId);

  return userId;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const db = initDatabase();
  const userId = seedDemoData(db, true);
  const expCount = (db.prepare('SELECT COUNT(*) as cnt FROM expenses WHERE user_id = ?').get(userId) as { cnt: number }).cnt;
  const sugCount = (db.prepare('SELECT COUNT(*) as cnt FROM suggestions WHERE user_id = ?').get(userId) as { cnt: number }).cnt;
  console.log(`Seeded demo@spendwise.local (id=${userId}) with ${expCount} expenses and ${sugCount} suggestions.`);
}
