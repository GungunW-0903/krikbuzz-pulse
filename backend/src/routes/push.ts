import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { isWebPushEnabled } from '../lib/push.js';
import { prisma } from '../lib/prisma.js';
import { optionalAuth } from '../middleware/authMiddleware.js';

export const pushRouter = Router();

pushRouter.get('/vapid-public-key', (_req, res) => {
  res.json({
    enabled: isWebPushEnabled(),
    publicKey: isWebPushEnabled() ? env.VAPID_PUBLIC_KEY : null,
  });
});

const subscribeSchema = z.object({
  matchId: z.string().min(1).default('demo'),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
});

pushRouter.post('/subscribe', optionalAuth, async (req, res, next) => {
  try {
    const body = subscribeSchema.parse(req.body);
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
    const body = z.object({ endpoint: z.string().url() }).parse(req.body);
    await prisma.pushSubscription.deleteMany({ where: { endpoint: body.endpoint } });
    res.json({ subscribed: false });
  } catch (err) {
    next(err);
  }
});
