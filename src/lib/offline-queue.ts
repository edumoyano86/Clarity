export interface OfflineQueueItem {
  id: string;
  kind: 'transaction';
  payload: {
    type: 'ingreso' | 'gasto';
    amount: number;
    description: string;
    date: number;
    currency: 'ARS' | 'USD' | 'EUR' | 'USDT';
    categoryId?: string;
    walletId?: string;
  };
  createdAt: number;
}

const OFFLINE_QUEUE_KEY = 'clarity_offline_sync_queue_v1';

export function getOfflineQueue(): OfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineItem(
  item: Omit<OfflineQueueItem, 'id' | 'createdAt'>
): OfflineQueueItem[] {
  const entry: OfflineQueueItem = {
    ...item,
    id: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  const next = [entry, ...getOfflineQueue()].slice(0, 50);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('clarity-offline-queue-change'));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function removeOfflineQueueItem(id: string): OfflineQueueItem[] {
  const next = getOfflineQueue().filter((x) => x.id !== id);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('clarity-offline-queue-change'));
    } catch {
      // ignore
    }
  }
  return next;
}

export function clearOfflineQueue(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
    window.dispatchEvent(new Event('clarity-offline-queue-change'));
  } catch {
    // ignore
  }
}
