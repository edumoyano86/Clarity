/**
 * Sentinel Article & Recipe Extractor Service
 * Extrae texto limpio, ingredientes estructurados y pasos de recetas desde la web vía proxy local.
 * Elimina publicidad, banners de cookies, rastreadores y popups para un modo de lectura puro in-app.
 */

const LOCAL_PROXY = '/api/proxy?url=';

function cleanText(str) {
  if (!str) return '';
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function extractArticleDetails(url) {
  if (!url || url === '#' || url.startsWith('javascript:')) {
    return null;
  }

  try {
    const res = await fetch(`${LOCAL_PROXY}${encodeURIComponent(url)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();

    if (typeof window === 'undefined') return null;
    const parser = new window.DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // 1. Título
    const title = 
      doc.querySelector('h1')?.textContent?.trim() || 
      doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || 
      doc.title || 
      'Sin título';

    // 2. Imagen Principal
    const image = 
      doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || 
      doc.querySelector('article img')?.getAttribute('src') || 
      doc.querySelector('.entry-content img')?.getAttribute('src') || 
      '';

    // 3. Extracción de Ingredientes (Especializado para webs de cocina)
    const ingredients = [];
    
    // Búsqueda de bloque de ingredientes
    const ingSection = 
      doc.querySelector('.recipe-ingredients') || 
      doc.querySelector('.ingredientes') || 
      doc.querySelector('[itemprop="recipeIngredient"]')?.closest('ul, ol, div') ||
      Array.from(doc.querySelectorAll('h2, h3, h4')).find(h => /ingredientes/i.test(h.textContent))?.nextElementSibling;

    if (ingSection) {
      const items = ingSection.querySelectorAll('li, p');
      items.forEach(li => {
        const text = cleanText(li.textContent);
        if (text && text.length > 2 && text.length < 150) {
          ingredients.push(text);
        }
      });
    }

    // Fallback regex si el selector DOM fallara
    if (ingredients.length === 0) {
      const ingRegex = /Ingredientes[^\<]*<\/h[234]>[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/i;
      const match = html.match(ingRegex);
      if (match) {
        const liMatches = match[1].match(/<li[^>]*>([\s\S]*?)<\/li>/gi);
        if (liMatches) {
          liMatches.forEach(li => {
            const cleaned = cleanText(li);
            if (cleaned) ingredients.push(cleaned);
          });
        }
      }
    }

    // 4. Extracción de Pasos / Elaboración
    const steps = [];
    const stepSection = 
      doc.querySelector('.recipe-instructions') || 
      doc.querySelector('.elaboracion') || 
      doc.querySelector('.preparacion') || 
      Array.from(doc.querySelectorAll('h2, h3, h4')).find(h => /(cómo hacer|elaboración|preparación|instrucciones)/i.test(h.textContent))?.nextElementSibling;

    if (stepSection) {
      const paras = stepSection.querySelectorAll('li, p');
      paras.forEach(p => {
        const text = cleanText(p.textContent);
        if (text && text.length > 25 && !/publicidad|cookies|suscríbete/i.test(text)) {
          steps.push(text);
        }
      });
    }

    // Fallback de pasos por párrafos del artículo
    if (steps.length === 0) {
      const articleEl = doc.querySelector('article') || doc.querySelector('.post-content') || doc.querySelector('.entry-content');
      if (articleEl) {
        const paras = Array.from(articleEl.querySelectorAll('p')).slice(0, 10);
        paras.forEach(p => {
          const text = cleanText(p.textContent);
          if (text && text.length > 30 && !/cookies|anuncio|aviso/i.test(text)) {
            steps.push(text);
          }
        });
      }
    }

    // 5. Metadatos de Receta (Tiempo, Dificultad, Raciones)
    let time = null;
    let servings = null;
    let difficulty = null;

    const timeEl = doc.querySelector('[itemprop="totalTime"], .total-time, .recipe-time');
    if (timeEl) time = cleanText(timeEl.textContent);

    const servingsEl = doc.querySelector('[itemprop="recipeYield"], .recipe-yield, .raciones');
    if (servingsEl) servings = cleanText(servingsEl.textContent);

    // Detección automática en el texto si no hay etiquetas semánticas
    const fullText = cleanText(doc.body?.textContent || '');
    if (!time) {
      const timeMatch = fullText.match(/(?:tiempo|duración):\s*([0-9]+\s*(?:min|h|horas|minutos))/i);
      if (timeMatch) time = timeMatch[1];
    }
    if (!servings) {
      const servMatch = fullText.match(/(?:raciones|personas|porciones):\s*([0-9]+)/i);
      if (servMatch) servings = `${servMatch[1]} porciones`;
    }

    // Extraer número entero de raciones base para escalador
    let baseServingsCount = 4;
    if (servings) {
      const numMatch = servings.match(/([0-9]+)/);
      if (numMatch) {
        baseServingsCount = parseInt(numMatch[1], 10);
      }
    }

    return {
      title,
      image,
      ingredients,
      steps,
      time: time || '40 min aprox.',
      servings: servings || '4-6 porciones',
      baseServings: baseServingsCount || 4,
      difficulty: difficulty || (ingredients.length > 8 ? 'Media' : 'Fácil'),
      url,
      source: new URL(url).hostname.replace('www.', ''),
    };
  } catch (err) {
    console.warn('Error extrayendo artículo:', err);
    return null;
  }
}

