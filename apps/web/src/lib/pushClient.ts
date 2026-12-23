'use client';

import { api } from './api';

function base64UrlToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export async function toggleWicketPushAlerts(
  currentlyEnabled: boolean,
  matchId = 'demo'
): Promise<{ enabled: boolean; message: string }> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return {
      enabled: false,
      message: 'Web Push is not supported in this browser (on iOS Safari, Add to Home Screen first).',
    };
  }

  const reg = await navigator.serviceWorker.ready;

  if (currentlyEnabled) {
    const existing = await reg.pushManager.getSubscription();
    if (existing) {
      await api.unsubscribePush(existing.endpoint).catch(() => {});
      await existing.unsubscribe().catch(() => {});
    }
    return { enabled: false, message: 'Wicket push alerts turned off.' };
  }

  const keyInfo = await api.getVapidKey();
  if (!keyInfo.enabled || !keyInfo.publicKey) {
    return {
      enabled: false,
      message: 'Push API ready! Set VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY on the server to enable live wicket alerts.',
    };
  }

  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    return { enabled: false, message: 'Notification permission denied by browser.' };
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const keyBytes = base64UrlToUint8Array(keyInfo.publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes.buffer as ArrayBuffer,
    });
  }

  await api.subscribePush(matchId, sub.toJSON());
  return { enabled: true, message: 'Wicket push alerts ON — you’ll get background alerts when wickets fall!' };
}
