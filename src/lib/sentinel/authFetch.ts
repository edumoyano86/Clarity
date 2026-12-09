'use client';

import { getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';

/**
 * Resolves the active Firebase ID Token cleanly on the client, waiting briefly
 * for Auth initialization on first page load before giving up.
 */
export async function getClientIdToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  try {
    const apps = getApps();
    if (apps.length === 0) return null;
    const auth = getAuth(apps[0]);
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    const currentUser = auth.currentUser;
    if (!currentUser) return null;
    return await currentUser.getIdToken();
  } catch {
    return null;
  }
}

/**
 * Wrapper around `fetch` that automatically attaches the authenticated user's
 * Firebase Bearer ID token when calling protected Clarity API endpoints.
 */
export async function fetchWithFirebaseAuth(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const token = await getClientIdToken();
  const headers = new Headers(init.headers);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return await fetch(input, { ...init, headers });
}
