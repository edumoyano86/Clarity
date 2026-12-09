export interface PanPreset {
  id: string;
  type: 'round' | 'rect';
  label: string;
  diameter?: number;
  width?: number;
  length?: number;
}

export const PAN_PRESETS: PanPreset[] = [
  { id: 'round-16', type: 'round', label: 'Redondo 16 cm (Chico - 4 porc.)', diameter: 16 },
  { id: 'round-18', type: 'round', label: 'Redondo 18 cm (6 porciones)', diameter: 18 },
  { id: 'round-20', type: 'round', label: 'Redondo 20 cm (Clásico - 8 porc.)', diameter: 20 },
  { id: 'round-22', type: 'round', label: 'Redondo 22 cm (10 porciones)', diameter: 22 },
  { id: 'round-24', type: 'round', label: 'Redondo 24 cm (Grande - 12 porc.)', diameter: 24 },
  { id: 'round-26', type: 'round', label: 'Redondo 26 cm (Familiar - 14-16 porc.)', diameter: 26 },
  { id: 'round-28', type: 'round', label: 'Redondo 28 cm (Extra grande)', diameter: 28 },
  { id: 'rect-20x20', type: 'rect', label: 'Cuadrado 20 x 20 cm', width: 20, length: 20 },
  { id: 'rect-22x22', type: 'rect', label: 'Cuadrado 22 x 22 cm', width: 22, length: 22 },
  { id: 'rect-20x30', type: 'rect', label: 'Rectangular 20 x 30 cm (Bandeja)', width: 20, length: 30 },
  { id: 'rect-25x35', type: 'rect', label: 'Rectangular 25 x 35 cm (Familiar)', width: 25, length: 35 },
];

export function calculatePanArea(pan: Partial<PanPreset> | null | undefined): number {
  if (!pan) return 0;
  if (pan.type === 'round' || pan.diameter) {
    const d = Number(pan.diameter) || 20;
    const r = d / 2;
    return Math.PI * r * r;
  }
  if (pan.type === 'rect' || (pan.width && pan.length)) {
    const w = Number(pan.width) || 20;
    const l = Number(pan.length) || 20;
    return w * l;
  }
  return 314.16;
}

export function calculatePanScaleFactor(
  originPan: Partial<PanPreset> | null | undefined,
  destPan: Partial<PanPreset> | null | undefined
): number {
  const areaOrigin = calculatePanArea(originPan);
  const areaDest = calculatePanArea(destPan);
  if (!areaOrigin || areaOrigin <= 0) return 1.0;
  const factor = areaDest / areaOrigin;
  return Math.round(factor * 100) / 100;
}

export function fractionToDecimal(str: string): number {
  if (!str) return 0;
  const clean = str.trim().replace(',', '.');

  const mixedMatch = clean.match(/^(\d+)\s+([1-9]\d*)\/([1-9]\d*)$/);
  if (mixedMatch) {
    const whole = parseFloat(mixedMatch[1]);
    const num = parseFloat(mixedMatch[2]);
    const den = parseFloat(mixedMatch[3]);
    return whole + num / den;
  }

  const fracMatch = clean.match(/^([1-9]\d*)\/([1-9]\d*)$/);
  if (fracMatch) {
    return parseFloat(fracMatch[1]) / parseFloat(fracMatch[2]);
  }

  const val = parseFloat(clean);
  return Number.isNaN(val) ? 0 : val;
}

export function formatScaledQuantity(val: number): string {
  if (val <= 0) return '0';
  if (val >= 10) return Math.round(val).toString();

  if (val >= 1) {
    const rounded = Math.round(val);
    if (Math.abs(val - rounded) < 0.12) return rounded.toString();
    const intPart = Math.floor(val);
    const fracPart = val - intPart;

    if (Math.abs(fracPart - 0.5) < 0.15) return `${intPart} ½`;
    if (Math.abs(fracPart - 0.25) < 0.12) return `${intPart} ¼`;
    if (Math.abs(fracPart - 0.75) < 0.12) return `${intPart} ¾`;
    if (Math.abs(fracPart - 0.33) < 0.12) return `${intPart} ⅓`;
    return val.toFixed(1).replace('.0', '');
  }

  if (Math.abs(val - 0.5) < 0.12) return '½';
  if (Math.abs(val - 0.25) < 0.08) return '¼';
  if (Math.abs(val - 0.75) < 0.08) return '¾';
  if (Math.abs(val - 0.33) < 0.08) return '⅓';
  if (Math.abs(val - 0.66) < 0.08) return '⅔';

  return val.toFixed(1).replace('.0', '');
}

export function scaleIngredientLine(line: string, factor: number): string {
  if (!line || typeof line !== 'string') return '';
  if (!factor || Math.abs(factor - 1.0) < 0.01) return line;

  const trimmed = line.trim();
  const startRegex =
    /^([\s\-•*]*)((\d+\s+[1-9]\d*\/[1-9]\d*)|([1-9]\d*\/[1-9]\d*)|\d+(?:[.,]\d+)?)(.*)$/i;
  const match = trimmed.match(startRegex);

  if (match) {
    const prefix = match[1] || '';
    const rawNumberStr = match[2];
    const rest = match[5];

    if (/^\s*(?:°c|ºc|grados|min|minutos|hora|horas)\b/i.test(rest)) {
      return line;
    }

    const originalVal = fractionToDecimal(rawNumberStr);
    if (originalVal > 0) {
      const scaledVal = originalVal * factor;
      const formattedQty = formatScaledQuantity(scaledVal);

      let processedRest = rest;
      const parenMatch = rest.match(/\((\d+(?:[.,]\d+)?)\s*(g|gr|gramos|ml|cc)\)/i);
      if (parenMatch) {
        const parenVal = parseFloat(parenMatch[1].replace(',', '.'));
        if (parenVal > 0) {
          const scaledParen = formatScaledQuantity(parenVal * factor);
          processedRest = rest.replace(parenMatch[0], `(${scaledParen} ${parenMatch[2]})`);
        }
      }

      return `${prefix}${formattedQty}${processedRest}`;
    }
  }

  const internalRegex =
    /(\b(?:de|con|usar|agregar)\s+)((\d+\s+[1-9]\d*\/[1-9]\d*)|([1-9]\d*\/[1-9]\d*)|\d+(?:[.,]\d+)?)(\s+(?:limón|limones|naranja|naranjas|manzana|manzanas|huevos|yemas|claras|plátano|plátanos|banana|bananas)\b)/i;
  const intMatch = trimmed.match(internalRegex);
  if (intMatch) {
    const originalVal = fractionToDecimal(intMatch[2]);
    if (originalVal > 0) {
      const formattedQty = formatScaledQuantity(originalVal * factor);
      return trimmed.replace(intMatch[0], `${intMatch[1]}${formattedQty}${intMatch[5]}`);
    }
  }

  return line;
}

export function scaleIngredientsList(ingredients: string[] = [], factor = 1.0): string[] {
  if (!Array.isArray(ingredients)) return [];
  if (Math.abs(factor - 1.0) < 0.01) return ingredients;
  return ingredients.map((ing) => scaleIngredientLine(ing, factor));
}
