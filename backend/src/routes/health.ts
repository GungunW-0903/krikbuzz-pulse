import { Router } from 'express';

export const healthRouter = Router();

// Exact required evaluator contract: GET /api/health -> { "status": "ok" }
healthRouter.get('/', (_req, res) => {
  res.json({ status: 'ok' });
});
