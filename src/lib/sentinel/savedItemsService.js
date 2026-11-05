/**
 * Servicio de Bóveda Personal (saved_items)
 * Gestiona el guardado/pin de artículos en Supabase con sincronización, notas privadas y exportación.
 */
import { supabase } from './supabaseClient';

const STORAGE_KEY = 'sentinel_saved_items';

let tableMissingInSupabase = false;

function getLocalSavedItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setLocalSavedItems(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Error guardando en localStorage:', e);
  }
}

export async function getSavedItems() {
  const localItems = getLocalSavedItems();

  if (!supabase || tableMissingInSupabase) {
    return localItems;
  }

  try {
    const { data, error } = await supabase
      .from('saved_items')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      if (error.code === 'PGRST205' || error.message?.includes('schema cache') || error.message?.includes('does not exist')) {
        tableMissingInSupabase = true;
      }
      return localItems;
    }

    if (data) {
      // Fusionar notas locales si existieran
      const localMap = new Map(localItems.map(i => [i.url, i.notes]));
      const merged = data.map(d => ({
        ...d,
        notes: d.notes || localMap.get(d.url) || ''
      }));
      setLocalSavedItems(merged);
      return merged;
    }
  } catch {
    tableMissingInSupabase = true;
  }

  return localItems;
}

export async function saveItemToSupabase(item) {
  const itemUrl = item.url || item.url_origen;
  const newRecord = {
    id: item.id && item.id.length === 36 ? item.id : crypto.randomUUID(),
    title: item.title || 'Sin título',
    url: itemUrl,
    image_url: item.image_url || '',
    category: item.category || 'General',
    tags: Array.isArray(item.tags) ? item.tags : [],
    notes: item.notes || '',
    source_name: item.source_name || '',
    created_at: new Date().toISOString(),
  };

  const currentLocal = getLocalSavedItems();
  const exists = currentLocal.some(i => (i.url || i.url_origen) === itemUrl);
  if (!exists) {
    const updatedLocal = [newRecord, ...currentLocal];
    setLocalSavedItems(updatedLocal);
  }

  if (supabase && !tableMissingInSupabase) {
    try {
      const { data, error } = await supabase
        .from('saved_items')
        .upsert(newRecord, { onConflict: 'url' })
        .select();

      if (error) {
        if (error.code === 'PGRST205' || error.message?.includes('schema cache')) {
          tableMissingInSupabase = true;
        }
      } else if (data && data.length > 0) {
        return data[0];
      }
    } catch {
      tableMissingInSupabase = true;
    }
  }

  return newRecord;
}

/**
 * Actualiza la nota personal privada de un elemento guardado
 */
export async function updateSavedItemNotes(urlOrId, newNotes) {
  const currentLocal = getLocalSavedItems();
  const updated = currentLocal.map(item => {
    if (item.id === urlOrId || item.url === urlOrId || item.url_origen === urlOrId) {
      return { ...item, notes: newNotes };
    }
    return item;
  });
  setLocalSavedItems(updated);

  if (supabase && !tableMissingInSupabase) {
    try {
      await supabase
        .from('saved_items')
        .update({ notes: newNotes })
        .or(`id.eq.${urlOrId},url.eq.${urlOrId}`);
    } catch {}
  }

  return updated;
}

export async function deleteSavedItemFromSupabase(urlOrId) {
  const currentLocal = getLocalSavedItems();
  const filtered = currentLocal.filter(i => i.id !== urlOrId && i.url !== urlOrId && i.url_origen !== urlOrId);
  setLocalSavedItems(filtered);

  if (supabase && !tableMissingInSupabase) {
    try {
      await supabase
        .from('saved_items')
        .delete()
        .or(`id.eq.${urlOrId},url.eq.${urlOrId}`);
    } catch {}
  }

  return filtered;
}

/**
 * Exporta todos los artículos guardados y notas personales como archivo JSON descargable
 */
export function exportSavedItemsJson() {
  const items = getLocalSavedItems();
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(items, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `sentinel_coleccion_${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}
