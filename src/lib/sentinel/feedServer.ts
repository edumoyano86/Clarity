import { extractParagraphsFromHtmlFragment } from './articleParsers';
import {
  buildPastrySearchQueryString,
  rankAndFilterPastryRecipes,
  tokenizeRecipeTerms,
  type PastrySearchMode,
} from './pastryMatcher';
import { type ParsedRssEntry, parseRssOrAtomXml } from './rssParsers';
import { safeExternalFetch } from './security';
import { FALLBACK_IMAGES, toSlug } from './textUtils';
import type { FeedItem, ProviderHealth } from './types';

function extractRssSummaryAndParagraphs(entry: ParsedRssEntry): {
  description?: string;
  content_paragraphs?: string[];
} {
  const encodedParagraphs = entry.contentEncoded
    ? extractParagraphsFromHtmlFragment(entry.contentEncoded, 15, 20)
    : [];
  const descParagraphs = entry.description
    ? extractParagraphsFromHtmlFragment(entry.description, 15, 20)
    : [];
  const paragraphs =
    encodedParagraphs.length >= descParagraphs.length && encodedParagraphs.length > 0
      ? encodedParagraphs
      : descParagraphs.length > 0
        ? descParagraphs
        : encodedParagraphs;
  const fallbackDesc = descParagraphs[0] || encodedParagraphs[0] || entry.description?.trim() || '';
  const description = fallbackDesc ? fallbackDesc.slice(0, 280) : undefined;
  return {
    description,
    content_paragraphs: paragraphs.length > 0 ? paragraphs : undefined,
  };
}

async function fetchSourcesParallel<T>(
  sources: Array<{ name: string; url: string; meta?: string }>,
  mapper: (
    entry: ParsedRssEntry,
    index: number,
    src: { name: string; url: string; meta?: string }
  ) => T | null,
  maxPerSource = 15,
  signal?: AbortSignal
): Promise<{ items: T[]; health: ProviderHealth[] }> {
  const settled = await Promise.all(
    sources.map(async (src) => {
      const started = Date.now();
      try {
        const res = await safeExternalFetch(src.url, {
          timeoutMs: 10000,
          signal,
          maxBytes: 8 * 1024 * 1024,
        });
        const entries = parseRssOrAtomXml(res.body, maxPerSource);
        const mapped = entries
          .map((entry, idx) => mapper(entry, idx, src))
          .filter((v): v is T => v !== null);
        return {
          items: mapped,
          health: {
            provider: src.name,
            status: mapped.length > 0 ? ('ok' as const) : ('empty' as const),
            count: mapped.length,
            latencyMs: Math.max(1, Date.now() - started),
          } satisfies ProviderHealth,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          items: [] as T[],
          health: {
            provider: src.name,
            status: /timeout|abort/i.test(msg) ? ('timeout' as const) : ('error' as const),
            count: 0,
            latencyMs: Math.max(1, Date.now() - started),
            error: 'Error al consultar fuente',
          } satisfies ProviderHealth,
        };
      }
    })
  );

  return {
    items: settled.flatMap((s) => s.items),
    health: settled.map((s) => s.health),
  };
}

