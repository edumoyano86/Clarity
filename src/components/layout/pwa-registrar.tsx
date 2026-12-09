'use client';

import { useEffect } from 'react';

/**
 * Registers the Clarity offline-first Service Worker when supported in production.
 */
export function PwaRegistrar() {
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      process.env.NODE_ENV !== 'production'
    ) {
      return;
    }

    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service Worker registration skipped:', err);
    });
  }, []);

  return null;
}
