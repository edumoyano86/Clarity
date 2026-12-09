'use client';

import {
  deleteSavedItemFromStorage,
  getSavedItems,
  saveItemToStorage,
  type SentinelStorageContext,
} from './savedItemsService';

export interface PastryRecipeItem {
  id: string;
  title: string;
  url_origen: string;
  image_url: string;
  intro: string;
  tags: string[];
  source_name: string;
}

/**
 * Searches real Spanish gastronomy recipes using Wikipedia MediaWiki API
 * and the Sentinel BFF pastry endpoint.
 */
export async function searchPastryRecipes(query: string): Promise<PastryRecipeItem[]> {
  if (!query || !query.trim()) {
    return [];
  }

  const cleanQuery = query.trim();
  const realResults: PastryRecipeItem[] = [];
  const seenUrls = new Set<string>();

  try {
    const res = await fetch(
      `/api/sentinel/feed?category=${encodeURIComponent('Laboratorio (Pastelería)')}&search=${encodeURIComponent(cleanQuery)}`
    );
    if (res.ok) {
      const payload = await res.json();
      for (const item of payload?.items || []) {
        const url = item.url || item.url_origen;
        if (url && !seenUrls.has(url)) {
          seenUrls.add(url);
          realResults.push({
            id: item.id,
            title: item.title,
            url_origen: url,
            image_url: item.image_url,
            intro: item.description || item.title,
            tags: item.tags || ['Pastelería'],
            source_name: item.source_name || 'Directo al Paladar',
          });
        }
      }
    }
  } catch (err) {
    console.warn('Error consultando API interna de repostería:', err);
  }

  try {
    const wikiUrl = `https://es.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      `${cleanQuery} receta repostería`
    )}&gsrlimit=12&prop=pageimages|extracts|info&inprop=url&pithumbsize=800&exintro=1&explaintext=1&exsentences=3&format=json&origin=*`;
    const res = await fetch(wikiUrl);
    if (res.ok) {
      const data = await res.json();
      const pages = data.query?.pages || {};

      for (const id of Object.keys(pages)) {
        const page = pages[id];
        const pageUrl = page.fullurl || `https://es.wikipedia.org/?curid=${page.pageid}`;
        if (!seenUrls.has(pageUrl)) {
          seenUrls.add(pageUrl);
          realResults.push({
            id: `wiki-${page.pageid}`,
            title: page.title,
            url_origen: pageUrl,
            image_url:
              page.thumbnail?.source ||
              'https://images.unsplash.com/photo-1589367920969-ab8e050bbb04?auto=format&fit=crop&w=1000&q=80',
            intro: page.extract || 'Técnica e ingredientes tradicionales de pastelería.',
            tags: ['Pastelería', 'Receta Real', cleanQuery],
            source_name: 'Enciclopedia Gastronómica',
          });
        }
      }
    }
  } catch (err) {
    console.warn('Error consultando Wikipedia gastronómica:', err);
  }

  return realResults;
}

export async function saveRecipeToFirestore(
  recipe: PastryRecipeItem,
  ctx: SentinelStorageContext = {}
) {
  const saved = await saveItemToStorage(
    {
      id: recipe.id,
      title: recipe.title,
      url: recipe.url_origen,
      url_origen: recipe.url_origen,
      image_url: recipe.image_url,
      description: recipe.intro,
      category: 'Laboratorio (Pastelería)',
      tags: recipe.tags || ['Pastelería'],
      source_name: recipe.source_name || 'Pastry Lab',
      created_at: new Date().toISOString(),
    },
    ctx
  );
  return { success: true, data: saved };
}

export async function getSavedRecipesFromStorage(
  ctx: SentinelStorageContext = {}
): Promise<PastryRecipeItem[]> {
  const items = await getSavedItems(ctx);
  return items
    .filter((i) => (i.category || '').includes('Pastelería'))
    .map((i) => ({
      id: i.id,
      title: i.title,
      url_origen: i.url_origen || i.url,
      image_url: i.image_url,
      intro: i.description || '',
      tags: i.tags || ['Pastelería'],
      source_name: i.source_name || 'Pastry Lab',
    }));
}

export async function deleteSavedRecipeFromStorage(
  id: string,
  ctx: SentinelStorageContext = {}
): Promise<boolean> {
  await deleteSavedItemFromStorage(id, ctx);
  return true;
}