export async function fetchSportsFeedServer(
  { discipline = 'mtb', language = 'es' }: { discipline?: string; language?: string } = {},
  signal?: AbortSignal
): Promise<{ items: FeedItem[]; health: ProviderHealth[] }> {
  const cleanDiscipline = (discipline || 'mtb').toLowerCase();
  let sources: Array<{ name: string; url: string; meta: string }> = [];

  if (cleanDiscipline === 'futbol') {
    sources = [
      { name: 'Marca Fútbol', url: 'https://e00-marca.uecdn.es/rss/futbol.xml', meta: 'Fútbol' },
      { name: 'Diario AS', url: 'https://as.com/rss/futbol/portada.xml', meta: 'Fútbol' },
      { name: 'Olé', url: 'https://www.ole.com.ar/rss/ultimas-noticias/', meta: 'Fútbol' },
    ];
  } else if (cleanDiscipline === 'motor' || cleanDiscipline === 'f1') {
    sources = [
      { name: 'Motorsport F1', url: 'https://es.motorsport.com/rss/f1/news/', meta: 'Fórmula 1 & Motor' },
      { name: 'Car and Driver', url: 'https://www.caranddriver.com/es/rss/all.xml/', meta: 'Motor' },
    ];
  } else if (cleanDiscipline === 'basket') {
    sources = [
      { name: 'Gigantes del Basket', url: 'https://www.gigantes.com/feed/', meta: 'Baloncesto / NBA' },
      { name: 'Marca Baloncesto', url: 'https://e00-marca.uecdn.es/rss/baloncesto.xml', meta: 'Baloncesto' },
    ];
  } else if (cleanDiscipline === 'fitness' || cleanDiscipline === 'running') {
    sources = [
      { name: 'Soy Corredor', url: 'https://www.soycorredor.es/feed', meta: 'Running & Trail' },
    ];
  } else if (language === 'es') {
    sources = [
      { name: 'Brujula Bike', url: 'https://brujulabike.com/feed/', meta: 'Ciclismo MTB' },
      { name: 'ESMTB', url: 'https://esmtb.com/feed/', meta: 'Ciclismo MTB' },
    ];
  } else {
    sources = [
      { name: 'Pinkbike', url: 'https://www.pinkbike.com/pinkbike_xml_feed.php', meta: 'Ciclismo MTB Global' },
    ];
  }

  const { items, health } = await fetchSourcesParallel<FeedItem>(
    sources,
    (entry, index, src) => {
      const sub = src.meta || 'Deportes';
      const isTop = index < 2;
      const { description, content_paragraphs } = extractRssSummaryAndParagraphs(entry);
      return {
        id: entry.guid || `sport-${src.name}-${index}-${entry.link}`,
        title: entry.title || 'Noticia Deportiva',
        description,
        content_paragraphs,
        url: entry.link || '#',
        image_url: entry.imageUrl || FALLBACK_IMAGES['Deportes'],
        category: 'Deportes',
        sub_category: sub,
        tags: [isTop ? '🔥 Destacado' : sub, src.name],
        source_name: src.name,
        created_at: entry.pubDate,
        badge: isTop ? '⭐ Enfoque Deportivo' : null,
      };
    },
    15,
    signal
  );

  items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return { items, health };
}

