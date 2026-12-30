const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'si',
  'ref_src',
  'ref_url',
  'spm',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
  'vero_id',
  'yclid',
  'msclkid',
]);

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.startsWith('utm_') || TRACKING_PARAMS.has(lower);
}

/** Strips tracking query parameters from a single-line HTTP(S) URL. Returns null if not dirty. */
export function cleanTrackingUrl(text: string): string | null {
  const trimmed = text.trim();
  if (
    /\s/.test(trimmed) ||
    (!trimmed.startsWith('https://') && !trimmed.startsWith('http://'))
  )
    return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const keys = [...parsed.searchParams.keys()];
  let removed = false;
  for (const key of keys) {
    if (isTrackingParam(key)) {
      parsed.searchParams.delete(key);
      removed = true;
    }
  }
  return removed ? parsed.toString() : null;
}

/** Expands dynamic variables in a saved text snippet. */
export function expandSnippet(
  body: string,
  context: { now?: Date; clipboard?: string } = {},
): string {
  const now = context.now ?? new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' });
  const replacements: Record<string, string> = {
    '{date}': date,
    '{time}': time,
    '{datetime}': `${date} ${time}`,
    '{iso}': now.toISOString(),
    '{year}': String(now.getFullYear()),
    '{weekday}': weekday,
    '{clipboard}': context.clipboard ?? '',
  };
  return body.replace(
    /\{(date|time|datetime|iso|year|weekday|clipboard)\}/gi,
    (match) => replacements[match.toLowerCase()] ?? match,
  );
}

export interface QuickEvaluation {
  kind: 'math' | 'unit' | 'color' | 'url' | 'utility';
  title: string;
  subtitle: string;
  copyValue: string;
  swatch?: string;
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  return Number.isInteger(rounded)
    ? rounded.toLocaleString()
    : rounded.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

function plainNumber(value: number): string {
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  return String(rounded);
}

/** Safe recursive-descent arithmetic parser. Supports +, -, *, /, %, ^, unary minus, parentheses. */
export function evaluateMath(raw: string): number | null {
  const percentOf = raw
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:\.\d+)?)$/i);
  if (percentOf) {
    const result = (Number(percentOf[1]) / 100) * Number(percentOf[2]);
    return Number.isFinite(result) ? result : null;
  }
  const source = raw.replaceAll(',', '').trim();
  if (!source || !/[+\-*/%^()]/.test(source)) return null;
  if (!/^[\d.\s+\-*/%^()]+$/.test(source)) return null;

  let index = 0;
  const skip = () => {
    while (index < source.length && source[index] === ' ') index++;
  };
  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skip();
      const op = source[index];
      if (op !== '+' && op !== '-') break;
      index++;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skip();
      const op = source[index];
      if (op !== '*' && op !== '/' && op !== '%') break;
      index++;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? NaN : left / right;
      else left = right === 0 ? NaN : left % right;
    }
    return left;
  };
  const parsePower = (): number => {
    const base = parseUnary();
    skip();
    if (source[index] === '^') {
      index++;
      return Math.pow(base, parsePower());
    }
    return base;
  };
  const parseUnary = (): number => {
    skip();
    if (source[index] === '+') {
      index++;
      return parseUnary();
    }
    if (source[index] === '-') {
      index++;
      return -parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    skip();
    if (source[index] === '(') {
      index++;
      const value = parseExpr();
      skip();
      if (source[index] !== ')') return NaN;
      index++;
      return value;
    }
    const start = index;
    let dots = 0;
    while (
      index < source.length &&
      ((source[index] >= '0' && source[index] <= '9') || source[index] === '.')
    ) {
      if (source[index] === '.') dots++;
      index++;
    }
    if (index === start || dots > 1) return NaN;
    return Number(source.slice(start, index));
  };

  const result = parseExpr();
  skip();
  if (index !== source.length || !Number.isFinite(result)) return null;
  return result;
}

const UNIT_GROUPS: Record<string, Record<string, number>> = {
  length: {
    mm: 0.001,
    cm: 0.01,
    m: 1,
    km: 1000,
    in: 0.0254,
    ft: 0.3048,
    yd: 0.9144,
    mi: 1609.344,
  },
  mass: {
    mg: 0.001,
    g: 1,
    kg: 1000,
    oz: 28.349523125,
    lb: 453.59237,
    lbs: 453.59237,
  },
  data: {
    b: 1,
    kb: 1024,
    mb: 1024 ** 2,
    gb: 1024 ** 3,
    tb: 1024 ** 4,
  },
  time: {
    s: 1,
    sec: 1,
    min: 60,
    h: 3600,
    hr: 3600,
    d: 86400,
    day: 86400,
  },
};

