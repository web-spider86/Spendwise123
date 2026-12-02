import { GoogleGenAI } from '@google/genai';
import type Database from 'better-sqlite3';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function buildUserFinancialContext(db: Database.Database, userId: number): string {
  const user = db
    .prepare('SELECT name, currency, monthly_income, daily_limit, weekly_limit, plan FROM users WHERE id = ?')
    .get(userId) as
    | {
        name: string;
        currency: string;
        monthly_income: number;
        daily_limit: number | null;
        weekly_limit: number | null;
        plan: string;
      }
    | undefined;

  if (!user) return '';

  const now = new Date();
  const thisMonth = now.toISOString().slice(0, 7);
  const lastMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const lastMonth = lastMonthDate.toISOString().slice(0, 7);

  const monthTotals = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN substr(date, 1, 7) = ? THEN amount ELSE 0 END), 0) as this_month,
        COALESCE(SUM(CASE WHEN substr(date, 1, 7) = ? THEN amount ELSE 0 END), 0) as last_month
       FROM expenses WHERE user_id = ?`
    )
    .get(thisMonth, lastMonth, userId) as { this_month: number; last_month: number };

  const catBreakdown = db
    .prepare(
      `SELECT c.name, c.kind, COALESCE(SUM(e.amount), 0) as total, b.monthly_limit
       FROM categories c
       LEFT JOIN expenses e ON e.category_id = c.id AND e.user_id = ? AND substr(e.date, 1, 7) = ?
       LEFT JOIN budgets b ON b.category_id = c.id AND b.user_id = ?
       WHERE c.user_id IS NULL OR c.user_id = ?
       GROUP BY c.id
       HAVING total > 0 OR monthly_limit IS NOT NULL
       ORDER BY total DESC`
    )
    .all(userId, thisMonth, userId, userId) as Array<{
      name: string;
      kind: string;
      total: number;
      monthly_limit: number | null;
    }>;

  const topMerchants = db
    .prepare(
      `SELECT merchant, COUNT(*) as count, ROUND(SUM(amount), 2) as total
       FROM expenses
       WHERE user_id = ? AND substr(date, 1, 7) = ?
       GROUP BY LOWER(merchant)
       ORDER BY total DESC LIMIT 6`
    )
    .all(userId, thisMonth) as Array<{ merchant: string; count: number; total: number }>;

  const activeSuggestions = db
    .prepare(
      `SELECT title, monthly_saving, status FROM suggestions
       WHERE user_id = ? AND status IN ('new', 'accepted')
       ORDER BY monthly_saving DESC LIMIT 8`
    )
    .all(userId) as Array<{ title: string; monthly_saving: number; status: string }>;

  const goals = db
    .prepare('SELECT name, target_amount, saved_amount, target_date FROM goals WHERE user_id = ?')
    .all(userId) as Array<{ name: string; target_amount: number; saved_amount: number; target_date: string }>;

  const accounts = db
    .prepare('SELECT name, type, balance FROM accounts WHERE user_id = ?')
    .all(userId) as Array<{ name: string; type: string; balance: number }>;

  return [
    `User: ${user.name} | Preferred Currency: ${user.currency} | Monthly Income: ${user.monthly_income || 'Not set'}`,
    `This Month (${thisMonth}) Spend: ${monthTotals.this_month.toFixed(2)} ${user.currency} | Last Month (${lastMonth}): ${monthTotals.last_month.toFixed(2)} ${user.currency}`,
    `Accounts: ${accounts.map((a) => `${a.name} (${a.type}): ${a.balance.toFixed(2)} ${user.currency}`).join('; ') || 'None'}`,
    `Category Spend & Budgets This Month:\n${catBreakdown.map((c) => `- ${c.name} [${c.kind}]: spent ${c.total.toFixed(2)}${c.monthly_limit ? ` / budget ${c.monthly_limit.toFixed(2)}` : ''}`).join('\n') || 'No spending logged yet.'}`,
    `Top Merchants This Month: ${topMerchants.map((m) => `${m.merchant} (${m.count}x, ${m.total} ${user.currency})`).join(', ') || 'None'}`,
    `Detected Spending Leaks / Cuts:\n${activeSuggestions.map((s) => `- [${s.status}] ${s.title}: saves ~${s.monthly_saving} ${user.currency}/mo`).join('\n') || 'None'}`,
    `Savings Goals: ${goals.map((g) => `${g.name} (${g.saved_amount}/${g.target_amount} ${user.currency}, due ${g.target_date})`).join('; ') || 'None'}`,
  ].join('\n\n');
}

export async function generateFinancialAdvisorReply(
  db: Database.Database,
  userId: number,
  userMessage: string
): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'Gemini AI is not configured. Please add a valid GEMINI_API_KEY in Settings > Secrets to chat with your financial advisor.'
    );
  }

  const history = db
    .prepare('SELECT role, content FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT 12')
    .all(userId) as Array<{ role: 'user' | 'assistant'; content: string }>;

  const chronological = history.reverse();
  const contextSnapshot = buildUserFinancialContext(db, userId);

  const systemInstruction = `You are SpendWise Advisor, a calm, practical, encouraging personal finance coach inside the SpendWise app.
Always speak in the user's preferred currency and reference their real numbers accurately.
Be concise (3-6 sentences or crisp bullet points), actionable, and specific—help them spot spending leaks, compare Pakistan/international living costs when relevant, optimize budgets, and reach savings goals faster.
Never invent numbers that aren't in their financial snapshot.

USER LIVE FINANCIAL SNAPSHOT:
${contextSnapshot}`;

  const contents = [
    ...chronological.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    { role: 'user', parts: [{ text: userMessage }] },
  ];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('The advisor returned an empty response. Please try again.');
  }
  return text;
}
