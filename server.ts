import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/src/app.js';
import { initDatabase } from './server/src/database.js';
import { processRecurringExpenses } from './server/src/recurring.js';
import { seedDemoData } from './server/src/seed.js';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const db = initDatabase();

  // Ensure demo account exists for immediate live testing
  seedDemoData(db, false);

  // Process due recurring expenses on startup & every 24h
  processRecurringExpenses(db);
  setInterval(() => {
    try {
      processRecurringExpenses(db);
    } catch (err) {
      console.error('Recurring job error:', err);
    }
  }, 24 * 60 * 60 * 1000);

  const app = createApp(db);
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(404).send('Build not found');
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SpendWise server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SpendWise server:', err);
  process.exit(1);
});
