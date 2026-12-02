import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';
import { initDatabase } from '../server/src/database.js';
import { seedDemoData } from '../server/src/seed.js';

describe('SpendWise API Integration Tests', () => {
  const db = initDatabase(':memory:');
  const app = createApp(db, { disableRateLimit: true });

  beforeAll(() => {
    seedDemoData(db, true);
  });

  it('logs in demo user, reads dashboard, and returns >= 5 ranked insights', async () => {
    const agent = request.agent(app);

    const loginRes = await agent
      .post('/api/auth/login')
      .send({ email: 'demo@spendwise.local', password: 'demo1234' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe('demo@spendwise.local');

    const dashRes = await agent.get('/api/dashboard');
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.thisMonthTotal).toBeGreaterThan(0);

    const sugRes = await agent.get('/api/suggestions');
    expect(sugRes.status).toBe(200);
    expect(sugRes.body.suggestions.length).toBeGreaterThanOrEqual(5);
    expect(sugRes.body.potentialMonthlySaving).toBeGreaterThan(0);
  });

  it('supports signup, expense CRUD, rule learning, budgets, simulator, and validation', async () => {
    const agent = request.agent(app);

    const signupRes = await agent.post('/api/auth/signup').send({
      name: 'Bilal Ahmed',
      email: 'bilal@test.local',
      password: 'password123',
      currency: 'PKR',
    });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.user.currency).toBe('PKR');

    const accRes = await agent.get('/api/accounts');
    const accountId = accRes.body.accounts[0].id;
    const catRes = await agent.get('/api/categories');
    const transportCat = catRes.body.categories.find((c: { name: string }) => c.name === 'Transport');

    // Validation check
    const badExp = await agent.post('/api/expenses').send({
      account_id: accountId,
      category_id: transportCat.id,
      amount: -50,
      merchant: 'Test',
      date: '2026-12-01',
    });
    expect(badExp.status).toBe(400);

    // Create expense
    const createExp = await agent.post('/api/expenses').send({
      account_id: accountId,
      category_id: transportCat.id,
      amount: 750,
      merchant: 'My Local Ride',
      date: '2026-12-01',
    });
    expect(createExp.status).toBe(201);
    const expId = createExp.body.expense.id;

    // Learned categorization check
    const previewRes = await agent
      .post('/api/expenses/categorize-preview')
      .send({ merchant: 'My Local Ride', note: '' });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.category.id).toBe(transportCat.id);

    // Apply simulator budget
    const simRes = await agent
      .post('/api/simulator/apply')
      .send({ reductions: [{ category_id: transportCat.id, new_limit: 5000 }] });
    expect(simRes.status).toBe(200);

    // Delete expense
    const delRes = await agent.delete(`/api/expenses/${expId}`);
    expect(delRes.status).toBe(200);
  });
});
