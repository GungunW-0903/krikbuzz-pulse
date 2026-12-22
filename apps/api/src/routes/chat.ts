import crypto from 'node:crypto';
import { Router } from 'express';
import { chatSchema } from '@krikbuzz/shared';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { checkChatRateLimit, moderateMessage } from '../ai/moderation.js';
import { broadcastEvent } from '../realtime/wsHub.js';

export const chatRouter = Router({ mergeParams: true });

chatRouter.get('/', async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const rows = await pool.query<{
      id: string;
      match_id: string;
      user_id: string;
      user_name: string;
      user_role: 'fan' | 'admin';
      text: string;
      created_at: Date;
    }>(
      'SELECT id, match_id, user_id, user_name, user_role, text, created_at FROM chat_messages WHERE match_id = $1 ORDER BY created_at DESC LIMIT 60',
      [matchId]
    );
    res.json({
      messages: rows.rows.reverse().map((r) => ({
        id: r.id,
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        userRole: r.user_role,
        text: r.text,
        createdAt: r.created_at.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/chat — Sliding 5/10s (429 + Retry-After) + 2-layer Moderation (HTTP 422)
chatRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat message.', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const exists = await pool.query('SELECT 1 FROM matches WHERE id = $1', [matchId]);
    if (exists.rowCount === 0) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    // 1. Sliding-window rate limit: 5 messages / 10 seconds per user
    const rl = checkChatRateLimit(req.user!.sub);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        error: `Rate limit reached: max 5 messages per 10 seconds. Retry in ${rl.retryAfterSec}s.`,
        remaining: 0,
        retryAfterSec: rl.retryAfterSec,
      });
      return;
    }

    // 2. 2-layer Third Umpire moderation gate -> EXACTLY HTTP 422!
    const mod = await moderateMessage(parsed.data.text);
    if (!mod.allowed) {
      res.status(422).json({
        error: 'Message blocked by moderation.',
        code: 'MODERATION_BLOCKED',
        reason: mod.reason ?? 'Content violates community guidelines.',
      });
      return;
    }

    const id = `msg_${crypto.randomUUID().slice(0, 12)}`;
    const inserted = await pool.query<{ created_at: Date }>(
      `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING created_at`,
      [id, matchId, req.user!.sub, req.user!.name, req.user!.role, parsed.data.text]
    );

    const payload = {
      id,
      matchId,
      userId: req.user!.sub,
      userName: req.user!.name,
      userRole: req.user!.role,
      text: parsed.data.text,
      createdAt: inserted.rows[0].created_at.toISOString(),
    };

    await broadcastEvent(matchId, { type: 'chat', ...payload });
    res.status(201).json({ message: payload, remaining: rl.remaining });
  } catch (err) {
    next(err);
  }
});
