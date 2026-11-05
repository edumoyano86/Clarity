import { supabase } from './supabaseClient';

/**
 * Búsqueda Real de Recetas:
 * 1. Consulta la tabla 'sentinel_feed' en Supabase con .ilike('title', `%${query}%`)
 * 2. Consulta la API pública de Recetas / Gastronomía en Español (Wikipedia MediaWiki API)
 * 3. Intenta el proxy de recetasgratis si está disponible
 * Combina todos los resultados reales y descarta datos estáticos mock.
 */
export async function searchPastryRecipes(query) {
  if (!query || !query.trim()) {
    return [];
  }

  const cleanQuery = query.trim();
  const realResults = [];
  const seenUrls = new Set();

  // 1. Consulta REAL en Supabase con .ilike('title', `%${cleanQuery}%`)
  if (supabase) {
    try {
      const { data: supaFeed, error } = await supabase
        .from('sentinel_feed')
        .select('*')
        .ilike('title', `%${cleanQuery}%`)
        .limit(10);

      if (!error && supaFeed && supaFeed.length > 0) {
        supaFeed.forEach((item) => {
          if (!seenUrls.has(item.url_origen)) {
            seenUrls.add(item.url_origen);
            realResults.push({
              id: item.id,
              title: item.title,
              url_origen: item.url_origen,
              image_url: item.image_url || 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=1000&q=80',
              intro: item.title + (item.tags ? ` • Tags: ${item.tags.join(', ')}` : ''),
              tags: item.tags || ['Pastelería', 'Supabase'],
              source_name: item.source_name || 'Supabase DB'
            });
          }
        });
      }
    } catch (err) {
      console.warn('Error consultando Supabase ilike:', err);
    }
  }

  // 2. Consulta REAL a API pública de Gastronomía en Español (CORS origin=*)
  try {
    const wikiUrl = `https://es.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(cleanQuery + ' receta repostería')}&gsrlimit=12&prop=pageimages|extracts|info&inprop=url&pithumbsize=800&exintro=1&explaintext=1&exsentences=3&format=json&origin=*`;
    const res = await fetch(wikiUrl);
    if (res.ok) {
      const data = await res.json();
      const pages = data.query?.pages || {};

      for (const id in pages) {
        const page = pages[id];
        const pageUrl = page.fullurl || `https://es.wikipedia.org/?curid=${page.pageid}`;
        
        if (!seenUrls.has(pageUrl)) {
          seenUrls.add(pageUrl);
          realResults.push({
            id: `wiki-${page.pageid}`,
            title: page.title,
            url_origen: pageUrl,
            image_url: page.thumbnail?.source || 'https://images.unsplash.com/photo-1589367920969-ab8e050bbb04?auto=format&fit=crop&w=1000&q=80',
            intro: page.extract || 'Técnica e ingredientes tradicionales de pastelería.',
            tags: ['Pastelería', 'Receta Real', cleanQuery],
            source_name: 'Enciclopedia Gastronómica'
          });
        }
      }
    }
  } catch (err) {
    console.warn('Error consultando API externa de gastronomía:', err);
  }

  // 3. Consulta opcional al proxy de recetasgratis
  try {
    const searchUrl = `/api/recetas?q=${encodeURIComponent(cleanQuery)}`;
    const response = await fetch(searchUrl, { headers: { 'Accept': 'text/html' } });

    if (response.ok) {
      const htmlText = await response.text();
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlText, 'text/html');
      const results = doc.querySelectorAll('.resultado');

      if (results && results.length > 0) {
        results.forEach((el, index) => {
          if (index >= 8) return;
          const titleEl = el.querySelector('.titulo');
          const linkEl = el.querySelector('a');
          const imgEl = el.querySelector('img');
          const introEl = el.querySelector('.intro');

          const title = titleEl ? titleEl.textContent.trim() : '';
          const url_origen = linkEl ? linkEl.getAttribute('href') : '';
          let image_url = imgEl ? (imgEl.getAttribute('data-src') || imgEl.getAttribute('src')) : '';
          
          if (image_url && image_url.startsWith('//')) {
            image_url = 'https:' + image_url;
          }

          if (title && url_origen && !seenUrls.has(url_origen)) {
            seenUrls.add(url_origen);
            realResults.push({
              id: `rg-${index}-${Date.now()}`,
              title,
              url_origen,
              image_url: image_url || 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=1000&q=80',
              intro: introEl ? introEl.textContent.trim() : 'Receta detallada paso a paso.',
              tags: ['Pastelería', cleanQuery],
              source_name: 'RecetasGratis'
            });
          }
        });
      }
    }
  } catch (e) {
    // Si el proxy no responde, los resultados de Supabase y la API ya están disponibles
  }

  return realResults;
}

// =============================================================================
// Integración con Supabase para saved_recipes
// =============================================================================
export async function saveRecipeToSupabase(recipe) {
  if (!supabase) throw new Error('Cliente de Supabase no inicializado');

  const payload = {
    title: recipe.title,
    url_origen: recipe.url_origen,
    image_url: recipe.image_url,
    intro: recipe.intro || '',
    tags: recipe.tags || ['Pastelería'],
    source_name: recipe.source_name || 'Pastry Lab'
  };

  const { data, error } = await supabase
    .from('saved_recipes')
    .insert([payload])
    .select();

  if (error) {
    if (error.code === '23505' || error.message?.includes('duplicate')) {
      return { success: true, message: 'La receta ya estaba guardada en tu Laboratorio', alreadySaved: true };
    }
    throw error;
  }

  return { success: true, data: data[0] };
}

export async function getSavedRecipesFromSupabase() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('saved_recipes')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Aviso: tabla saved_recipes no encontrada o sin registros:', error.message);
    return [];
  }
  return data || [];
}

export async function deleteSavedRecipeFromSupabase(id) {
  if (!supabase) return;
  const { error } = await supabase
    .from('saved_recipes')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
}
