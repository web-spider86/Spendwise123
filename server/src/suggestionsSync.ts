import type Database from 'better-sqlite3';
import { analyzeSpending, type AnalysisExpense, type CategoryMeta } from './analysis/detectors.js';

export function refreshUserSuggestions(db: Database.Database, userId: number, referenceDate?: Date): void {
  const categories = db
    .prepare('SELECT id, name, kind FROM categories WHERE user_id IS NULL OR user_id = ?')
    .all(userId) as CategoryMeta[];

  const expenses = db
    .prepare(
      `SELECT e.id, e.category_id, c.name as category_name, c.kind as category_kind,
              e.amount, e.merchant, e.note, e.date, e.is_recurring, e.recurrence, e.worth_it
       FROM expenses e
       JOIN categories c ON c.id = e.category_id
       WHERE e.user_id = ?
       ORDER BY e.date ASC`
    )
    .all(userId) as AnalysisExpense[];

  const detected = analyzeSpending(expenses, categories, referenceDate);

  const existing = db
    .prepare('SELECT id, type, title, status, snoozed_until, goal_id FROM suggestions WHERE user_id = ?')
    .all(userId) as Array<{
      id: number;
      type: string;
      title: string;
      status: string;
      snoozed_until: string | null;
      goal_id: number | null;
    }>;

  const existingByKey = new Map<string, (typeof existing)[number]>();
  for (const row of existing) {
    existingByKey.set(`${row.type}::${row.title}`, row);
  }

  const today = (referenceDate || new Date()).toISOString().slice(0, 10);

  const tx = db.transaction(() => {
    // Delete stale 'new' suggestions so fresh detection replaces them cleanly
    db.prepare(`DELETE FROM suggestions WHERE user_id = ? AND status = 'new'`).run(userId);

    const insertStmt = db.prepare(`
      INSERT INTO suggestions (
        user_id, type, title, detail, reason, monthly_saving, yearly_saving,
        confidence, alternative_hint, trigger_expense_ids, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')
    `);

    const updateExistingStmt = db.prepare(`
      UPDATE suggestions
      SET detail = ?, reason = ?, monthly_saving = ?, yearly_saving = ?,
          confidence = ?, alternative_hint = ?, trigger_expense_ids = ?, status = ?
      WHERE id = ?
    `);

    for (const d of detected) {
      const key = `${d.type}::${d.title}`;
      const match = existingByKey.get(key);
      const triggerJson = JSON.stringify(d.trigger_expense_ids);
      if (match && match.status !== 'new') {
        const nextStatus =
          match.status === 'snoozed' && match.snoozed_until && match.snoozed_until <= today
            ? 'new'
            : match.status;
        updateExistingStmt.run(
          d.detail,
          d.reason,
          d.monthly_saving,
          d.yearly_saving,
          d.confidence,
          d.alternative_hint,
          triggerJson,
          nextStatus,
          match.id
        );
      } else {
        insertStmt.run(
          userId,
          d.type,
          d.title,
          d.detail,
          d.reason,
          d.monthly_saving,
          d.yearly_saving,
          d.confidence,
          d.alternative_hint,
          triggerJson
        );
      }
    }
  });

  tx();
}

export function awardBadges(db: Database.Database, userId: number): void {
  const insertBadge = db.prepare(
    'INSERT OR IGNORE INTO badges (user_id, code, title, description) VALUES (?, ?, ?, ?)'
  );

  const acceptedCuts = db
    .prepare(`SELECT COUNT(*) as cnt FROM suggestions WHERE user_id = ? AND status = 'accepted'`)
    .get(userId) as { cnt: number };
  if (acceptedCuts.cnt >= 1) {
    insertBadge.run(userId, 'first_cut', 'First Cut Accepted', 'Accepted your first spending reduction insight.');
  }
  if (acceptedCuts.cnt >= 3) {
    insertBadge.run(userId, 'leak_hunter', 'Leak Hunter', 'Accepted 3 or more spending cuts.');
  }

  const totalExpenses = db
    .prepare('SELECT COUNT(*) as cnt FROM expenses WHERE user_id = ?')
    .get(userId) as { cnt: number };
  if (totalExpenses.cnt >= 10) {
    insertBadge.run(userId, 'steady_tracker', 'Consistent Logger', 'Logged 10 or more expenses.');
  }

  const goalsCount = db
    .prepare('SELECT COUNT(*) as cnt FROM goals WHERE user_id = ?')
    .get(userId) as { cnt: number };
  if (goalsCount.cnt >= 1) {
    insertBadge.run(userId, 'goal_setter', 'Goal Builder', 'Set a dedicated savings goal.');
  }

  const distinctDays = db
    .prepare(
      `SELECT COUNT(DISTINCT date) as cnt FROM expenses WHERE user_id = ? AND date >= date('now', '-7 days')`
    )
    .get(userId) as { cnt: number };
  if (distinctDays.cnt >= 5) {
    insertBadge.run(userId, '7_day_budget_streak', '7 Days Within Budget', 'Tracked spending actively this week.');
  }
}
