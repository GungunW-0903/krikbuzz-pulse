import webpush from 'web-push';
import { env } from '../config/env.js';
import { prisma } from './prisma.js';
import { logInfo, logWarn } from './logger.js';

let configured = false;

export function initWebPush(): void {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    try {
      webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
      configured = true;
      logInfo('push', 'Web Push VAPID configured for wicket alerts.');
    } catch (err) {
      logWarn('push', 'Failed to configure VAPID keys — push alerts disabled.', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  } else {
    logInfo('push', 'VAPID keys not set — Web Push endpoint reports enabled: false.');
  }
}

export function isWebPushEnabled(): boolean {
  return configured;
}

export async function sendWicketPushAlerts(params: {
  matchId: string;
  title: string;
  body: string;
  url?: string;
}): Promise<void> {
  if (!configured) return;

  try {
    const subs = await prisma.pushSubscription.findMany({
      where: { matchId: params.matchId },
    });
    if (subs.length === 0) return;

    const payload = JSON.stringify({
      title: params.title,
      body: params.body,
      url: params.url ?? '/',
      tag: `wicket-${params.matchId}-${Date.now()}`,
    });

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload
          );
        } catch (err) {
          const status = (err as { statusCode?: number })?.statusCode;
          // Prune expired / unsubscribed browser endpoints automatically
          if (status === 404 || status === 410) {
            await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
          }
        }
      })
    );
  } catch (err) {
    logWarn('push', 'Wicket push broadcast failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
