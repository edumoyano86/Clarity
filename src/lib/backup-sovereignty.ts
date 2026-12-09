import type { FeedItem, FollowedCreator, TastePreferences } from '@/lib/sentinel/types';

export const CLARITY_BACKUP_COLLECTIONS = [
  'transactions',
  'expenseCategories',
  'accounts',
  'investments',
  'wishlist',
  'savingsGoals',
  'recurringTransactions',
  'notes',
  'appointments',
  'wallets',
  'creditCards',
  'installmentPlans',
] as const;

export type ClarityBackupCollection = (typeof CLARITY_BACKUP_COLLECTIONS)[number];

export interface UnifiedBackupUserMeta {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
}

export interface UnifiedBackupPayload {
  app: 'Clarity+Sentinel';
  version: '2.1';
  exportDate: string;
  excludedVault: boolean;
  user?: UnifiedBackupUserMeta;
  clarity: Record<string, Array<Record<string, unknown>>>;
  sentinel: {
    savedItems: FeedItem[];
    preferences: Record<string, unknown> | null;
    settings: Record<string, unknown> | null;
  };
}

export interface BuildUnifiedBackupInput {
  user?: UnifiedBackupUserMeta;
  clarityData: Record<string, Array<Record<string, unknown>>>;
  sentinelSaved?: FeedItem[];
  sentinelPreferences?: Record<string, unknown> | null;
  sentinelSettings?: Record<string, unknown> | null;
  excludeVault?: boolean;
  exportDate?: string;
}

