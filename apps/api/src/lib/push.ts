import webpush from 'web-push';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';

let enabled = false;

export function initWebPush(): void {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    try {
      webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
      enabled = true;
      console.log('[push] Web Push VAPID initialized for wicket alerts.');
    } catch (err) {
      enabled = false;
      console.warn('[push] Invalid VAPID keys — push disabled:', (err as Error).message);
    }
  } else {
    console.log('[push] VAPID keys not set — /api/push reports enabled: false.');
  }
}

export function isPushEnabled(): boolean {
  return enabled;
}

/**
 * Broadcasts background Web Push notifications asynchronously on wickets (`isWicket === true`).
 * Automatically deletes expired / unsubscribed browser endpoints (`HTTP 404 / 410`).
 */
export async function sendWicketPush(params: {
  matchId: string;
  title: string;
  body: string;
  url?: string;
}): Promise<{ sent: number; pruned: number }> {
  if (!enabled) return { sent: 0, pruned: 0 };

  let sent = 0;
  let pruned = 0;

  try {
    const res = await pool.query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
      'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE match_id = $1',
      [params.matchId]
    );
    if (res.rowCount === 0) return { sent: 0, pruned: 0 };

    const payload = JSON.stringify({
      title: params.title,
      body: params.body,
      url: params.url ?? '/',
      tag: `wicket-${params.matchId}-${Date.now()}`,
    });

    await Promise.allSettled(
      res.rows.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload
          );
          sent += 1;
        } catch (err) {
          const status = (err as { statusCode?: number })?.statusCode;
          // Automatic 404/410 cleanup so dead endpoints never pile up
          if (status === 404 || status === 410) {
            await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]).catch(() => {});
            pruned += 1;
          }
        }
      })
    );
  } catch (err) {
    console.warn('[push] Wicket push failed:', (err as Error).message);
  }

  return { sent, pruned };
}