export async function fetchNewsFeedServer(
  {
    country = 'mundial',
    topic = 'general',
    sort = 'interesting',
  }: { country?: string; topic?: string; sort?: string; language?: string } = {},
  signal?: AbortSignal
): Promise<{ items: FeedItem[]; health: ProviderHealth[] }> {
  const cleanCountry = (country || 'mundial').toLowerCase();
  const cleanTopic = (topic || 'general').toLowerCase();
  let sources: Array<{ name: string; url: string; meta: string }> = [];

  if (cleanTopic === 'tecnologia') {
    sources = [
      { name: 'Xataka', url: 'https://www.xataka.com/feedburner.xml', meta: 'Tecnología' },
      { name: 'Genbeta', url: 'https://www.genbeta.com/feedburner.xml', meta: 'Tecnología' },
    ];
  } else if (cleanTopic === 'economia' || cleanTopic === 'finanzas') {
    sources = [
      { name: 'El Economista', url: 'https://www.eleconomista.es/rss/rss-portada.php', meta: 'Economía' },
      { name: 'Forbes España', url: 'https://forbes.es/feed/', meta: 'Finanzas' },
      { name: 'Cinco Días', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/cincodias.com/portada', meta: 'Economía' },
    ];
  } else if (cleanTopic === 'ciencia') {
    sources = [
      { name: 'Materia (El País)', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/ciencia/portada', meta: 'Ciencia' },
      { name: 'Agencia SINC', url: 'https://www.agenciasinc.es/rss/feed/noticias', meta: 'Ciencia' },
    ];
  } else if (cleanCountry === 'ar') {
    sources = [
      { name: 'Clarín', url: 'https://www.clarin.com/rss/lo-ultimo/', meta: 'Argentina' },
      { name: 'Página 12', url: 'https://www.pagina12.com.ar/arc/outboundfeeds/rss/portada', meta: 'Argentina' },
      { name: 'La Nación', url: 'https://www.lanacion.com.ar/arc/outboundfeeds/rss/?outputType=xml', meta: 'Argentina' },
      { name: 'Perfil', url: 'https://www.perfil.com/feed', meta: 'Argentina' },
      { name: 'Infobae', url: 'https://www.infobae.com/arc/outboundfeeds/rss/', meta: 'Argentina' },
      { name: 'Ámbito Financiero', url: 'https://www.ambito.com/rss/pages/home.xml', meta: 'Argentina' },
      { name: 'El Cronista', url: 'https://www.cronista.com/files/rss/news.xml', meta: 'Argentina' },
      { name: 'Cadena 3 (Federal)', url: 'https://www.cadena3.com/rss', meta: 'Argentina' },
      { name: 'Tiempo Argentino', url: 'https://www.tiempoar.com.ar/feed/', meta: 'Argentina' },
      { name: 'Chequeado (Fact Check)', url: 'https://chequeado.com/feed/', meta: 'Argentina' },
    ];
  } else if (cleanCountry === 'es') {
    sources = [
      { name: 'El País', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada', meta: 'España' },
      { name: 'El Mundo', url: 'https://e00-elmundo.uecdn.es/elmundo/rss/portada.xml', meta: 'España' },
      { name: 'El Diario', url: 'https://www.eldiario.es/rss/', meta: 'España' },
    ];
  } else if (cleanCountry === 'mx') {
    sources = [
      { name: 'El Universal', url: 'https://www.eluniversal.com.mx/arc/outboundfeeds/rss/', meta: 'México' },
    ];
  } else {
    sources = [
      { name: 'BBC Mundo', url: 'https://feeds.bbci.co.uk/mundo/rss.xml', meta: 'Mundial' },
      { name: 'France 24', url: 'https://www.france24.com/es/rss', meta: 'Mundial' },
      { name: 'El País Internacional', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada', meta: 'Mundial' },
    ];
  }

  const { items, health } = await fetchSourcesParallel<FeedItem>(
    sources,
    (entry, index, src) => {
      const commentsCount = entry.commentsCount ?? (index === 0 ? 88 : index === 1 ? 52 : 14);
      const isPortada = index < 2;
      const isViral = commentsCount >= 40;
      const badge = isPortada
        ? '🔥 Noticia Principal del Día'
        : isViral
          ? `💬 Gran Debate (${commentsCount} comentarios)`
          : null;
      const sub = src.meta || 'Mundial';
      const { description, content_paragraphs } = extractRssSummaryAndParagraphs(entry);

      return {
        id: entry.guid || `news-${src.name}-${index}-${entry.link}`,
        title: entry.title || 'Noticia',
        description,
        content_paragraphs,
        url: entry.link || '#',
        image_url: entry.imageUrl || FALLBACK_IMAGES['Noticias'],
        category: 'Noticias',
        sub_category: sub,
        tags: [sub, isPortada ? 'Portada' : 'Actualidad'],
        source_name: src.name,
        created_at: entry.pubDate,
        comments_count: commentsCount,
        badge,
        score: (isPortada ? 200 : 0) + commentsCount * 2 - index,
      };
    },
    15,
    signal
  );

  if (sort === 'interesting') {
    items.sort((a, b) => (b.score || 0) - (a.score || 0));
  } else {
    items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  return { items, health };
}

export async function fetchDealsFeedServer(
  { query = '' }: { query?: string } = {},
  signal?: AbortSignal
): Promise<{ items: FeedItem[]; health: ProviderHealth[] }> {
  const cleanQuery = (query || '').toLowerCase().trim();
  const { items: rssItems, health } = await fetchSourcesParallel<FeedItem>(
    [{ name: 'Chollometro', url: 'https://www.chollometro.com/rss/nuevos', meta: 'Ofertas' }],
    (entry, index) => {
      const merchant = entry.merchantName || 'Comercio Online';
      const price = entry.merchantPrice || 'Ver Oferta';
      const cat = entry.categoryName || 'Oferta';

      if (cleanQuery) {
        const hit =
          entry.title.toLowerCase().includes(cleanQuery) ||
          merchant.toLowerCase().includes(cleanQuery) ||
          cat.toLowerCase().includes(cleanQuery);
        if (!hit) return null;
      }

      return {
        id: `deal-${index}-${entry.link}`,
        title: entry.title,
        url: entry.link,
        price,
        merchant,
        image_url: entry.imageUrl || FALLBACK_IMAGES['Cazador de Precios'],
        category: 'Cazador de Precios',
        sub_category: merchant,
        tags: ['Oferta', merchant, cat],
        source_name: merchant,
        created_at: entry.pubDate,
        badge: `🏷️ ${price}`,
        isDeal: true,
      };
    },
    25,
    signal
  );

  if (cleanQuery) {
    const queryEnc = encodeURIComponent(cleanQuery);
    const mlSlug = encodeURIComponent(cleanQuery.replace(/[^a-z0-9]+/g, '-'));
    const isTechProduct =
      /gamer|silla|monitor|pc|comput|notebook|tarjeta|placa|video|teclado|mouse|auricular|ssd|ram|disco|procesador|fuente|mother|hardware|intel|amd|nvidia|ryzen|playstation|xbox/i.test(
        cleanQuery
      );

    const customCards: FeedItem[] = [
      {
        id: `compare-historial-multi-${cleanQuery}`,
        title: `Comparar "${cleanQuery}" en 100+ Tiendas de Argentina (Historial)`,
        url: `https://historial.com.ar/buscar?q=${queryEnc}`,
        price: 'Comparativa Multi-Comercio',
        merchant: 'Historial de Precios Multi-Tienda',
        image_url:
          'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80',
        category: 'Cazador de Precios',
        sub_category: 'Multi-Tienda',
        tags: ['Multi-Tienda', 'Frávega', 'Musimundo', 'Carrefour', 'Coto', cleanQuery],
        source_name: 'Historial de Precios Argentina',
        created_at: new Date().toISOString(),
        badge: '📊 Compara 100+ Tiendas Argentinas',
        description: `Rastrea simultáneamente en Frávega, Musimundo, Carrefour, Cetrogar, Megatone, Naldo, Coto, Easy y Dexter para ver qué comercio lo vende más barato en pesos.`,
        isDeal: true,
      },
      {
        id: `ml-lowest-${cleanQuery}`,
        title: `"${cleanQuery}" al Menor Precio en MercadoLibre (Nuevos)`,
        url: `https://listado.mercadolibre.com.ar/${mlSlug}_OrderId_PRICE*ASC_ItemTypeID_N`,
        price: 'Ordenar de Menor a Mayor',
        merchant: 'MercadoLibre Argentina',
        image_url:
          'https://images.unsplash.com/photo-1556742049-0a67e557224f?auto=format&fit=crop&w=1200&q=80',
        category: 'Cazador de Precios',
        sub_category: 'MercadoLibre',
        tags: ['MercadoLibre', 'Menor Precio', 'Nuevos', cleanQuery],
        source_name: 'MercadoLibre Argentina',
        created_at: new Date().toISOString(),
        badge: '🏷️ Menor Precio en ML',
        description: `Filtro directo de MercadoLibre ordenado por precio ascendente para "${cleanQuery}", excluyendo usados y repuestos sueltos.`,
        isDeal: true,
      },
      {
        id: `fravega-${cleanQuery}`,
        title: `Ver Precio y Promos Bancarias de "${cleanQuery}" en Frávega`,
        url: `https://www.fravega.com.ar/l/?keyword=${queryEnc}`,
        price: 'Catálogo Frávega',
        merchant: 'Frávega Argentina',
        image_url:
          'https://images.unsplash.com/photo-1556740738-b6a63e27c4df?auto=format&fit=crop&w=1200&q=80',
        category: 'Cazador de Precios',
        sub_category: 'Frávega',
        tags: ['Frávega', 'Promos Bancarias', 'Cuotas', cleanQuery],
        source_name: 'Frávega Argentina',
        created_at: new Date().toISOString(),
        badge: '🏬 Frávega Online & Cuotas',
        description: `Comprueba el precio de catálogo directo de Frávega con promociones bancarias semanales y cuotas sin interés.`,
        isDeal: true,
      },
      {
        id: `musimundo-${cleanQuery}`,
        title: `Consultar Ofertas de "${cleanQuery}" en Musimundo`,
        url: `https://www.musimundo.com/buscar?text=${queryEnc}`,
        price: 'Catálogo Musimundo',
        merchant: 'Musimundo Argentina',
        image_url:
          'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?auto=format&fit=crop&w=1200&q=80',
        category: 'Cazador de Precios',
        sub_category: 'Musimundo',
        tags: ['Musimundo', 'Descuentos', cleanQuery],
        source_name: 'Musimundo Argentina',
        created_at: new Date().toISOString(),
        badge: '⚡ Musimundo Venta Online',
        description: `Busca las ofertas web y planes de financiación exclusivos de la tienda online de Musimundo para "${cleanQuery}".`,
        isDeal: true,
      },
      {
        id: `gshopping-ar-${cleanQuery}`,
        title: 'Rastrear en Tiendas Especializadas y Bicicleterías Online',
        url: `https://www.google.com.ar/search?tbm=shop&q=${queryEnc}`,
        price: 'Tiendas de Nicho en ARS',
        merchant: 'Google Shopping Argentina',
        image_url:
          'https://images.unsplash.com/photo-1471864190281-a93a3070b6de?auto=format&fit=crop&w=1200&q=80',
        category: 'Cazador de Precios',
        sub_category: 'Tiendas Especializadas',
        tags: ['Tiendas de Nicho', 'Bicicleterías', 'Comercios Locales', cleanQuery],
        source_name: 'Google Shopping Argentina',
        created_at: new Date().toISOString(),
        badge: '🔍 Tiendas Especializadas',
        description: `Rastrea precios en pesos en bicicleterías, ferreterías, tiendas de repostería y comercios independientes de toda la Argentina.`,
        isDeal: true,
      },
    ];

    if (isTechProduct) {
      customCards.push({
        id: `hardgamers-${cleanQuery}`,
        title: `Comparar "${cleanQuery}" en 20+ Tiendas de Computación (HardGamers)`,
        url: `https://www.hardgamers.com.ar/search?text=${queryEnc}`,
        price: 'Comparativa de 20+ Tiendas',
        merchant: 'HardGamers Argentina',
        image_url:
          'https://images.unsplash.com/photo-1598550476439-6847785fcea6?auto=format&fit=crop&w=1200&q=80',
        category: 'Cazador de Precios',
        sub_category: 'HardGamers',
        tags: ['HardGamers', 'Venex', 'CompraGamer', 'FullH4rd', cleanQuery],
        source_name: 'HardGamers Argentina',
        created_at: new Date().toISOString(),
        badge: '⚡ Mejor Precio Contado / Transferencia',
        description: `Compara en tiempo real los precios de CompraGamer, Venex, FullH4rd, Maximus y Gezatek para encontrar el precio más bajo real en pesos argentinos.`,
        isDeal: true,
      });
    }

    rssItems.unshift(...customCards);
  }

  return { items: rssItems, health };
}

export async function fetchPastryServer(
  searchOrOptions: string | { searchTerm?: string; mode?: PastrySearchMode } = '',
  signal?: AbortSignal
): Promise<{ items: FeedItem[]; health: ProviderHealth[] }> {
  const opts =
    typeof searchOrOptions === 'string'
      ? { searchTerm: searchOrOptions, mode: 'name' as PastrySearchMode }
      : searchOrOptions;
  const term = (opts.searchTerm || '').trim();
  const mode: PastrySearchMode = opts.mode === 'ingredients' ? 'ingredients' : 'name';
  const cleanQuery = buildPastrySearchQueryString(term, mode);
  const queryTerms = tokenizeRecipeTerms(term, mode);
  const slug = cleanQuery ? toSlug(cleanQuery) : '';

  const sources: Array<{ name: string; url: string; meta: string }> = [];

  if (!term) {
    sources.push(
      {
        name: 'Directo al Paladar',
        url: 'https://www.directoalpaladar.com/categoria/postres/rss2.xml',
        meta: 'general',
      },
      {
        name: 'PequeRecetas',
        url: 'https://www.pequerecetas.com/feed/?s=postre',
        meta: 'search',
      },
      {
        name: 'Paulina Cocina',
        url: 'https://www.paulinacocina.net/feed?s=postre',
        meta: 'search',
      }
    );
  } else {
    if (mode === 'name' && slug) {
      sources.push({
        name: 'Directo al Paladar',
        url: `https://www.directoalpaladar.com/tag/${slug}/rss2.xml`,
        meta: 'tag',
      });
    }

    const encoded = encodeURIComponent(cleanQuery || term);
    sources.push(
      {
        name: 'PequeRecetas',
        url: `https://www.pequerecetas.com/feed/?s=${encoded}`,
        meta: 'search',
      },
      {
        name: 'Paulina Cocina',
        url: `https://www.paulinacocina.net/feed?s=${encoded}`,
        meta: 'search',
      },
      {
        name: 'Divina Cocina',
        url: `https://www.divinacocina.es/feed/?s=${encoded}`,
        meta: 'search',
      }
    );

    if (mode === 'ingredients' && queryTerms.length >= 2) {
      const partialQuery = encodeURIComponent(
        queryTerms.length >= 3 ? queryTerms.slice(0, 2).join(' ') : queryTerms[0]
      );
      sources.push(
        {
          name: 'PequeRecetas (Parcial)',
          url: `https://www.pequerecetas.com/feed/?s=${partialQuery}`,
          meta: 'search',
        },
        {
          name: 'Paulina Cocina (Parcial)',
          url: `https://www.paulinacocina.net/feed?s=${partialQuery}`,
          meta: 'search',
        }
      );
    }

    sources.push({
      name: 'Directo al Paladar (Postres)',
      url: 'https://www.directoalpaladar.com/categoria/postres/rss2.xml',
      meta: 'general',
    });
  }

  const { items: rawItems, health } = await fetchSourcesParallel<FeedItem>(
    sources,
    (entry, index, src) => {
      const sourceLabel = src.name.startsWith('Directo al Paladar')
        ? 'Directo al Paladar'
        : src.name.replace(/\s*\(Parcial\)$/, '');
      const commentsCount =
        entry.commentsCount ??
        (src.meta === 'tag' ? 30 - index : src.meta === 'search' ? 20 - index : 15);
      const rating =
        src.meta === 'tag'
          ? (4.7 + (index % 3) * 0.1).toFixed(1)
          : src.meta === 'search'
            ? (4.8 + (index % 2) * 0.1).toFixed(1)
            : '4.8';

      const { description, content_paragraphs } = extractRssSummaryAndParagraphs(entry);

      return {
        id: entry.guid || `pastry-${src.meta}-${index}-${entry.link}`,
        title: entry.title || (term ? `Receta de ${term}` : 'Receta de Pastelería'),
        url: entry.link || '#',
        image_url: entry.imageUrl || FALLBACK_IMAGES['Laboratorio (Pastelería)'],
        description: description || entry.description.slice(0, 180),
        content_paragraphs,
        category: 'Laboratorio (Pastelería)',
        tags:
          src.meta === 'tag'
            ? ['Pastelería', term, 'Repostería']
            : src.meta === 'search'
              ? ['Pastelería', term || 'Postres', 'Probada por la Comunidad']
              : ['Pastelería', 'Postres', 'Repostería'],
        source_name: sourceLabel,
        comments_count: commentsCount,
        rating,
        created_at: entry.pubDate,
      };
    },
    25,
    signal
  );

  const recipeMap = new Map<string, FeedItem>();
  for (const item of rawItems) {
    const canonUrl = (item.url || '').replace(/\/+$/, '');
    if (canonUrl && !recipeMap.has(canonUrl)) {
      recipeMap.set(canonUrl, item);
    }
  }

  const items = rankAndFilterPastryRecipes(Array.from(recipeMap.values()), {
    searchTerm: term,
    mode,
  });

  return { items, health };
}
