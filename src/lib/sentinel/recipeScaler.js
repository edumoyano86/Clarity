/**
 * Sentinel Recipe Scaler & Cake Pan Converter Utility
 * Proporciona matemáticas de escalado por porciones y geometría de moldes
 * para adaptar cualquier receta de pastelería y repostería en tiempo real.
 */

// Moldes predefinidos estándar en repostería
export const PAN_PRESETS = [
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

/**
 * Calcula el área en cm² de un molde
 */
export function calculatePanArea(pan) {
  if (!pan) return 0;
  if (pan.type === 'round' || pan.diameter) {
    const d = parseFloat(pan.diameter) || 20;
    const r = d / 2;
    return Math.PI * r * r;
  }
  if (pan.type === 'rect' || (pan.width && pan.length)) {
    const w = parseFloat(pan.width) || 20;
    const l = parseFloat(pan.length) || 20;
    return w * l;
  }
  return 314.16; // default 20cm round
}

/**
 * Calcula el factor de escala entre molde original y molde destino
 */
export function calculatePanScaleFactor(originPan, destPan) {
  const areaOrigin = calculatePanArea(originPan);
  const areaDest = calculatePanArea(destPan);
  if (!areaOrigin || areaOrigin <= 0) return 1.0;
  const factor = areaDest / areaOrigin;
  return Math.round(factor * 100) / 100;
}

/**
 * Convierte texto de fracción (ej: "1/2", "3/4", "1 1/2") a decimal
 */
export function fractionToDecimal(str) {
  if (!str) return 0;
  const clean = str.trim().replace(',', '.');
  
  // Caso número mixto: "1 1/2" o "2 1/4"
  const mixedMatch = clean.match(/^(\d+)\s+([1-9]\d*)\/([1-9]\d*)$/);
  if (mixedMatch) {
    const whole = parseFloat(mixedMatch[1]);
    const num = parseFloat(mixedMatch[2]);
    const den = parseFloat(mixedMatch[3]);
    return whole + (num / den);
  }

  // Caso fracción simple: "1/2", "3/4"
  const fracMatch = clean.match(/^([1-9]\d*)\/([1-9]\d*)$/);
  if (fracMatch) {
    return parseFloat(fracMatch[1]) / parseFloat(fracMatch[2]);
  }

  // Caso decimal / entero
  const val = parseFloat(clean);
  return isNaN(val) ? 0 : val;
}

/**
 * Formatea un valor numérico escalado a texto limpio y amigable para cocina
 */
export function formatScaledQuantity(val) {
  if (val <= 0) return '0';

  // Si es un número grande (>= 10), redondear al entero más cercano
  if (val >= 10) {
    return Math.round(val).toString();
  }

  // Si está entre 1 y 10
  if (val >= 1) {
    const rounded = Math.round(val);
    if (Math.abs(val - rounded) < 0.12) {
      return rounded.toString();
    }
    const intPart = Math.floor(val);
    const fracPart = val - intPart;

    if (Math.abs(fracPart - 0.5) < 0.15) {
      return `${intPart} ½`;
    }
    if (Math.abs(fracPart - 0.25) < 0.12) {
      return `${intPart} ¼`;
    }
    if (Math.abs(fracPart - 0.75) < 0.12) {
      return `${intPart} ¾`;
    }
    if (Math.abs(fracPart - 0.33) < 0.12) {
      return `${intPart} ⅓`;
    }
    return val.toFixed(1).replace('.0', '');
  }

  // Si es menor que 1
  if (Math.abs(val - 0.5) < 0.12) return '½';
  if (Math.abs(val - 0.25) < 0.08) return '¼';
  if (Math.abs(val - 0.75) < 0.08) return '¾';
  if (Math.abs(val - 0.33) < 0.08) return '⅓';
  if (Math.abs(val - 0.66) < 0.08) return '⅔';

  return val.toFixed(1).replace('.0', '');
}

/**
 * Escala una línea individual de ingrediente según el factor dado
 * Preserva unidades, palabras y notas accesorias.
 */
export function scaleIngredientLine(line, factor) {
  if (!line || typeof line !== 'string') return '';
  if (!factor || Math.abs(factor - 1.0) < 0.01) return line;

  const trimmed = line.trim();

  // 1. Detectar patrón al inicio: [Bullet opcional] + [Cantidad (mixta, fracción, decimal, entera)]
  // Ejemplos: "250 g de harina", "1 1/2 taza de azúcar", "1/2 cdta de sal", "3 huevos"
  const startRegex = /^([\s\-•*]*)((\d+\s+[1-9]\d*\/[1-9]\d*)|([1-9]\d*\/[1-9]\d*)|\d+(?:[\.,]\d+)?)(.*)$/i;
  const match = trimmed.match(startRegex);

  if (match) {
    const prefix = match[1] || '';
    const rawNumberStr = match[2];
    const rest = match[5];

    // Ignorar si lo que sigue es una indicación que no es ingrediente (ej: "180ºC", "1 hora")
    if (/^\s*(?:°c|ºc|grados|min|minutos|hora|horas)\b/i.test(rest)) {
      return line;
    }

    const originalVal = fractionToDecimal(rawNumberStr);
    if (originalVal > 0) {
      const scaledVal = originalVal * factor;
      const formattedQty = formatScaledQuantity(scaledVal);
      
      // Si también hay un peso en paréntesis (ej: "1 taza de nueces (120 g)")
      let processedRest = rest;
      const parenMatch = rest.match(/\((\d+(?:[\.,]\d+)?)\s*(g|gr|gramos|ml|cc)\)/i);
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

  // 2. Si no empezó con número, buscar patrón interno tipo "Ralladura de 1 limón" o "Jugo de 2 naranjas"
  const internalRegex = /(\b(?:de|con|usar|agregar)\s+)((\d+\s+[1-9]\d*\/[1-9]\d*)|([1-9]\d*\/[1-9]\d*)|\d+(?:[\.,]\d+)?)(\s+(?:limón|limones|naranja|naranjas|manzana|manzanas|huevos|yemas|claras|plátano|plátanos|banana|bananas)\b)/i;
  const intMatch = trimmed.match(internalRegex);
  if (intMatch) {
    const rawNum = intMatch[2];
    const originalVal = fractionToDecimal(rawNum);
    if (originalVal > 0) {
      const scaledVal = originalVal * factor;
      const formattedQty = formatScaledQuantity(scaledVal);
      return trimmed.replace(intMatch[0], `${intMatch[1]}${formattedQty}${intMatch[5]}`);
    }
  }

  return line;
}

/**
 * Escala un array completo de ingredientes
 */
export function scaleIngredientsList(ingredients = [], factor = 1.0) {
  if (!Array.isArray(ingredients)) return [];
  if (Math.abs(factor - 1.0) < 0.01) return ingredients;
  return ingredients.map(ing => scaleIngredientLine(ing, factor));
}

