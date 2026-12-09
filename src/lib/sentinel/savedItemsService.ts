'use client';

import {
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import type {
  CustomRssFeed,
  FeedItem,
  FollowedCreator,
  ImplicitReadSignal,
  SpeedDialItem,
  TastePreferences,
  VaultConcreteProvider,
  VaultPreferences,
} from './types';
import { validateCustomRssUrl } from './securityCore';
import { DEFAULT_TASTE_PREFERENCES } from './recommendationEngine';
import {
  DEFAULT_VAULT_SECURITY,
  sanitizeVaultSecurityConfig,
  type VaultSecurityConfig,
} from './vaultSecurity';

export interface SentinelStorageContext {
  uid?: string | null;
  firestore?: Firestore | null;
}

export const ALL_VAULT_PROVIDERS: VaultConcreteProvider[] = [
  'xvideos',
  'xhamster',
  'redtube',
  'youjizz',
  'pornhub',
];

export const DEFAULT_VAULT_PREFERENCES: VaultPreferences = {
  provider: 'all',
  orientation: 'Todo',
  tags: [],
  defaultDuration: 'all',
  blockedTerms: [],
  enabledProviders: ALL_VAULT_PROVIDERS,
};

export const DEFAULT_SPEED_DIALS: SpeedDialItem[] = [
  { id: 'vercel', name: 'Vercel', icon: '▲', url: 'https://vercel.com/dashboard', desc: 'Deployments & Analytics', color: 'from-zinc-800 to-zinc-900 border-zinc-700/60' },
  { id: 'firebase', name: 'Firebase', icon: '🔥', url: 'https://console.firebase.google.com/', desc: 'Firestore & Auth', color: 'from-amber-950/60 to-zinc-900 border-amber-500/30' },
  { id: 'github', name: 'GitHub', icon: '🐙', url: 'https://github.com', desc: 'Repositorios & Código', color: 'from-zinc-900 to-zinc-950 border-white/10' },
  { id: 'chatgpt', name: 'ChatGPT', icon: '🤖', url: 'https://chatgpt.com', desc: 'Inteligencia Artificial', color: 'from-teal-950/50 to-zinc-900 border-teal-500/30' },
  { id: 'gdrive', name: 'Google Drive', icon: '📁', url: 'https://drive.google.com', desc: 'Documentos en la nube', color: 'from-blue-950/50 to-zinc-900 border-blue-500/30' },
  { id: 'youtube', name: 'YouTube', icon: '▶️', url: 'https://youtube.com', desc: 'Videos & Tutoriales', color: 'from-rose-950/50 to-zinc-900 border-rose-500/30' },
];

function scopedKey(base: string, uid?: string | null): string {
  return uid ? `${base}:${uid}` : base;
}

function readLocalJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('Error guardando en localStorage:', e);
  }
}

