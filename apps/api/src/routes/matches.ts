import crypto from 'node:crypto';
import { Router } from 'express';
import { isPredictionAllowed, predictionSchema, simulateSchema } from '@krikbuzz/shared';
import { pool } from '../db/pool.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import {
  getBallsSince,
  getLeaderboard,
  getMatchCurrentStartedOver,
  getMatchScoreboard,
  listMatchesWithScoreboards,
  recordNextDelivery,
} from '../services/matchService.js';

export const matchesRouter = Router();

// GET /api/matches — exact contract: list of matches with live computed scoreboards
matchesRouter.get('/', async (_req, res, next) => {
  try {
    const matches = await listMatchesWithScoreboards();
    res.status(200).json({ matches });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id — full live scoreboard
matchesRouter.get('/:id', async (req, res, next) => {
  try {
    const match = await getMatchScoreboard(String(req.params.id));
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/balls?since=<seq> -> 200 { "balls": [...] } strictly after seq ASC
matchesRouter.get('/:id/balls', async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const exists = await pool.query('SELECT last_seq FROM matches WHERE id = $1', [matchId]);
    if (exists.rowCount === 0) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const raw = req.query.since;
    const parsed = typeof raw === 'string' && raw.trim() !== '' ? Number.parseInt(raw, 10) : 0;
    const since = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    const balls = await getBallsSince(matchId, since);
    res.status(200).json({ balls, lastSeq: exists.rows[0].last_seq });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/predictions — auth required; locked once over starts; UNIQUE -> 409
matchesRouter.post('/:id/predictions', requireAuth, async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const parsed = predictionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid prediction payload.', details: parsed.error.flatten().fieldErrors });
      return;
    }
    const { innings, over, bucket } = parsed.data;

    const meta = await getMatchCurrentStartedOver(matchId);
    if (!meta) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const check = isPredictionAllowed({
      innings,
      over,
      currentInnings: meta.innings,
      currentStartedOver: meta.startedOver,
      status: meta.status,
      oversLimit: meta.oversLimit,
    });
    if (!check.allowed) {
      res.status(409).json({ error: check.reason ?? 'Prediction window closed for this over.' });
      return;
    }

    try {
      const id = `prd_${crypto.randomUUID().slice(0, 12)}`;
      const inserted = await pool.query(
        `INSERT INTO predictions (id, user_id, match_id, innings, over_num, cycle, bucket)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, user_id, match_id, innings, over_num AS over, cycle, bucket, actual_runs, points, settled_at, created_at`,
        [id, req.user!.sub, matchId, innings, over, meta.cycle, bucket]
      );
      res.status(201).json({ prediction: inserted.rows[0] });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        res.status(409).json({ error: `Duplicate prediction: already locked Innings ${innings}, Over ${over}.` });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/predictions/me — current user's active cycle picks
matchesRouter.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const rows = await pool.query(
      `SELECT id, innings, over_num AS over, cycle, bucket, actual_runs, points, settled_at, created_at
       FROM predictions WHERE match_id = $1 AND user_id = $2 ORDER BY innings DESC, over_num DESC`,
      [matchId, req.user!.sub]
    );
    res.json({ predictions: rows.rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/summaries — G2 innings summaries
matchesRouter.get('/:id/summaries', async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const m = await pool.query<{ current_cycle: number }>('SELECT current_cycle FROM matches WHERE id = $1', [matchId]);
    if (m.rowCount === 0) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const rows = await pool.query(
      'SELECT innings, cycle, headline, highlights, source, created_at FROM innings_summaries WHERE match_id = $1 AND cycle = $2 ORDER BY innings ASC',
      [matchId, m.rows[0].current_cycle]
    );
    res.json({ summaries: rows.rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/leaderboard
matchesRouter.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const exists = await pool.query('SELECT 1 FROM matches WHERE id = $1', [matchId]);
    if (exists.rowCount === 0) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const leaderboard = await getLeaderboard(matchId);
    res.status(200).json({ leaderboard });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/simulate — ADMIN ONLY (401 unauth, 403 fan, 200 admin)
matchesRouter.post('/:id/simulate', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const matchId = String(req.params.id);
    const parsed = simulateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid simulate payload.', details: parsed.error.flatten().fieldErrors });
      return;
    }
    const result = await recordNextDelivery(matchId, parsed.data);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});
