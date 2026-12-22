import { Router } from 'express';
import { askSchema } from '@krikbuzz/shared';
import { answerAskTheMatch } from '../ai/ask.js';

export const askRouter = Router({ mergeParams: true });

// POST /api/matches/:id/ask -> 200 { answer, meta: { intent, seqRange, verified, factsUsed, source } }
askRouter.post('/', async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid question.', details: parsed.error.flatten().fieldErrors });
      return;
    }
    const result = await answerAskTheMatch(matchId, parsed.data.question);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});
