export type SentinelCategory =
  | 'all'
  | 'Todo'
  | 'Colección (Guardados)'
  | 'Noticias'
  | 'Tecnología'
  | 'Finanzas'
  | 'Economía'
  | 'Deportes'
  | 'Ciclismo MTB'
  | 'Laboratorio (Pastelería)'
  | 'Laboratorio'
  | 'Cazador de Precios'
  | 'Cazador de Ofertas'
  | 'Ofertas'
  | 'Shopper'
  | 'Bóveda Oscura'
  | 'Bóveda';

export type VaultProviderId =
  | 'all'
  | 'xvideos'
  | 'xhamster'
  | 'redtube'
  | 'youjizz'
  | 'pornhub';

export type VaultOrientation = 'Todo' | 'Hetero' | 'Gay' | 'Bi' | 'Trans';

export type VaultDurationFilter = 'all' | 'short' | 'medium' | 'long';

export interface FeedItem {
  id: string;
  title: string;
  description?: string;
  content_paragraphs?: string[];
  url: string;
  url_origen?: string;
  embed_url?: string;
  image_url: string;
  category: string;
  sub_category?: string;
  source_name: string;
  tags: string[];
  badge?: string | null;
  duration_sec?: number;
  comments_count?: number;
  score?: number;
  _score?: number;
  rating?: string;
  price?: string;
  merchant?: string;
  isDeal?: boolean;
  isSensitive?: boolean;
  aspect?: 'video' | 'square' | 'tall';
  created_at: string;
  notes?: string;
  folder?: string;
  readStatus?: 'unread' | 'read';
  _affinityScore?: number;
  _affinityReasons?: string[];
}

export type ProviderHealthStatus = 'ok' | 'empty' | 'error' | 'timeout' | 'skipped';

export interface ProviderHealth {
  provider: string;
  status: ProviderHealthStatus;
  count: number;
  latencyMs: number;
  error?: string;
}

export interface VaultApiMeta {
  page: number;
  hasMore: boolean;
  cached: boolean;
  cacheAgeMs: number;
  durationMs: number;
  totalProvidersOk: number;
  health: ProviderHealth[];
}

export interface VaultApiResponse {
  items: FeedItem[];
  meta: VaultApiMeta;
}

export interface FeedApiMeta {
  category: string;
  cached: boolean;
  cacheAgeMs: number;
  durationMs: number;
  sourcesOk: number;
  totalSources: number;
  health: ProviderHealth[];
}

export interface FeedApiResponse {
  items: FeedItem[];
  meta: FeedApiMeta;
}

export type VaultConcreteProvider = Exclude<VaultProviderId, 'all'>;

export interface VaultPreferences {
  provider: VaultProviderId;
  orientation: VaultOrientation;
  tags: string[];
  defaultDuration?: VaultDurationFilter;
  blockedTerms?: string[];
  enabledProviders?: VaultConcreteProvider[];
  updated_at?: string;
}

export interface CustomRssFeed {
  id: string;
  name: string;
  url: string;
  category: string;
  createdAt: string;
}

export interface SpeedDialItem {
  id: string;
  name: string;
  icon: string;
  url: string;
  desc?: string;
  color?: string;
}

export interface FollowedCreator {
  id: string;
  name: string;
  category: string;
  provider?: string;
  queryTerm: string;
  url?: string;
  created_at: string;
}

export interface SentinelCategoryDef {
  id: string;
  label: string;
  color: string;
  isSensitive?: boolean;
  count: number;
}

export type TasteFeedbackAction = 'more' | 'less';

export interface TasteFeedbackEntry {
  id: string;
  action: TasteFeedbackAction;
  category: string;
  sourceName?: string;
  keywords: string[];
  createdAt: number;
}

export interface ImplicitReadSignal {
  category: string;
  sourceName?: string;
  keywords: string[];
  dwellMs: number;
  createdAt: number;
}

export interface TastePreferences {
  feedback: TasteFeedbackEntry[];
  mutedSources: string[];
  mutedTopics: string[];
  updated_at?: string;
}
