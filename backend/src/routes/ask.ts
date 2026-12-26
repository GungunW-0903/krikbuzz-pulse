import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth } from '../middleware/authMiddleware.js';
import { getMatchScoreboard } from '../services/matchService.js';
import { answerMatchQuestion } from '../ai/ask.js';
import { SlidingWindowLimiter } from '../domain/rateLimit.js';

export const askRouter = Router({ mergeParams: true });

const askLimiter = new SlidingWindowLimiter(30, 60_000);

const askSchema = z.object({
  question: z.string().trim().min(2, 'Question is too short.').max(260, 'Question is too long.'),
});

// POST /api/matches/:id/ask — Exact contract: { "answer": "..." } + grounding & citation metadata
askRouter.post('/', optionalAuth, async (req, res, next) => {
  try {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const rl = askLimiter.check(key);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
      res.status(429).json({
        error: 'Too many questions. Please wait a moment and try again.',
        retryAfterMs: rl.retryAfterMs,
      });
      return;
    }

    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const body = askSchema.parse(req.body);

    const full = await getMatchScoreboard(matchId);
    if (!full) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }

    const result = await answerMatchQuestion(body.question, full.scoreboard, full.cycleBalls);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