function hashUrlToDocId(url: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < url.length; i++) {
    const ch = url.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  return `item_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

export async function getSavedItems(ctx: SentinelStorageContext = {}): Promise<FeedItem[]> {
  const key = scopedKey('sentinel_saved_items', ctx.uid);
  const localScoped = readLocalJson<FeedItem[]>(key);
  const legacyItems = !ctx.uid ? null : readLocalJson<FeedItem[]>('sentinel_saved_items');
  const localItems = localScoped ?? (!ctx.uid ? readLocalJson<FeedItem[]>('sentinel_saved_items') : null) ?? [];

  if (!ctx.firestore || !ctx.uid) {
    return localItems;
  }

  try {
    const colRef = collection(ctx.firestore, 'users', ctx.uid, 'sentinel_saved');
    const q = query(colRef, orderBy('created_at', 'desc'));
    const snap = await getDocs(q);
    const cloudItems = snap.docs.map((d) => ({ ...(d.data() as FeedItem), id: d.id }));

    if (cloudItems.length > 0) {
      const localNotes = new Map(localItems.map((i) => [i.url || i.url_origen, i.notes]));
      const merged = cloudItems.map((item) => ({
        ...item,
        notes: item.notes || localNotes.get(item.url || item.url_origen || '') || '',
      }));
      writeLocalJson(key, merged);
      return merged;
    }

    // One-time migration if user already saved items locally before multi-user Firestore rollout
    const migrationFlag = `sentinel_migrated_saved:${ctx.uid}`;
    const alreadyMigrated =
      typeof window !== 'undefined' && window.localStorage.getItem(migrationFlag) === '1';
    const seedItems = localItems.length > 0 ? localItems : !alreadyMigrated && legacyItems ? legacyItems : [];

    if (seedItems.length > 0 && !alreadyMigrated) {
      await Promise.allSettled(
        seedItems.slice(0, 50).map((it) => {
          const itemUrl = it.url || it.url_origen;
          if (!itemUrl) return Promise.resolve();
          const docId = hashUrlToDocId(itemUrl);
          return setDoc(
            doc(ctx.firestore!, 'users', ctx.uid!, 'sentinel_saved', docId),
            { ...it, id: docId, url: itemUrl },
            { merge: true }
          );
        })
      );
      if (typeof window !== 'undefined') window.localStorage.setItem(migrationFlag, '1');
      writeLocalJson(key, seedItems);
      return seedItems;
    }

    return localItems;
  } catch (err) {
    console.warn('Error cargando savedItems desde Firestore, usando caché local:', err);
    return localItems;
  }
}

export async function saveItemToStorage(
  item: FeedItem,
  ctx: SentinelStorageContext = {}
): Promise<FeedItem> {
  const itemUrl = item.url || item.url_origen || '';
  const docId = itemUrl ? hashUrlToDocId(itemUrl) : crypto.randomUUID();

  const newRecord: FeedItem = {
    id: docId,
    title: item.title || 'Sin título',
    url: itemUrl,
    url_origen: itemUrl,
    image_url: item.image_url || '',
    category: item.category || 'General',
    sub_category: item.sub_category || '',
    tags: Array.isArray(item.tags) ? item.tags : [],
    content_paragraphs: Array.isArray(item.content_paragraphs)
      ? item.content_paragraphs.slice(0, 60)
      : undefined,
    notes: item.notes || '',
    folder: item.folder?.trim() || 'General',
    readStatus: item.readStatus === 'read' ? 'read' : 'unread',
    source_name: item.source_name || '',
    embed_url: item.embed_url,
    badge: item.badge ?? null,
    duration_sec: item.duration_sec,
    isSensitive: item.isSensitive,
    created_at: new Date().toISOString(),
  };

  // Remove undefined fields for Firestore compatibility
  const cleanRecord = JSON.parse(JSON.stringify(newRecord)) as FeedItem;

  const key = scopedKey('sentinel_saved_items', ctx.uid);
  const currentLocal = readLocalJson<FeedItem[]>(key) || [];
  const exists = currentLocal.some((i) => (i.url || i.url_origen) === itemUrl);
  if (!exists) {
    writeLocalJson(key, [cleanRecord, ...currentLocal]);
  }

  if (ctx.firestore && ctx.uid && itemUrl) {
    try {
      await setDoc(
        doc(ctx.firestore, 'users', ctx.uid, 'sentinel_saved', docId),
        cleanRecord,
        { merge: true }
      );
    } catch (err) {
      console.warn('Error sincronizando marcador en Firestore:', err);
    }
  }

  return cleanRecord;
}

export async function updateSavedItemMetadata(
  urlOrId: string,
  patch: {
    notes?: string;
    folder?: string;
    tags?: string[];
    readStatus?: 'unread' | 'read';
  },
  ctx: SentinelStorageContext = {}
): Promise<FeedItem[]> {
  const key = scopedKey('sentinel_saved_items', ctx.uid);
  const currentLocal = readLocalJson<FeedItem[]>(key) || [];
  let matchedUrl = urlOrId;

  const cleanPatch: {
    notes?: string;
    folder?: string;
    tags?: string[];
    readStatus?: 'unread' | 'read';
  } = {};
  if (patch.notes !== undefined) cleanPatch.notes = patch.notes;
  if (patch.folder !== undefined) cleanPatch.folder = patch.folder.trim() || 'General';
  if (Array.isArray(patch.tags)) {
    cleanPatch.tags = Array.from(
      new Set(
        patch.tags
          .map((t) => String(t).trim().replace(/^#+/, '').slice(0, 32))
          .filter(Boolean)
      )
    ).slice(0, 20);
  }
  if (patch.readStatus === 'read' || patch.readStatus === 'unread') {
    cleanPatch.readStatus = patch.readStatus;
  }

  const updated = currentLocal.map((item) => {
    if (item.id === urlOrId || item.url === urlOrId || item.url_origen === urlOrId) {
      matchedUrl = item.url || item.url_origen || urlOrId;
      return { ...item, ...cleanPatch };
    }
    return item;
  });
  writeLocalJson(key, updated);

  if (ctx.firestore && ctx.uid) {
    try {
      const targetDocId = urlOrId.startsWith('http')
        ? hashUrlToDocId(urlOrId)
        : matchedUrl.startsWith('http')
          ? hashUrlToDocId(matchedUrl)
          : urlOrId;
      await setDoc(
        doc(ctx.firestore, 'users', ctx.uid, 'sentinel_saved', targetDocId),
        { ...cleanPatch, updated_at: new Date().toISOString() },
        { merge: true }
      );
    } catch (err) {
      console.warn('Error actualizando metadatos en Firestore:', err);
    }
  }

  return updated;
}

export async function updateSavedItemNotes(
  urlOrId: string,
  newNotes: string,
  ctx: SentinelStorageContext = {}
): Promise<FeedItem[]> {
  return updateSavedItemMetadata(urlOrId, { notes: newNotes }, ctx);
}

export async function deleteSavedItemFromStorage(
  urlOrId: string,
  ctx: SentinelStorageContext = {}
): Promise<FeedItem[]> {
  const key = scopedKey('sentinel_saved_items', ctx.uid);
  const currentLocal = readLocalJson<FeedItem[]>(key) || [];
  const targetItem = currentLocal.find(
    (i) => i.id === urlOrId || i.url === urlOrId || i.url_origen === urlOrId
  );
  const filtered = currentLocal.filter(
    (i) => i.id !== urlOrId && i.url !== urlOrId && i.url_origen !== urlOrId
  );
  writeLocalJson(key, filtered);

  if (ctx.firestore && ctx.uid) {
    try {
      const idsToDelete = new Set<string>();
      if (targetItem?.id) idsToDelete.add(targetItem.id);
      if (urlOrId.startsWith('http')) idsToDelete.add(hashUrlToDocId(urlOrId));
      else idsToDelete.add(urlOrId);
      if (targetItem?.url?.startsWith('http')) {
        idsToDelete.add(hashUrlToDocId(targetItem.url));
      }
      await Promise.allSettled(
        Array.from(idsToDelete).map((id) =>
          deleteDoc(doc(ctx.firestore!, 'users', ctx.uid!, 'sentinel_saved', id))
        )
      );
    } catch (err) {
      console.warn('Error eliminando marcador de Firestore:', err);
    }
  }

  return filtered;
}

export function exportSavedItemsJson(uid?: string | null): void {
  if (typeof window === 'undefined') return;
  const items = readLocalJson<FeedItem[]>(scopedKey('sentinel_saved_items', uid)) || [];
  const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(items, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute('href', dataStr);
  downloadAnchor.setAttribute(
    'download',
    `sentinel_coleccion_${new Date().toISOString().slice(0, 10)}.json`
  );
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

export interface SentinelUserSettings {
  vaultPreferences: VaultPreferences;
  speedDials: SpeedDialItem[];
  followedCreators: FollowedCreator[];
  vaultSecurity: VaultSecurityConfig;
  tastePreferences: TastePreferences;
  customFeeds: CustomRssFeed[];
}

export function sanitizeVaultPreferences(
  prefs?: Partial<VaultPreferences> | null
): VaultPreferences {
  const rawProvider = String(prefs?.provider || 'all').toLowerCase();
  const provider: VaultPreferences['provider'] =
    rawProvider === 'eporner'
      ? 'youjizz'
      : rawProvider === 'xvideos' ||
          rawProvider === 'xhamster' ||
          rawProvider === 'redtube' ||
          rawProvider === 'youjizz' ||
          rawProvider === 'pornhub'
        ? rawProvider
        : 'all';

  const blockedTerms = Array.isArray(prefs?.blockedTerms)
    ? Array.from(
        new Set(
          prefs.blockedTerms
            .map((t) => String(t).trim().toLowerCase().slice(0, 40))
            .filter(Boolean)
        )
      ).slice(0, 40)
    : [];

  const validProvidersSet = new Set<VaultConcreteProvider>(ALL_VAULT_PROVIDERS);
  const rawEnabled = Array.isArray(prefs?.enabledProviders)
    ? prefs.enabledProviders.filter((p): p is VaultConcreteProvider => validProvidersSet.has(p))
    : [];
  const enabledProviders: VaultConcreteProvider[] =
    rawEnabled.length > 0 ? Array.from(new Set(rawEnabled)) : [...ALL_VAULT_PROVIDERS];

  return {
    provider,
    orientation: prefs?.orientation || 'Todo',
    tags: Array.isArray(prefs?.tags) ? prefs.tags : [],
    defaultDuration: prefs?.defaultDuration || 'all',
    blockedTerms,
    enabledProviders,
    updated_at: prefs?.updated_at,
  };
}

function sanitizeCustomFeeds(feeds?: unknown): CustomRssFeed[] {
  if (!Array.isArray(feeds)) return [];
  const clean: CustomRssFeed[] = [];
  const seen = new Set<string>();
  for (const raw of feeds) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<CustomRssFeed>;
    const rawUrl = typeof item.url === 'string' ? item.url.trim() : '';
    const check = validateCustomRssUrl(rawUrl);
    if (!check.ok) continue;
    const normalizedUrl = check.url.toString();
    if (seen.has(normalizedUrl)) continue;
    seen.add(normalizedUrl);
    clean.push({
      id: typeof item.id === 'string' && item.id ? item.id : hashUrlToDocId(normalizedUrl),
      name:
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim().slice(0, 60)
          : check.url.hostname,
      url: normalizedUrl,
      category:
        typeof item.category === 'string' && item.category.trim()
          ? item.category.trim().slice(0, 40)
          : 'Noticias',
      createdAt:
        typeof item.createdAt === 'string' && item.createdAt
          ? item.createdAt
          : new Date().toISOString(),
    });
    if (clean.length >= 25) break;
  }
  return clean;
}

export async function loadSentinelUserSettings(
  ctx: SentinelStorageContext = {}
): Promise<SentinelUserSettings> {
  const prefKey = scopedKey('sentinel_vault_preferences', ctx.uid);
  const dialKey = scopedKey('sentinel_speed_dials', ctx.uid);
  const followKey = scopedKey('sentinel_followed_creators', ctx.uid);
  const secKey = scopedKey('sentinel_vault_security', ctx.uid);
  const tasteKey = scopedKey('sentinel_taste_prefs', ctx.uid);
  const customFeedsKey = scopedKey('sentinel_custom_feeds', ctx.uid);

  const localPrefs = sanitizeVaultPreferences(
    readLocalJson<VaultPreferences>(prefKey) ??
      (!ctx.uid ? readLocalJson<VaultPreferences>('sentinel_vault_preferences') : null) ??
      DEFAULT_VAULT_PREFERENCES
  );
  const localDials =
    readLocalJson<SpeedDialItem[]>(dialKey) ??
    (!ctx.uid ? readLocalJson<SpeedDialItem[]>('sentinel_speed_dials') : null) ??
    DEFAULT_SPEED_DIALS;
  const localFollows =
    readLocalJson<FollowedCreator[]>(followKey) ??
    (!ctx.uid ? readLocalJson<FollowedCreator[]>('sentinel_followed_creators') : null) ??
    [];
  const localSecurity = sanitizeVaultSecurityConfig(
    readLocalJson<VaultSecurityConfig>(secKey) ??
      (!ctx.uid ? readLocalJson<VaultSecurityConfig>('sentinel_vault_security') : null) ??
      DEFAULT_VAULT_SECURITY
  );
  const localTaste: TastePreferences = {
    ...DEFAULT_TASTE_PREFERENCES,
    ...(readLocalJson<TastePreferences>(tasteKey) || {}),
  };
  const localCustomFeeds = sanitizeCustomFeeds(readLocalJson<CustomRssFeed[]>(customFeedsKey));

  if (!ctx.firestore || !ctx.uid) {
    return {
      vaultPreferences: localPrefs,
      speedDials: localDials,
      followedCreators: localFollows,
      vaultSecurity: localSecurity,
      tastePreferences: localTaste,
      customFeeds: localCustomFeeds,
    };
  }

  try {
    const prefsRef = doc(ctx.firestore, 'users', ctx.uid, 'sentinel', 'preferences');
    const settingsRef = doc(ctx.firestore, 'users', ctx.uid, 'sentinel', 'settings');
    const [prefsSnap, settingsSnap] = await Promise.all([
      getDoc(prefsRef),
      getDoc(settingsRef),
    ]);

    const prefsData = prefsSnap.exists()
      ? (prefsSnap.data() as Partial<SentinelUserSettings>)
      : {};
    const settingsData = settingsSnap.exists()
      ? (settingsSnap.data() as {
          vaultSecurity?: Partial<VaultSecurityConfig>;
          tastePreferences?: Partial<TastePreferences>;
          customFeeds?: CustomRssFeed[];
        })
      : {};

    const vaultPreferences = sanitizeVaultPreferences(prefsData.vaultPreferences || localPrefs);
    const speedDials = Array.isArray(prefsData.speedDials) ? prefsData.speedDials : localDials;
    const followedCreators = Array.isArray(prefsData.followedCreators)
      ? prefsData.followedCreators
      : localFollows;
    const vaultSecurity = sanitizeVaultSecurityConfig(settingsData.vaultSecurity || localSecurity);
    const tastePreferences: TastePreferences = {
      feedback: Array.isArray(settingsData.tastePreferences?.feedback)
        ? settingsData.tastePreferences!.feedback!
        : localTaste.feedback,
      mutedSources: Array.isArray(settingsData.tastePreferences?.mutedSources)
        ? settingsData.tastePreferences!.mutedSources!
        : localTaste.mutedSources,
      mutedTopics: Array.isArray(settingsData.tastePreferences?.mutedTopics)
        ? settingsData.tastePreferences!.mutedTopics!
        : localTaste.mutedTopics,
      updated_at: settingsData.tastePreferences?.updated_at,
    };
    const customFeeds =
      Array.isArray(settingsData.customFeeds)
        ? sanitizeCustomFeeds(settingsData.customFeeds)
        : localCustomFeeds;

    writeLocalJson(prefKey, vaultPreferences);
    writeLocalJson(dialKey, speedDials);
    writeLocalJson(followKey, followedCreators);
    writeLocalJson(secKey, vaultSecurity);
    writeLocalJson(tasteKey, tastePreferences);
    writeLocalJson(customFeedsKey, customFeeds);

    return {
      vaultPreferences,
      speedDials,
      followedCreators,
      vaultSecurity,
      tastePreferences,
      customFeeds,
    };
  } catch (err) {
    console.warn('Error leyendo preferencias de Sentinel en Firestore:', err);
  }

  return {
    vaultPreferences: localPrefs,
    speedDials: localDials,
    followedCreators: localFollows,
    vaultSecurity: localSecurity,
    tastePreferences: localTaste,
    customFeeds: localCustomFeeds,
  };
}

export async function saveCustomFeeds(
  feeds: CustomRssFeed[],
  ctx: SentinelStorageContext = {}
): Promise<CustomRssFeed[]> {
  const sanitized = sanitizeCustomFeeds(feeds);
  writeLocalJson(scopedKey('sentinel_custom_feeds', ctx.uid), sanitized);
  if (ctx.firestore && ctx.uid) {
    try {
      await setDoc(
        doc(ctx.firestore, 'users', ctx.uid, 'sentinel', 'settings'),
        {
          customFeeds: sanitized,
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Error guardando feeds RSS personalizados en Firestore:', err);
    }
  }
  return sanitized;
}

export async function saveVaultSecurityConfig(
  config: VaultSecurityConfig,
  ctx: SentinelStorageContext = {}
): Promise<VaultSecurityConfig> {
  const sanitized = sanitizeVaultSecurityConfig({
    ...config,
    updatedAt: new Date().toISOString(),
  });
  writeLocalJson(scopedKey('sentinel_vault_security', ctx.uid), sanitized);

  if (ctx.firestore && ctx.uid) {
    try {
      await setDoc(
        doc(ctx.firestore, 'users', ctx.uid, 'sentinel', 'settings'),
        {
          vaultSecurity: sanitized,
          updated_at: sanitized.updatedAt || new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Error guardando seguridad de Bóveda en Firestore:', err);
    }
  }
  return sanitized;
}

export async function saveVaultPreferences(
  prefs: VaultPreferences,
  ctx: SentinelStorageContext = {}
): Promise<void> {
  const payload: VaultPreferences = {
    ...prefs,
    updated_at: new Date().toISOString(),
  };
  writeLocalJson(scopedKey('sentinel_vault_preferences', ctx.uid), payload);

  if (ctx.firestore && ctx.uid) {
    try {
      await setDoc(
        doc(ctx.firestore, 'users', ctx.uid, 'sentinel', 'preferences'),
        { vaultPreferences: payload, updated_at: payload.updated_at },
        { merge: true }
      );
    } catch (err) {
      console.warn('Error guardando preferencias de Bóveda en Firestore:', err);
    }
  }
}

export async function saveSpeedDials(
  dials: SpeedDialItem[],
  ctx: SentinelStorageContext = {}
): Promise<void> {
  writeLocalJson(scopedKey('sentinel_speed_dials', ctx.uid), dials);
  if (ctx.firestore && ctx.uid) {
    try {
      await setDoc(
        doc(ctx.firestore, 'users', ctx.uid, 'sentinel', 'preferences'),
        { speedDials: dials, updated_at: new Date().toISOString() },
        { merge: true }
      );
    } catch (err) {
      console.warn('Error guardando Speed Dials en Firestore:', err);
    }
  }
}

export async function saveFollowedCreators(
  creators: FollowedCreator[],
  ctx: SentinelStorageContext = {}
): Promise<void> {
  const cleanCreators = JSON.parse(JSON.stringify(creators)) as FollowedCreator[];
  writeLocalJson(scopedKey('sentinel_followed_creators', ctx.uid), cleanCreators);
  if (ctx.firestore && ctx.uid) {
    try {
      await setDoc(
        doc(ctx.firestore, 'users', ctx.uid, 'sentinel', 'preferences'),
        { followedCreators: cleanCreators, updated_at: new Date().toISOString() },
        { merge: true }
      );
    } catch (err) {
      console.warn('Error guardando canales seguidos en Firestore:', err);
    }
  }
}

export async function saveTastePreferences(
  prefs: TastePreferences,
  ctx: SentinelStorageContext = {}
): Promise<TastePreferences> {
  const sanitized: TastePreferences = {
    feedback: (prefs.feedback || []).slice(0, 80),
    mutedSources: Array.from(new Set((prefs.mutedSources || []).map((s) => s.trim()).filter(Boolean))).slice(0, 60),
    mutedTopics: Array.from(new Set((prefs.mutedTopics || []).map((t) => t.trim()).filter(Boolean))).slice(0, 60),
    updated_at: new Date().toISOString(),
  };
  writeLocalJson(scopedKey('sentinel_taste_prefs', ctx.uid), sanitized);
  if (ctx.firestore && ctx.uid) {
    try {
      await setDoc(
        doc(ctx.firestore, 'users', ctx.uid, 'sentinel', 'settings'),
        {
          tastePreferences: sanitized,
          updated_at: sanitized.updated_at,
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Error guardando gustos Para Ti en Firestore:', err);
    }
  }
  return sanitized;
}

export function loadImplicitReadSignals(uid?: string | null): ImplicitReadSignal[] {
  return readLocalJson<ImplicitReadSignal[]>(scopedKey('sentinel_implicit_reads', uid)) || [];
}

export function recordImplicitReadSignal(
  signal: ImplicitReadSignal,
  uid?: string | null
): ImplicitReadSignal[] {
  if (!signal || (signal.dwellMs || 0) < 8000) {
    return loadImplicitReadSignals(uid);
  }
  const current = loadImplicitReadSignals(uid);
  const next = [signal, ...current].slice(0, 80);
  writeLocalJson(scopedKey('sentinel_implicit_reads', uid), next);
  return next;
}
