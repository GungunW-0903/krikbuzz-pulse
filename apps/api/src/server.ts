import http from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, corsOrigins } from './config/env.js';
import { pool } from './db/pool.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { realtimeAdapter } from './realtime/adapter.js';
import { closeWsHub, initWsHub } from './realtime/wsHub.js';
import { startDemoSimulator, stopDemoSimulator } from './simulator/demoSimulator.js';
import { authRouter } from './routes/auth.js';
import { matchesRouter } from './routes/matches.js';
import { chatRouter } from './routes/chat.js';
import { askRouter } from './routes/ask.js';
import { pushRouter } from './routes/push.js';
import { initWebPush } from './lib/push.js';
import { aiTelemetry } from './ai/llm.js';
import { getActiveWsClientCount } from './realtime/wsHub.js';
import { getMatchLastSeq } from './services/matchService.js';

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (corsOrigins.includes('*') || corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '256kb' }));

  // Exact required health contract
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/push', pushRouter);
  app.use('/api/matches/:id/chat', chatRouter);
  app.use('/api/matches/:id/ask', askRouter);
  app.get('/api/matches/:id/telemetry', async (req, res) => {
    const matchId = String(req.params.id);
    const lastSeq = await getMatchLastSeq(matchId).catch(() => 0);
    res.json({
      instanceId: env.INSTANCE_ID,
      adapter: realtimeAdapter.mode,
      activeClients: getActiveWsClientCount(matchId),
      lastSeq,
      ai: { ...aiTelemetry },
    });
  });
  app.use('/api/matches', matchesRouter);

  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    const code = (err as { statusCode?: number; status?: number })?.statusCode ?? 500;
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (code >= 500) console.error('[http-error]', err);
    res.status(code).json({ error: code >= 500 ? 'Internal server error' : message });
  });

  return app;
}

async function main() {
  await runMigrations();
  await seedDatabase();
  await realtimeAdapter.init();
  initWebPush();

  const app = createApp();
  const server = http.createServer(app);
  initWsHub(server);

  server.listen(env.PORT, '0.0.0.0', () => {
    console.log(
      `[server] Krikbuzz Live — Stadium Radio API ready on :${env.PORT} (instance=${env.INSTANCE_ID}, adapter=${realtimeAdapter.mode})`
    );
  });

  startDemoSimulator();

  const shutdown = async () => {
    stopDemoSimulator();
    await closeWsHub();
    await realtimeAdapter.close();
    await pool.end();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});
