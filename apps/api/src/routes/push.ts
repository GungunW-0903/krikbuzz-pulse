import crypto from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { isPushEnabled } from '../lib/push.js';

export const pushRouter = Router();

function optionalUserId(authHeader?: string): string | null {
  if (!authHeader) return null;
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  try {
    const decoded = jwt.verify(parts[1].trim(), env.JWT_SECRET) as { sub?: string };
    return typeof decoded?.sub === 'string' ? decoded.sub : null;
  } catch {
    return null;
  }
}

pushRouter.get('/vapid-public-key', (_req, res) => {
  res.json({
    enabled: isPushEnabled(),
    publicKey: isPushEnabled() ? env.VAPID_PUBLIC_KEY : null,
  });
});

const subscribeSchema = z.object({
  matchId: z.string().min(1).max(64).default('demo'),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
});

pushRouter.post('/subscribe', async (req, res, next) => {
  try {
    const parsed = subscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid push subscription payload.', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { matchId, subscription } = parsed.data;
    const matchExists = await pool.query('SELECT 1 FROM matches WHERE id = $1', [matchId]);
    if (matchExists.rowCount === 0) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const userId = optionalUserId(req.headers.authorization);
    const id = `sub_${crypto.randomUUID().slice(0, 12)}`;

    await pool.query(
      `INSERT INTO push_subscriptions (id, user_id, match_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (endpoint) DO UPDATE
         SET user_id = EXCLUDED.user_id,
             match_id = EXCLUDED.match_id,
             p256dh = EXCLUDED.p256dh,
             auth = EXCLUDED.auth`,
      [id, userId, matchId, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth]
    );

    res.status(201).json({ subscribed: true, enabled: isPushEnabled() });
  } catch (err) {
    next(err);
  }
});

pushRouter.delete('/unsubscribe', async (req, res, next) => {
  try {
    const parsed = z.object({ endpoint: z.string().url() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid endpoint URL is required.' });
      return;
    }
    await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [parsed.data.endpoint]);
    res.status(200).json({ subscribed: false });
  } catch (err) {
    next(err);
  }
});
