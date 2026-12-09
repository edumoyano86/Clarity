'use client';

import { useCallback, useEffect, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';
import { CheckCircle2, CloudOff, RefreshCw } from 'lucide-react';
import { useFirestore, useUser } from '@/firebase';
import { getOfflineQueue, removeOfflineQueueItem } from '@/lib/offline-queue';

export function OfflineStatusBanner() {
  const { user } = useUser();
  const firestore = useFirestore();
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [justSyncedCount, setJustSyncedCount] = useState(0);

  const flushQueue = useCallback(async () => {
    if (!firestore || !user?.uid || typeof navigator === 'undefined' || !navigator.onLine) return;
    const queue = getOfflineQueue();
    setPendingCount(queue.length);
    if (queue.length === 0) return;

    setIsSyncing(true);
    let synced = 0;
    try {
      const txCol = collection(firestore, 'users', user.uid, 'transactions');
      for (const item of queue) {
        if (item.kind === 'transaction') {
          const docPayload: Record<string, unknown> = {
            type: item.payload.type,
            amount: item.payload.amount,
            description: item.payload.description,
            date: item.payload.date,
            currency: item.payload.currency || 'ARS',
            source: 'offline_sync',
            createdAt: item.createdAt,
          };
          if (item.payload.categoryId) docPayload.categoryId = item.payload.categoryId;
          if (item.payload.walletId) docPayload.walletId = item.payload.walletId;
          await addDoc(txCol, docPayload);
          removeOfflineQueueItem(item.id);
          synced += 1;
        }
      }
      if (synced > 0) {
        setJustSyncedCount(synced);
        setTimeout(() => setJustSyncedCount(0), 4000);
      }
    } catch (err) {
      console.warn('Error sincronizando cola offline:', err);
    } finally {
      setPendingCount(getOfflineQueue().length);
      setIsSyncing(false);
    }
  }, [firestore, user?.uid]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    setPendingCount(getOfflineQueue().length);

    const handleOnline = () => {
      setIsOnline(true);
      void flushQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setPendingCount(getOfflineQueue().length);
    };
    const handleQueueChange = () => {
      setPendingCount(getOfflineQueue().length);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('clarity-offline-queue-change', handleQueueChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('clarity-offline-queue-change', handleQueueChange);
    };
  }, [flushQueue]);

  useEffect(() => {
    if (isOnline && pendingCount > 0) {
      void flushQueue();
    }
  }, [isOnline, pendingCount, flushQueue]);

  if (isOnline && pendingCount === 0 && !isSyncing && justSyncedCount === 0) {
    return null;
  }

  if (!isOnline) {
    return (
      <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
        <div className="flex items-center gap-2">
          <CloudOff className="h-4 w-4 shrink-0" />
          <span>
            <strong>Modo sin conexión:</strong> estás viendo la caché local.
            {pendingCount > 0
              ? ` Hay ${pendingCount} movimiento(s) pendientes de sincronizar.`
              : ''}
          </span>
        </div>
      </div>
    );
  }

  if (isSyncing) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs text-primary">
        <RefreshCw className="h-4 w-4 animate-spin shrink-0" />
        <span>Sincronizando {pendingCount} cambio(s) pendiente(s) con Clarity...</span>
      </div>
    );
  }

  if (justSyncedCount > 0) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>Conexión restablecida: {justSyncedCount} registro(s) sincronizado(s).</span>
      </div>
    );
  }

  return null;
}
