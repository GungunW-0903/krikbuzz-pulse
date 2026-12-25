import { Router } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { getRedisMode } from '../lib/redis.js';
import { telemetry } from '../lib/telemetry.js';
import { getMatchLastSeq } from '../services/matchService.js';

export const telemetryRouter = Router({ mergeParams: true });

// GET /api/matches/:id/telemetry — Live observability snapshot for Engine Room Drawer
telemetryRouter.get('/', async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const [lastSeq, pendingOutbox] = await Promise.all([
      getMatchLastSeq(matchId),
      prisma.commentaryJob.count({ where: { matchId, status: 'pending' } }),
    ]);

    res.json(
      telemetry.snapshot({
        instanceId: env.INSTANCE_ID,
        environment: env.NODE_ENV,
        redisMode: getRedisMode(),
        matchId,
        lastSeq,
        pendingOutbox,
      })
    );
  } catch (err) {
    next(err);
  }
});
