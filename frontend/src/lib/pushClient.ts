import { api } from './api';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function isPushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
}

export async function hasWicketPushSubscription(): Promise<boolean> {
  if (!isPushSupported()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return Boolean(await reg?.pushManager.getSubscription());
}

export async function enableWicketPushAlerts(matchId = 'demo'): Promise<{ ok: boolean; message: string }> {
  if (!isPushSupported()) {
    return { ok: false, message: 'Push notifications are not supported in this browser.' };
  }

  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return { ok: false, message: 'Open the installed match centre or the production site to enable alerts.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    return { ok: false, message: 'Allow notifications in your browser to receive wicket alerts.' };
  }
  const keyInfo = await api.getVapidKey();
  if (!keyInfo.enabled || !keyInfo.publicKey) {
    return {
      ok: false,
      message: 'Web Push VAPID keys are not configured on the backend yet. Set VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY to enable live background alerts.',
    };
  }

  const reg = registration.active ? registration : await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const appServerKey = urlBase64ToUint8Array(keyInfo.publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  await api.subscribePush(matchId, sub.toJSON());
  return { ok: true, message: 'Wicket push alerts enabled! You will get background alerts on every wicket.' };
}

export async function disableWicketPushAlerts(): Promise<boolean> {
  if (!isPushSupported()) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return true;
  const reg = registration.active ? registration : await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return true;
  const removed = await sub.unsubscribe();
  if (removed) await api.unsubscribePush(sub.endpoint).catch(() => {});
  return removed;
}
