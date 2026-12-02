# SpendWise — Personal Expense Manager, Leak Analyzer & AI Advisor

A full-stack personal expense manager, spending leak analyzer, and AI financial advisor built with **React**, **TypeScript**, **Tailwind CSS**, **Express**, **SQLite (`better-sqlite3`)**, and **Gemini (`@google/genai`)**.

Designed for **Pakistan (PKR)** and **international users (160+ world currencies)** with customizable **Light**, **Dark**, and **Creative Studio** themes.

---

## Features

1. **Authentication & Privacy**
   - Email & password sign-up / log-in / log-out with `bcryptjs` and JWT in `httpOnly` cookies
   - Rate-limited auth routes, `helmet`, strict CORS, and `zod` input validation
   - Optional client-side SHA-256 PIN lock screen, full JSON data export, and account deletion
2. **Expense Tracking & Smart Capture**
   - Quick-add expense bottom sheet (`<= 3` taps) with live auto-categorization and rule learning from edits
   - Support for both Pakistani and international merchants (`Careem`, `Foodpanda`, `Daraz`, `K-Electric`, `Imtiaz`, `Netflix`, `Uber`, `Amazon`, etc.)
   - **Voice entry** via Web Speech API (`"spent 500 on lunch"`)
   - **Receipt scan** via client-side OCR (`tesseract.js`)
   - **Recurring expenses** (`weekly`, `monthly`, `yearly`) auto-generated on startup and daily
   - Multi-account balances (`Cash`, `Bank`, `Wallet`, `Card`), search, filter, sort, edit, and delete
3. **Dashboard & Analytics**
   - Monthly spend vs last month delta, remaining budget, and Needs vs Wants split bar
   - Small-spend monthly & yearly leak projection
   - Recharts Category Donut, Daily Spending Bar Chart, and 6-Month Trend Line Chart
   - Top 5 Categories, Top 5 Merchants, Weekly Summary action card, and Streaks & Badges
4. **"What Can I Stop?" Leak Engine (`server/src/analysis`)**
   - Six independent detectors: **Subscription Leaks** (duplicates, price hikes, unused), **Recurring Charges**, **Category Spikes (`> 1.4x`)**, **Wants Overspend (`> 30%`)**, **Small-Expense Leaks**, and **Regret Patterns**
   - Ranked by monthly savings descending with local cheaper-alternative hints (`alternatives.json`)
   - Accept (optionally link to a Savings Goal), Dismiss, or Snooze for 7 days
5. **What-If Simulator**
   - Per-category `0–100%` sliders showing new monthly spend, monthly/yearly savings, goal acceleration (`months sooner`), and **Apply as Budget**
6. **Budgets, Alerts & Family Sharing**
   - Monthly category budgets with Healthy / 80% Amber / 100% Red states and browser + in-app alerts
   - Daily/weekly spending limits, recurring bill due-date reminders, and invite-code Family Shared Budgets
7. **Goals, Wishlist & Behavioral Nudges**
   - Savings goals with linked accepted cuts, predicted completion dates, and manual contributions
   - Post-save **Worth it / Regret** prompt and 24-hour cooling-off **Wishlist**
8. **AI Financial Advisor Chatbot**
   - Server-side Gemini (`gemini-4-hydrogen`) advisor (`POST /api/chat`) with live context of your spending, budgets, detected leaks, and goals
9. **Themes, Multi-Currency & PWA**
   - **Light**, **Dark**, **System Default**, and **Creative Studio** (4 palettes + custom accent color picker)
   - Searchable **160+ currencies** (PKR, USD, EUR, GBP, AED, SAR, etc.) with optional balance conversion
   - Installable Progressive Web App (`vite-plugin-pwa` manifest + service worker + in-app install button)

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router, Recharts, Tesseract.js, jsPDF, Lucide Icons
- **Backend:** Node.js, Express 4, TypeScript (`tsx`), Zod, Helmet, Express Rate Limit
- **Database:** SQLite (`better-sqlite3`) stored locally at `./data/spendwise.db`
- **AI:** `@google/genai` (`gemini-4-hydrogen`)
- **Testing:** Vitest + Supertest

---

## Quick Start (Local Development)

### 1. Prerequisites
- Node.js **v20+** (recommended v22+)
- npm **v10+**

### 2. Install & Run
```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure environment variables
cp .env.example .env
# Add your GEMINI_API_KEY in .env to enable the AI Advisor chatbot

# 3. Seed the demo account (demo@spendwise.local / demo1234)
npm run seed

# 4. Start the full-stack app (Express API + Vite frontend on port 3000)
npm run dev
```

Open **http://localhost:3000** in your browser and click **Fill Demo Account** to test every feature immediately.

