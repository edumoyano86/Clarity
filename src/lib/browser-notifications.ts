'use client';

const PUSH_ENABLED_KEY = 'clarity_push_alerts_enabled';
const PUSH_SENT_PREFIX = 'clarity_push_sent_';

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function isPushAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(PUSH_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPushAlertsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PUSH_ENABLED_KEY, String(enabled));
  } catch {}
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Dispatches a browser/OS notification once per day per notification ID,
 * preferring the active PWA Service Worker registration when available.
 */
export async function sendClarityBrowserNotification({
  id,
  title,
  body,
  url = '/',
}: {
  id: string;
  title: string;
  body: string;
  url?: string;
}): Promise<boolean> {
  if (!isBrowserNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const dayKey = new Date().toISOString().split('T')[0];
  const dedupeKey = `${PUSH_SENT_PREFIX}${id}_${dayKey}`;

  try {
    if (localStorage.getItem(dedupeKey) === '1') {
      return false;
    }
    localStorage.setItem(dedupeKey, '1');
  } catch {}

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1000)),
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, {
          body,
          icon: '/icon.png',
          badge: '/icon.png',
          tag: `clarity-${id}`,
          data: { url },
        });
        return true;
      }
    }

    new Notification(title, {
      body,
      icon: '/icon.png',
      tag: `clarity-${id}`,
    });
    return true;
  } catch {
    return false;
  }
}
