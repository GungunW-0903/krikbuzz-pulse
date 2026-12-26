import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Router, type Request, type Response } from 'express';
import type { ForcedDeliveryEvent } from '../domain/cricket.js';
import { TEAM_AUSTRALIA, TEAM_INDIA } from '../domain/teams.js';
import { SlidingWindowLimiter } from '../domain/rateLimit.js';
import { prisma } from '../lib/prisma.js';
import { advanceMatchOneStep } from '../services/matchService.js';

const deliveries: ForcedDeliveryEvent[] = ['wide', '4', 'dot', '1', 'dot', '2', 'W'];
const playing = new Map<string, Promise<void>>();
const createChaseLimiter = new SlidingWindowLimiter(20, 60_000);
const playChaseLimiter = new SlidingWindowLimiter(30, 60_000);
export const chasesRouter = Router();

function checkChaseLimit(limiter: SlidingWindowLimiter, req: Request, res: Response): boolean {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const rl = limiter.check(key);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
    res.status(429).json({
      error: 'Too many scripted chase requests. Please try again shortly.',
      retryAfterMs: rl.retryAfterMs,
    });
    return false;
  }
  return true;
}

chasesRouter.post('/', async (req, res) => {
  if (!checkChaseLimit(createChaseLimiter, req, res)) return;
  // Short-lived practice rooms have no effect on the public fixture list.
  await prisma.match.deleteMany({
    where: { id: { startsWith: 'chase-' }, createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
  const room = await prisma.match.create({
    data: {
      id: 'chase-' + randomUUID(), title: 'Miss an over', shortTitle: 'IND vs AUS',
      format: 'Scripted chase', venue: 'Wankhede Stadium, Mumbai', oversLimit: 2,
      teamA: TEAM_INDIA.name, teamAShort: TEAM_INDIA.short, bowlingTeam: TEAM_INDIA.name,
      teamB: TEAM_AUSTRALIA.name, teamBShort: TEAM_AUSTRALIA.short, battingTeam: TEAM_AUSTRALIA.name,
      currentInnings: 2, target: 23,
    },
    select: { id: true },
  });
  res.status(201).json({ matchId: room.id });
});

async function playOver(id: string, since: number) {
  for (let seq = since; seq < deliveries.length; seq++) {
    await delay(1400);
    try {
      // The match writer checks the sequence again in its transaction. Concurrent
      // requests on different API instances can commit each scripted ball only once.
      await advanceMatchOneStep(id, deliveries[seq], { expectedSeq: seq, rng: () => 0.25 });
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode !== 409) throw error;
    }
  }
}

chasesRouter.post('/:id/play', async (req, res) => {
  if (!checkChaseLimit(playChaseLimiter, req, res)) return;
  const id = req.params.id;
  if (!/^chase-[0-9a-f-]{36}$/.test(id)) {
    res.status(404).json({ error: 'Unknown chase room.' });
    return;
  }
  const match = await prisma.match.findUnique({ where: { id }, select: { lastSeq: true } });
  if (!match) {
    res.status(404).json({ error: 'This chase room has expired. Start a fresh chase.' });
    return;
  }
  let run = playing.get(id);
  if (!run) {
    run = playOver(id, match.lastSeq).finally(() => playing.delete(id));
    playing.set(id, run);
  }
  await run;
  res.json({ lastSeq: deliveries.length });
});
