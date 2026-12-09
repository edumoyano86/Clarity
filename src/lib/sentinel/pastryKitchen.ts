export interface StepTimerSuggestion {
  stepIndex: number;
  label: string;
  durationSec: number;
}

export interface ShoppingListItem {
  id: string;
  label: string;
  checked: boolean;
  estimatedPriceArs: number;
}

export interface BakingVersionEntry {
  id: string;
  createdAt: string;
  title: string;
  note: string;
}

const BAKING_BLOCK_START = '<!--CLARITY_BAKING_VERSIONS-->';
const BAKING_BLOCK_END = '<!--/CLARITY_BAKING_VERSIONS-->';

/**
 * Detecta duraciones explícitas en cada paso de receta (minutos, horas, segundos y "hora y media")
 * para ofrecer timers integrados de un clic en Modo Cocina.
 */
export function extractTimersFromSteps(steps: string[]): StepTimerSuggestion[] {
  if (!Array.isArray(steps) || steps.length === 0) return [];
  const results: StepTimerSuggestion[] = [];

  steps.forEach((step, idx) => {
    if (!step || typeof step !== 'string') return;
    const text = step.toLowerCase();

    const halfHourMatch = text.match(/(\d+)\s*hora(?:s)?\s+y\s+media/i);
    if (halfHourMatch) {
      const hours = Number(halfHourMatch[1]) || 1;
      const totalMin = hours * 60 + 30;
      results.push({
        stepIndex: idx,
        label: `${hours}h 30m`,
        durationSec: totalMin * 60,
      });
      return;
    }

    if (/\bmedia\s+hora\b/i.test(text)) {
      results.push({
        stepIndex: idx,
        label: '30 min',
        durationSec: 1800,
      });
      return;
    }

    const hourMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:a|-|–)?\s*(?:\d+(?:[.,]\d+)?)?\s*(?:horas?|hrs?|hs)\b/i);
    if (hourMatch) {
      const hours = parseFloat(hourMatch[1].replace(',', '.'));
      if (hours > 0 && hours <= 24) {
        results.push({
          stepIndex: idx,
          label: `${hours} h`,
          durationSec: Math.round(hours * 3600),
        });
        return;
      }
    }

    const minMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:a|o|-|–)?\s*(?:\d+(?:[.,]\d+)?)?\s*(?:minutos?|mins?|min)\b/i);
    if (minMatch) {
      const mins = parseFloat(minMatch[1].replace(',', '.'));
      if (mins > 0 && mins <= 360) {
        results.push({
          stepIndex: idx,
          label: `${Math.round(mins)} min`,
          durationSec: Math.round(mins * 60),
        });
        return;
      }
    }

    const secMatch = text.match(/(\d+)\s*(?:segundos?|segs?|seg)\b/i);
    if (secMatch) {
      const secs = parseInt(secMatch[1], 10);
      if (secs >= 5 && secs <= 3600) {
        results.push({
          stepIndex: idx,
          label: `${secs} seg`,
          durationSec: secs,
        });
      }
    }
  });

  return results;
}

export function formatTimerCountdown(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildShoppingItemsFromIngredients(ingredients: string[]): ShoppingListItem[] {
  if (!Array.isArray(ingredients)) return [];
  return ingredients
    .map((line) => String(line || '').trim())
    .filter(Boolean)
    .map((label, idx) => ({
      id: `ing-${idx}`,
      label,
      checked: true,
      estimatedPriceArs: 0,
    }));
}

export function parseBakingNotes(rawNotes?: string): {
  plainNotes: string;
  versions: BakingVersionEntry[];
} {
  if (!rawNotes || typeof rawNotes !== 'string') {
    return { plainNotes: '', versions: [] };
  }
  const startIdx = rawNotes.indexOf(BAKING_BLOCK_START);
  const endIdx = rawNotes.indexOf(BAKING_BLOCK_END);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { plainNotes: rawNotes.trim(), versions: [] };
  }

  const plainNotes = rawNotes.slice(0, startIdx).trim();
  const jsonPart = rawNotes.slice(startIdx + BAKING_BLOCK_START.length, endIdx).trim();
  try {
    const parsed = JSON.parse(jsonPart);
    const versions = Array.isArray(parsed)
      ? parsed.filter(
          (v): v is BakingVersionEntry =>
            v && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.note === 'string'
        )
      : [];
    return { plainNotes, versions };
  } catch {
    return { plainNotes: rawNotes.trim(), versions: [] };
  }
}

export function serializeBakingNotes(
  plainNotes: string,
  versions: BakingVersionEntry[]
): string {
  const cleanPlain = (plainNotes || '').trim();
  const safeVersions = (versions || []).slice(0, 12);
  if (safeVersions.length === 0) {
    return cleanPlain.slice(0, 18000);
  }
  const block = `${BAKING_BLOCK_START}${JSON.stringify(safeVersions)}${BAKING_BLOCK_END}`;
  const combined = cleanPlain ? `${cleanPlain}\n\n${block}` : block;
  if (combined.length <= 19500) return combined;
  return `${cleanPlain.slice(0, Math.max(0, 19400 - block.length))}\n\n${block}`;
}
