import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { SlidingWindowLimiter } from '../domain/rateLimit.js';
import { isWebPushEnabled } from '../lib/push.js';
import { prisma } from '../lib/prisma.js';
import { optionalAuth } from '../middleware/authMiddleware.js';

export const pushRouter = Router();

const pushLimiter = new SlidingWindowLimiter(20, 60_000);

// Restrict outbound Web Push requests to known browser push services to prevent SSRF.
const ALLOWED_PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
];

function isAllowedPushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_PUSH_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    );
  } catch {
    return false;
  }
}

function checkPushLimit(req: Request, res: Response): boolean {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const rl = pushLimiter.check(key);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
    res.status(429).json({
      error: 'Too many push subscription requests. Please try again shortly.',
      retryAfterMs: rl.retryAfterMs,
    });
    return false;
  }
  return true;
}

pushRouter.get('/vapid-public-key', (_req, res) => {
  res.json({
    enabled: isWebPushEnabled(),
    publicKey: isWebPushEnabled() ? env.VAPID_PUBLIC_KEY : null,
  });
});

const subscribeSchema = z.object({
  matchId: z.string().min(1).max(120).default('demo'),
  subscription: z.object({
    endpoint: z
      .string()
      .url()
      .max(2048)
      .refine(isAllowedPushEndpoint, 'Push endpoint must be an HTTPS browser push service URL.'),
    keys: z.object({
      p256dh: z.string().min(1).max(256),
      auth: z.string().min(1).max(128),
    }),
  }),
});

pushRouter.post('/subscribe', optionalAuth, async (req, res, next) => {
  try {
    if (!checkPushLimit(req, res)) return;
    if (!isWebPushEnabled()) {
      res.status(503).json({ error: 'Web Push notifications are not configured on this server.' });
      return;
    }
    const body = subscribeSchema.parse(req.body);
    const match = await prisma.match.findUnique({ where: { id: body.matchId }, select: { id: true } });
    if (!match) {
      res.status(404).json({ error: `Match '${body.matchId}' not found.` });
      return;
    }
    await prisma.pushSubscription.upsert({
      where: { endpoint: body.subscription.endpoint },
      update: {
        matchId: body.matchId,
        userId: req.user?.sub ?? null,
        p256dh: body.subscription.keys.p256dh,
        auth: body.subscription.keys.auth,
      },
      create: {
        matchId: body.matchId,
        userId: req.user?.sub ?? null,
        endpoint: body.subscription.endpoint,
        p256dh: body.subscription.keys.p256dh,
        auth: body.subscription.keys.auth,
      },
    });
    res.status(201).json({ subscribed: true });
  } catch (err) {
    next(err);
  }
});

pushRouter.delete('/unsubscribe', async (req, res, next) => {
  try {
    if (!checkPushLimit(req, res)) return;
    const body = z.object({ endpoint: z.string().url().max(2048) }).parse(req.body);
    await prisma.pushSubscription.deleteMany({ where: { endpoint: body.endpoint } });
    res.json({ subscribed: false });
  } catch (err) {
    next(err);
  }
});
