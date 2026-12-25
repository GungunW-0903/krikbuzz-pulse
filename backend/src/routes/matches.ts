import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '../middleware/authMiddleware.js';
import { prisma } from '../lib/prisma.js';
import {
  advanceMatchOneStep,
  getBallsSince,
  getMatchLeaderboard,
  getMatchScoreboard,
} from '../services/matchService.js';
import type { ForcedDeliveryEvent } from '../domain/cricket.js';

export const matchesRouter = Router();

// GET /api/matches — lists all matches including always-live id="demo"
matchesRouter.get('/', async (_req, res, next) => {
  try {
    const matches = await prisma.match.findMany({
      where: { NOT: { id: { startsWith: 'chase-' } } }, orderBy: { createdAt: 'asc' },
    });
    const summaries = await Promise.all(
      matches.map(async (m) => {
        const full = await getMatchScoreboard(m.id);
        return full?.scoreboard ?? m;
      })
    );
    res.json({ matches: summaries });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id — full live scoreboard snapshot
matchesRouter.get('/:id', async (req, res, next) => {
  try {
    const full = await getMatchScoreboard(req.params.id);
    if (!full) {
      res.status(404).json({ error: `Match '${req.params.id}' not found.` });
      return;
    }
    res.json({ match: full.scoreboard });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/balls?since=<seq> — exact contract: { "balls": [...] }
matchesRouter.get('/:id/balls', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { lastSeq: true } });
    if (!match) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }

    const sinceRaw = req.query.since;
    const sinceParsed =
      typeof sinceRaw === 'string' && sinceRaw.trim() !== '' ? Number.parseInt(sinceRaw, 10) : 0;
    const sinceSeq = Number.isFinite(sinceParsed) && sinceParsed >= 0 ? sinceParsed : 0;

    const balls = await getBallsSince(matchId, sinceSeq, undefined, match.lastSeq);
    res.json({ balls, lastSeq: match.lastSeq });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/leaderboard — live sorted prediction leaderboard
matchesRouter.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const match = await prisma.match.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!match) {
      res.status(404).json({ error: `Match '${req.params.id}' not found.` });
      return;
    }
    const leaderboard = await getMatchLeaderboard(req.params.id);
    res.json({ leaderboard });
  } catch (err) {
    next(err);
  }
});

const simulateSchema = z.object({
  event: z.enum(['dot', '1', '2', '4', '6', 'W', 'wide', 'noball']).optional(),
  count: z.coerce.number().int().min(1).max(6).optional().default(1),
});

// POST /api/matches/:id/simulate — ADMIN ONLY (401 unauth, 403 fan, 200 admin)
matchesRouter.post('/:id/simulate', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    if (matchId.startsWith('chase-')) {
      res.status(409).json({ error: 'This room plays a fixed over.' });
      return;
    }
    const body = simulateSchema.parse(req.body ?? {});
    const count = body.count ?? 1;
    let lastResult = null;
    for (let i = 0; i < count; i += 1) {
      lastResult = await advanceMatchOneStep(matchId, body.event as ForcedDeliveryEvent | undefined);
    }
    res.json({
      simulated: count,
      ball: lastResult?.ball ?? null,
      scoreboard: lastResult?.scoreboard ?? null,
    });
  } catch (err) {
    next(err);
  }
});