### Available Scripts
| Script | Description |
| --- | --- |
| `npm run dev` | Starts Express + Vite dev server on `http://localhost:3000` |
| `npm run seed` | Resets & seeds `demo@spendwise.local` (`demo1234`) with 6 months of data |
| `npm test` | Runs all Vitest unit and Supertest API integration tests |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm start` | Runs the server (use `NODE_ENV=production npm start` after `npm run build`) |

---

## How to Push SpendWise to Your GitHub Account

Because local secrets (`.env`) and your SQLite database (`data/spendwise.db`) should never be uploaded to GitHub, `.gitignore` is already configured to exclude `node_modules/`, `dist/`, `.env*`, and `data/`.

### Option A: Using Git CLI (Recommended)

1. **Create a new empty repository on GitHub:**
   - Go to [https://github.com/new](https://github.com/new)
   - Name it `spendwise` (leave **"Add a README file"**, **".gitignore"**, and **"License"** unchecked so the repo starts empty)
   - Copy your repository URL, e.g. `https://github.com/<your-username>/spendwise.git`

2. **Initialize Git and push from your project root:**
   ```bash
   # Initialize git repository (if not already initialized)
   git init

   # Set your Git author identity (once per machine)
   git config user.name "Your Name"
   git config user.email "your-email@example.com"

   # Verify .env and data/ are NOT staged
   git status

   # Stage and commit all project files
   git add .
   git commit -m "Initial commit: SpendWise expense manager, leak analyzer & AI advisor"

   # Point to your GitHub repository and push
   git branch -M main
   git remote add origin https://github.com/<your-username>/spendwise.git
   git push -u origin main
   ```
   > **Authentication tip:** If Git asks for a password over HTTPS, use a **GitHub Personal Access Token (PAT)** (Settings → Developer settings → Personal access tokens → Tokens (classic) with `repo` scope) instead of your GitHub account password, or use SSH (`git@github.com:<your-username>/spendwise.git`).

### Option B: Using GitHub CLI (`gh`)
If you have the [GitHub CLI](https://cli.github.com/) installed:
```bash
gh auth login
git init
git add .
git commit -m "Initial commit: SpendWise expense manager"
gh repo create spendwise --public --source=. --remote=origin --push
```

### Option C: Download & Upload via VS Code / GitHub Desktop
1. Download/export the project folder from AI Studio to your computer.
2. Open the folder in **VS Code** (`Source Control` tab → **Publish to GitHub**) or **GitHub Desktop** (`File` → `Add Local Repository` → `Publish repository`).
3. Confirm `.env` and `data/` are excluded before publishing.

---

## Project Structure

```
├── server.ts                  # Unified Express + Vite entrypoint (port 3000)
├── server/src/
│   ├── app.ts                 # REST API routes, helmet, CORS, rate limiting
│   ├── auth.ts                # JWT httpOnly cookies & auth middleware
│   ├── chatbot.ts             # Server-side Gemini 4 Hydrogen advisor
│   ├── database.ts            # SQLite schema & default categories
│   ├── recurring.ts           # Startup + daily recurring expense generator
│   ├── seed.ts                # 6-month demo data seeder
│   ├── suggestionsSync.ts     # Syncs detector results & awards badges
│   ├── validate.ts            # Zod validation schemas
│   └── analysis/
│       ├── alternatives.json  # Cheaper-alternative hints
│       ├── categorizer.ts     # Keyword rules, learning & voice parser
│       └── detectors.ts       # 6 spending leak detectors
├── src/
│   ├── components/            # AppLayout, AddExpenseSheet, ChatDrawer, ThemeCustomizer, CurrencyPicker
│   ├── context/AppContext.tsx # Auth, theme engine & global state
│   ├── i18n/en.ts             # Centralized UI strings
│   ├── pages/                 # Dashboard, Expenses, Insights, Simulator, Budgets, Goals, Wishlist, Reports, Chat, Settings
│   └── utils/                 # API client & multi-currency formatters
└── tests/                     # Vitest unit & Supertest API tests
```

---

## REST API Reference

- **Auth:** `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Settings & Privacy:** `PATCH /api/settings`, `POST /api/settings/verify-pin`, `GET /api/settings/export-all`, `DELETE /api/settings/account`
- **Accounts & Categories:** `GET/POST /api/accounts`, `PATCH/DELETE /api/accounts/:id`, `GET/POST /api/categories`, `DELETE /api/categories/:id`
- **Expenses:** `GET/POST /api/expenses`, `PATCH/DELETE /api/expenses/:id`, `POST /api/expenses/categorize-preview`, `POST /api/expenses/parse-voice`
- **Dashboard & Analysis:** `GET /api/dashboard`, `GET /api/suggestions`, `POST /api/suggestions/refresh`, `PATCH /api/suggestions/:id`
- **Simulator & Budgets:** `GET /api/simulator`, `POST /api/simulator/apply`, `GET/PUT /api/budgets`, `DELETE /api/budgets/:categoryId`
- **Family Share:** `GET /api/family`, `POST /api/family/invite`, `POST /api/family/join`, `DELETE /api/family/:id`
- **Goals & Wishlist:** `GET/POST /api/goals`, `POST /api/goals/:id/contribute`, `DELETE /api/goals/:id`, `GET/POST /api/wishlist`, `POST /api/wishlist/:id/confirm`, `DELETE /api/wishlist/:id`
- **Reports & AI Advisor:** `POST /api/import/csv`, `GET /api/reports/monthly`, `GET/POST/DELETE /api/chat`