function convertUnits(raw: string): QuickEvaluation | null {
  const match = raw
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in)\s+([a-z]+)$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  const from = match[2].toLowerCase();
  const to = match[3].toLowerCase();
  if (!Number.isFinite(amount) || from === to) return null;

  if (['c', 'f', 'k'].includes(from) && ['c', 'f', 'k'].includes(to)) {
    const celsius =
      from === 'c'
        ? amount
        : from === 'f'
          ? ((amount - 32) * 5) / 9
          : amount - 273.15;
    const out =
      to === 'c'
        ? celsius
        : to === 'f'
          ? (celsius * 9) / 5 + 32
          : celsius + 273.15;
    const label = `${formatNumber(out)} °${to.toUpperCase()}`;
    return {
      kind: 'unit',
      title: label,
      subtitle: `${formatNumber(amount)} °${from.toUpperCase()} → °${to.toUpperCase()} · Press Enter to copy`,
      copyValue: `${plainNumber(out)} ${to.toUpperCase()}`,
    };
  }

  for (const factors of Object.values(UNIT_GROUPS)) {
    if (from in factors && to in factors) {
      const out = (amount * factors[from]) / factors[to];
      return {
        kind: 'unit',
        title: `${formatNumber(out)} ${to}`,
        subtitle: `${formatNumber(amount)} ${from} → ${to} · Press Enter to copy`,
        copyValue: `${plainNumber(out)} ${to}`,
      };
    }
  }
  return null;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function evaluateColor(raw: string): QuickEvaluation | null {
  const trimmed = raw.trim();
  let r: number;
  let g: number;
  let b: number;
  const hexMatch = trimmed.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  const rgbMatch = trimmed.match(
    /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i,
  );
  if (hexMatch && trimmed.startsWith('#')) {
    const hex = hexMatch[1];
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : hex;
    r = parseInt(full.slice(0, 2), 16);
    g = parseInt(full.slice(2, 4), 16);
    b = parseInt(full.slice(4, 6), 16);
  } else if (rgbMatch) {
    r = Number(rgbMatch[1]);
    g = Number(rgbMatch[2]);
    b = Number(rgbMatch[3]);
    if (r > 255 || g > 255 || b > 255) return null;
  } else {
    return null;
  }
  const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  const [h, s, l] = rgbToHsl(r, g, b);
  return {
    kind: 'color',
    title: `${hex.toUpperCase()} · rgb(${r}, ${g}, ${b})`,
    subtitle: `hsl(${h}°, ${s}%, ${l}%) · Enter copies ${trimmed.startsWith('#') ? 'RGB' : 'HEX'}`,
    copyValue: trimmed.startsWith('#') ? `rgb(${r}, ${g}, ${b})` : hex,
    swatch: hex,
  };
}

export function evaluateQuickQuery(
  raw: string,
  now = new Date(),
): QuickEvaluation | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower === 'now' || lower === 'iso') {
    const iso = now.toISOString();
    return {
      kind: 'utility',
      title: iso,
      subtitle: 'Current UTC ISO timestamp · Press Enter to copy',
      copyValue: iso,
    };
  }
  if (lower === 'epoch' || lower === 'unix') {
    const sec = String(Math.floor(now.getTime() / 1000));
    return {
      kind: 'utility',
      title: sec,
      subtitle: 'Unix timestamp (seconds) · Press Enter to copy',
      copyValue: sec,
    };
  }
  if (lower === 'uuid') {
    const id =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
            b.toString(16).padStart(2, '0'),
          ).join('');
    return {
      kind: 'utility',
      title: id,
      subtitle: 'Fresh UUID v4 · Press Enter to copy',
      copyValue: id,
    };
  }

  const cleanedUrl = cleanTrackingUrl(trimmed);
  if (cleanedUrl) {
    return {
      kind: 'url',
      title: cleanedUrl,
      subtitle: 'Tracking parameters removed · Press Enter to copy clean URL',
      copyValue: cleanedUrl,
    };
  }

  const color = evaluateColor(trimmed);
  if (color) return color;

  const unit = convertUnits(trimmed);
  if (unit) return unit;

  const math = evaluateMath(trimmed);
  if (math !== null) {
    return {
      kind: 'math',
      title: `= ${formatNumber(math)}`,
      subtitle: `${trimmed} · Press Enter to copy result`,
      copyValue: plainNumber(math),
    };
  }

  return null;
}
