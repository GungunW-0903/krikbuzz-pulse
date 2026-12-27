import { Router } from 'express';
import { isCircuitOpen } from '../ai/gemini.js';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { getRedisMode } from '../lib/redis.js';
import { telemetry } from '../lib/telemetry.js';

export const telemetryRouter = Router({ mergeParams: true });

// GET /api/matches/:id/telemetry — Live observability snapshot for Engine Room Drawer
telemetryRouter.get('/', async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { lastSeq: true } });
    if (!match) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }
    const pendingOutbox = await prisma.commentaryJob.count({ where: { matchId, status: 'pending' } });
    // Sync cooldown expiry so Engine Room never shows a stale OPEN state after traffic pauses.
    isCircuitOpen();

    res.json(
      telemetry.snapshot({
        instanceId: env.INSTANCE_ID,
        environment: env.NODE_ENV,
        redisMode: getRedisMode(),
        matchId,
        lastSeq: match.lastSeq,
        pendingOutbox,
      })
    );
  } catch (err) {
    next(err);
  }
});