function isVaultItem(item: Partial<FeedItem>): boolean {
  return item.category === 'Bóveda Oscura' || item.isSensitive === true;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Builds a unified Clarity + Sentinel JSON backup payload, stripping Dark Vault items,
 * Vault preferences, Vault security PIN/biometrics, and Vault creators when `excludeVault` is true.
 */
export function buildUnifiedBackupPayload({
  user,
  clarityData,
  sentinelSaved = [],
  sentinelPreferences = null,
  sentinelSettings = null,
  excludeVault = true,
  exportDate = new Date().toISOString(),
}: BuildUnifiedBackupInput): UnifiedBackupPayload {
  const cleanClarity: Record<string, Array<Record<string, unknown>>> = {};
  for (const colName of CLARITY_BACKUP_COLLECTIONS) {
    const docs = clarityData[colName];
    cleanClarity[colName] = Array.isArray(docs) ? cloneJson(docs) : [];
  }

  let savedItems = cloneJson(sentinelSaved);
  let preferences = sentinelPreferences ? cloneJson(sentinelPreferences) : null;
  let settings = sentinelSettings ? cloneJson(sentinelSettings) : null;

  if (excludeVault) {
    savedItems = savedItems.filter((item) => !isVaultItem(item));

    if (preferences) {
      delete preferences.vaultPreferences;
      if (Array.isArray(preferences.followedCreators)) {
        preferences.followedCreators = (preferences.followedCreators as FollowedCreator[]).filter(
          (c) => c?.category !== 'Bóveda Oscura'
        );
      }
    }

    if (settings) {
      delete settings.vaultSecurity;
      const rawTaste = settings.tastePreferences as Partial<TastePreferences> | undefined;
      if (rawTaste && Array.isArray(rawTaste.feedback)) {
        rawTaste.feedback = rawTaste.feedback.filter((fb) => fb?.category !== 'Bóveda Oscura');
      }
    }
  }

  return {
    app: 'Clarity+Sentinel',
    version: '2.1',
    exportDate,
    excludedVault: excludeVault,
    user,
    clarity: cleanClarity,
    sentinel: {
      savedItems,
      preferences,
      settings,
    },
  };
}

const ALLOWED_TRANSACTION_FIELDS = new Set([
  'id',
  'type',
  'amount',
  'description',
  'date',
  'categoryId',
  'accountId',
  'walletId',
  'userId',
  'createdAt',
  'source',
  'externalId',
  'institutionId',
  'currency',
  'updatedAt',
  'notes',
]);

const ALLOWED_ACCOUNT_FIELDS = new Set([
  'id',
  'name',
  'amount',
  'dueDate',
  'status',
  'paidAmount',
  'userId',
  'categoryId',
  'createdAt',
  'updatedAt',
  'notes',
]);

function pickAllowedFields(
  doc: Record<string, unknown>,
  allowed: Set<string>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (allowed.has(k) && v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function sanitizeImportedClarityDoc(
  colName: string,
  rawDoc: Record<string, unknown>,
  uid?: string
): Record<string, unknown> | null {
  if (!rawDoc || typeof rawDoc !== 'object') return null;

  if (colName === 'transactions') {
    const picked = pickAllowedFields(rawDoc, ALLOWED_TRANSACTION_FIELDS);
    if (
      (picked.type !== 'ingreso' && picked.type !== 'gasto' && picked.type !== 'pago') ||
      typeof picked.amount !== 'number' ||
      !Number.isFinite(picked.amount) ||
      picked.amount < 0 ||
      typeof picked.description !== 'string' ||
      !picked.description.trim() ||
      typeof picked.date !== 'number'
    ) {
      return null;
    }
    picked.description = picked.description.trim().slice(0, 500);
    if (uid && 'userId' in picked) {
      picked.userId = uid;
    }
    return picked;
  }

  if (colName === 'accounts') {
    const picked = pickAllowedFields(rawDoc, ALLOWED_ACCOUNT_FIELDS);
    if (
      typeof picked.name !== 'string' ||
      !picked.name.trim() ||
      typeof picked.amount !== 'number' ||
      !Number.isFinite(picked.amount) ||
      picked.amount < 0 ||
      (picked.status !== 'pendiente' && picked.status !== 'pagada')
    ) {
      return null;
    }
    picked.name = picked.name.trim().slice(0, 200);
    if (uid && 'userId' in picked) {
      picked.userId = uid;
    }
    return picked;
  }

  return cloneJson(rawDoc);
}

export interface ParsedBackupPreview {
  version: string;
  exportDate: string;
  excludedVault: boolean;
  clarityCounts: Record<string, number>;
  totalClarityDocs: number;
  sentinelSavedCount: number;
  hasSentinelPreferences: boolean;
  hasSentinelSettings: boolean;
  clarity: Record<string, Array<Record<string, unknown>>>;
  sentinel: {
    savedItems: FeedItem[];
    preferences: Record<string, unknown> | null;
    settings: Record<string, unknown> | null;
  };
}

/**
 * Parses and sanitizes an imported Clarity/Sentinel backup JSON (supports both v2.1 unified
 * backups and legacy v2.0 `data` backups), enforcing `excludeVault` if enabled.
 */
export function parseAndSanitizeBackupImport(
  rawJson: string,
  options: { excludeVault?: boolean; uid?: string } = {}
): ParsedBackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('El archivo no contiene JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Estructura de backup inválida.');
  }

  const obj = parsed as Record<string, unknown>;
  const excludeVault = options.excludeVault ?? true;

  const rawClaritySource =
    (obj.clarity && typeof obj.clarity === 'object'
      ? (obj.clarity as Record<string, unknown>)
      : obj.data && typeof obj.data === 'object'
        ? (obj.data as Record<string, unknown>)
        : null);

  if (!rawClaritySource && !obj.sentinel) {
    throw new Error('El JSON no corresponde a un backup de Clarity o Sentinel.');
  }

  const clarity: Record<string, Array<Record<string, unknown>>> = {};
  const clarityCounts: Record<string, number> = {};
  let totalClarityDocs = 0;

  for (const colName of CLARITY_BACKUP_COLLECTIONS) {
    const rawList = rawClaritySource?.[colName];
    if (!Array.isArray(rawList)) {
      clarity[colName] = [];
      clarityCounts[colName] = 0;
      continue;
    }
    const sanitizedList = rawList
      .map((docItem) =>
        docItem && typeof docItem === 'object'
          ? sanitizeImportedClarityDoc(colName, docItem as Record<string, unknown>, options.uid)
          : null
      )
      .filter((d): d is Record<string, unknown> => d !== null);
    clarity[colName] = sanitizedList;
    clarityCounts[colName] = sanitizedList.length;
    totalClarityDocs += sanitizedList.length;
  }

  const rawSentinel =
    obj.sentinel && typeof obj.sentinel === 'object'
      ? (obj.sentinel as Record<string, unknown>)
      : {};

  let savedItems: FeedItem[] = Array.isArray(rawSentinel.savedItems)
    ? cloneJson(
        rawSentinel.savedItems.filter(
          (it): it is FeedItem => Boolean(it && typeof it === 'object' && (it as FeedItem).url)
        )
      )
    : [];

  let preferences =
    rawSentinel.preferences && typeof rawSentinel.preferences === 'object'
      ? cloneJson(rawSentinel.preferences as Record<string, unknown>)
      : null;

  let settings =
    rawSentinel.settings && typeof rawSentinel.settings === 'object'
      ? cloneJson(rawSentinel.settings as Record<string, unknown>)
      : null;

  if (excludeVault) {
    savedItems = savedItems.filter((it) => !isVaultItem(it));
    if (preferences) {
      delete preferences.vaultPreferences;
      if (Array.isArray(preferences.followedCreators)) {
        preferences.followedCreators = (preferences.followedCreators as FollowedCreator[]).filter(
          (c) => c?.category !== 'Bóveda Oscura'
        );
      }
    }
    if (settings) {
      delete settings.vaultSecurity;
    }
  }

  return {
    version: typeof obj.version === 'string' ? obj.version : 'legacy',
    exportDate: typeof obj.exportDate === 'string' ? obj.exportDate : new Date().toISOString(),
    excludedVault: excludeVault || Boolean(obj.excludedVault),
    clarityCounts,
    totalClarityDocs,
    sentinelSavedCount: savedItems.length,
    hasSentinelPreferences: Boolean(preferences && Object.keys(preferences).length > 0),
    hasSentinelSettings: Boolean(settings && Object.keys(settings).length > 0),
    clarity,
    sentinel: {
      savedItems,
      preferences,
      settings,
    },
  };
}
