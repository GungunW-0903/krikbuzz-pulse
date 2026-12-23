import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { isOverLocked } from '../domain/predictions.js';
import { getMatchScoreboard } from '../services/matchService.js';

export const predictionsRouter = Router({ mergeParams: true });

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(20),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

// POST /api/matches/:id/predictions — server-side over lock + DB UNIQUE constraint (409 on duplicate/locked)
predictionsRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const body = predictionSchema.parse(req.body);
    const userId = req.user!.sub;

    const full = await getMatchScoreboard(matchId);
    if (!full) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }

    const { match, scoreboard } = full;
    const lock = isOverLocked({
      innings: body.innings,
      over: body.over,
      currentInnings: scoreboard.currentInnings,
      startedOver: scoreboard.startedOver,
      status: scoreboard.status,
      oversLimit: scoreboard.oversLimit,
    });

    if (lock.locked) {
      res.status(409).json({ error: lock.reason ?? 'Over is locked for predictions.' });
      return;
    }

    try {
      // Serialize the eligibility check with the delivery writer. Recheck after acquiring
      // the row lock so a concurrent first ball cannot slip between check and insert.
      const prediction = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
        const current = await tx.match.findUniqueOrThrow({ where: { id: matchId } });
        if (current.cycle !== match.cycle || current.status === 'completed' ||
            body.innings < current.currentInnings ||
            (current.status === 'innings_break' && body.innings === current.currentInnings)) return null;
        const started = await tx.ball.findFirst({
          where: { matchId, cycle: current.cycle, innings: body.innings, over: { gte: body.over } },
          select: { seq: true },
        });
        if (started) return null;
        return tx.prediction.create({
          data: { matchId, userId, cycle: current.cycle, ...body },
        });
      });
      if (!prediction) {
        res.status(409).json({ error: 'The over is locked. Refresh the match and try the next over.' });
        return;
      }
      res.status(201).json({ prediction });
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        res.status(409).json({
          error: `You already submitted a prediction for Innings ${body.innings}, Over ${body.over}.`,
        });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/predictions/me
predictionsRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { cycle: true } });
    if (!match) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }

    const predictions = await prisma.prediction.findMany({
      where: {
        matchId,
        userId: req.user!.sub,
        cycle: match.cycle,
      },
      orderBy: [{ innings: 'desc' }, { over: 'desc' }],
    });
    res.json({ predictions });
  } catch (err) {
    next(err);
  }
});
