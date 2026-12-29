import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, corsOrigins } from './config/env.js';
import { logError, logInfo } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { initWebPush } from './lib/push.js';
import { closeRedisBridge, initRedisBridge } from './lib/redis.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { matchesRouter } from './routes/matches.js';
import { chasesRouter } from './routes/chases.js';
import { predictionsRouter } from './routes/predictions.js';
import { chatRouter } from './routes/chat.js';
import { askRouter } from './routes/ask.js';
import { pushRouter } from './routes/push.js';
import { telemetryRouter } from './routes/telemetry.js';
import {
  ensureBootstrapData,
  recoverPendingPredictionSettlements,
} from './services/matchService.js';
import { closeWsHub, initWsHub } from './realtime/wsHub.js';
import { startCommentaryWorker, stopCommentaryWorker } from './ai/commentary.js';
import { startDemoSimulator, stopDemoSimulator, wakeSimulator } from './simulator/matchSimulator.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: (origin, cb) => {
        // Allow server-to-server / curl / automated tests with no Origin header
        if (!origin) return cb(null, true);
        if (corsOrigins.includes('*') || corsOrigins.includes(origin)) return cb(null, true);
        // Allow Cloudflare Pages preview URLs if configured via wildcard pattern
        if (corsOrigins.some((allowed) => allowed.startsWith('*.') && origin.endsWith(allowed.slice(1)))) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '256kb' }));

  // Exact evaluator contract routes (health & telemetry intentionally do NOT wake idle simulator)
  const wakeOnMatchActivity = (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
    wakeSimulator('api');
    next();
  };
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/matches/:id/predictions', wakeOnMatchActivity, predictionsRouter);
  app.use('/api/matches/:id/chat', wakeOnMatchActivity, chatRouter);
  app.use('/api/matches/:id/ask', wakeOnMatchActivity, askRouter);
  app.use('/api/matches/:id/telemetry', telemetryRouter);
  app.use('/api/chases', wakeOnMatchActivity, chasesRouter);
  app.use('/api/matches', wakeOnMatchActivity, matchesRouter);
  app.use('/api/push', pushRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function main() {
  await ensureBootstrapData();
  await recoverPendingPredictionSettlements();
  await initRedisBridge();
  initWebPush();

  const app = createApp();
  const server = http.createServer(app);
  initWsHub(server);

  server.listen(env.PORT, env.NODE_ENV === 'test' ? '127.0.0.1' : '0.0.0.0', () => {
    logInfo('server', `Krikbuzz Pulse API + WS ready on :${env.PORT}`, {
      instanceId: env.INSTANCE_ID,
      env: env.NODE_ENV,
      simulator: env.ENABLE_SIMULATOR,
    });
  });

  startCommentaryWorker(600);
  startDemoSimulator();

  const shutdown = async (signal: string) => {
    logInfo('server', `Received ${signal} — shutting down gracefully...`);
    stopDemoSimulator();
    stopCommentaryWorker();
    await closeWsHub();
    await closeRedisBridge();
    await prisma.$disconnect();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logError('server', 'Fatal startup error', {
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  });
  process.exit(1);
});
