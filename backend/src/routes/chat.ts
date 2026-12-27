import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { checkChatRateLimit } from '../lib/redis.js';
import { moderateChatMessage } from '../ai/moderation.js';
import { broadcastMatchEvent } from '../realtime/wsHub.js';
import type { ChatMessageDTO } from '../domain/types.js';

export const chatRouter = Router({ mergeParams: true });

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(280, 'Message must be 280 characters or fewer.'),
});

// GET /api/matches/:id/chat — recent messages
chatRouter.get('/', async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!match) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }
    const rows = await prisma.chatMessage.findMany({
      where: { matchId },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    const messages: ChatMessageDTO[] = rows.reverse().map((m) => ({
      id: m.id,
      matchId: m.matchId,
      userId: m.userId,
      userName: m.userName,
      userRole: m.userRole,
      text: m.text,
      moderated: m.moderated,
      modSource: m.modSource,
      createdAt: m.createdAt.toISOString(),
    }));
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/chat — Sliding-window 5/10s (429) + Hybrid AI moderation (422)
chatRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const matchId = String((req.params as Record<string, string | undefined>).id ?? '');
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!match) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }

    const body = chatSchema.parse(req.body);

    // 1. Sliding-window rate limit: 5 messages per 10 seconds -> HTTP 429
    const rl = await checkChatRateLimit(req.user!.sub, matchId, 5, 10_000);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
      res.status(429).json({
        error: 'Rate limit exceeded: max 5 messages per 10 seconds.',
        retryAfterMs: rl.retryAfterMs,
      });
      return;
    }

    // 2. Hybrid AI Moderation -> HTTP 422 on abusive/spam text
    const mod = await moderateChatMessage(body.text);
    if (!mod.allowed) {
      res.status(422).json({
        error: mod.reason ?? 'Message blocked by moderation.',
        moderationSource: mod.source,
      });
      return;
    }

    const saved = await prisma.chatMessage.create({
      data: {
        matchId,
        userId: req.user!.sub,
        userName: req.user!.name,
        userRole: req.user!.role,
        text: body.text,
        moderated: true,
        modSource: mod.source,
      },
    });

    const dto: ChatMessageDTO = {
      id: saved.id,
      matchId: saved.matchId,
      userId: saved.userId,
      userName: saved.userName,
      userRole: saved.userRole,
      text: saved.text,
      moderated: saved.moderated,
      modSource: saved.modSource,
      createdAt: saved.createdAt.toISOString(),
    };

    await broadcastMatchEvent(matchId, { type: 'chat', message: dto });
    res.status(201).json({ message: dto, remainingQuota: rl.remaining });
  } catch (err) {
    next(err);
  }
});
