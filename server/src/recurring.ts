import type Database from 'better-sqlite3';

export function computeNextDueDate(dateStr: string, recurrence: 'weekly' | 'monthly' | 'yearly'): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  if (recurrence === 'weekly') {
    d.setUTCDate(d.getUTCDate() + 7);
  } else if (recurrence === 'monthly') {
    d.setUTCMonth(d.getUTCMonth() + 1);
  } else {
    d.setUTCFullYear(d.getUTCFullYear() + 1);
  }
  return d.toISOString().slice(0, 10);
}

interface RecurringTemplate {
  id: number;
  user_id: number;
  account_id: number;
  category_id: number;
  amount: number;
  merchant: string;
  note: string;
  date: string;
  recurrence: 'weekly' | 'monthly' | 'yearly';
  next_due_date: string;
}

export function processRecurringExpenses(db: Database.Database, targetUserId?: number): number {
  const today = new Date().toISOString().slice(0, 10);
  const query = targetUserId
    ? `SELECT id, user_id, account_id, category_id, amount, merchant, note, date, recurrence, next_due_date
       FROM expenses
       WHERE is_recurring = 1 AND recurrence IS NOT NULL AND next_due_date IS NOT NULL AND next_due_date <= ? AND user_id = ?`
    : `SELECT id, user_id, account_id, category_id, amount, merchant, note, date, recurrence, next_due_date
       FROM expenses
       WHERE is_recurring = 1 AND recurrence IS NOT NULL AND next_due_date IS NOT NULL AND next_due_date <= ?`;

  const templates = (
    targetUserId ? db.prepare(query).all(today, targetUserId) : db.prepare(query).all(today)
  ) as RecurringTemplate[];

  if (templates.length === 0) return 0;

  let created = 0;
  const insertStmt = db.prepare(`
    INSERT INTO expenses (user_id, account_id, category_id, amount, merchant, note, date, is_recurring, recurrence, next_due_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL)
  `);
  const updateBalance = db.prepare('UPDATE accounts SET balance = balance - ? WHERE id = ? AND user_id = ?');
  const updateNextDue = db.prepare('UPDATE expenses SET next_due_date = ? WHERE id = ?');

  const tx = db.transaction(() => {
    for (const tpl of templates) {
      let due = tpl.next_due_date;
      let guard = 0;
      while (due <= today && guard < 12) {
        insertStmt.run(
          tpl.user_id,
          tpl.account_id,
          tpl.category_id,
          tpl.amount,
          tpl.merchant,
          tpl.note ? `${tpl.note} (Auto-recurring)` : 'Auto-recurring',
          due
        );
        updateBalance.run(tpl.amount, tpl.account_id, tpl.user_id);
        due = computeNextDueDate(due, tpl.recurrence);
        created++;
        guard++;
      }
      updateNextDue.run(due, tpl.id);
    }
  });

  tx();
  return created;
}
