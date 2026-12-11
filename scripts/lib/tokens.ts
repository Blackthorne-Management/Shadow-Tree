// Turns a standard written in plain text ("3x15 per side at 25% BW") into
// numbered tokens, and computes the Tier II midpoint between two standards.

export type Field =
  | 'time_s' // a clock time like 8:00 (lower is better)
  | 'sets'
  | 'reps'
  | 'seconds'
  | 'minutes'
  | 'load_bw' // load as a fraction of bodyweight (0.25 = 25% BW, 1.5 = 1.5x BW)
  | 'height_ratio' // multiple of your height (broad jump)
  | 'grip_ratio' // multiple of shoulder width
  | 'cm'
  | 'deg'
  | 'meters';

export interface Token {
  field: Field;
  value: number;
  start: number;
  end: number;
  /** How the number was written, so it can be written back the same way. */
  style: 'clock' | 'x_bw' | 'pct_bw' | 'plain';
  added?: boolean; // "+25% BW": added to bodyweight
}

export interface Parsed {
  sets?: number;
  reps?: number;
  seconds?: number;
  minutes?: number;
  time_s?: number;
  load_bw?: number;
  load_added?: boolean;
  load_total?: boolean; // "25% BW total"
  load_per_hand?: boolean;
  height_ratio?: number;
  grip_ratio?: number;
  cm?: number;
  deg?: number;
  meters?: number;
  per_side?: boolean;
}

interface Rule {
  re: RegExp;
  make: (m: RegExpExecArray) => Omit<Token, 'start' | 'end'>[];
}

// Order matters: earlier rules claim their text first.
const RULES: Rule[] = [
  { re: /\b(\d{1,2}):(\d{2})\b/g, make: (m) => [{ field: 'time_s', value: +m[1]! * 60 + +m[2]!, style: 'clock' }] },
  {
    // "3x15", "3x30s"
    re: /\b(\d+)x(\d+)(s)?\b/g,
    make: (m) => [
      { field: 'sets', value: +m[1]!, style: 'plain' },
      { field: m[3] ? 'seconds' : 'reps', value: +m[2]!, style: 'plain' },
    ],
  },
  { re: /(\+)?(\d+(?:\.\d+)?)x BW\b/g, make: (m) => [{ field: 'load_bw', value: +m[2]!, style: 'x_bw', added: !!m[1] }] },
  { re: /(\+)?(\d+(?:\.\d+)?)% BW\b/g, make: (m) => [{ field: 'load_bw', value: +m[2]! / 100, style: 'pct_bw', added: !!m[1] }] },
  { re: /\bat bodyweight\b/g, make: () => [{ field: 'load_bw', value: 0, style: 'pct_bw' }] },
  { re: /(\d+(?:\.\d+)?)x your height/g, make: (m) => [{ field: 'height_ratio', value: +m[1]!, style: 'plain' }] },
  { re: /(\d+(?:\.\d+)?)x shoulder width/g, make: (m) => [{ field: 'grip_ratio', value: +m[1]!, style: 'plain' }] },
  { re: /\b(\d+) cm\b/g, make: (m) => [{ field: 'cm', value: +m[1]!, style: 'plain' }] },
  { re: /\b(\d+)°/g, make: (m) => [{ field: 'deg', value: +m[1]!, style: 'plain' }] },
  { re: /\b(\d+) m\b/g, make: (m) => [{ field: 'meters', value: +m[1]!, style: 'plain' }] },
  { re: /\b(\d+(?:\.\d+)?) min\b/g, make: (m) => [{ field: 'minutes', value: +m[1]!, style: 'plain' }] },
  { re: /\b(\d+)s\b/g, make: (m) => [{ field: 'seconds', value: +m[1]!, style: 'plain' }] },
  { re: /\b(\d+)\b/g, make: (m) => [{ field: 'reps', value: +m[1]!, style: 'plain' }] },
];

export function tokenize(text: string): Token[] {
  const taken: boolean[] = new Array(text.length).fill(false);
  const out: Token[] = [];
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(text))) {
      const start = m.index;
      const end = start + m[0].length;
      if (taken.slice(start, end).some(Boolean)) continue;
      for (let i = start; i < end; i++) taken[i] = true;
      const made = rule.make(m);
      if (made.length === 1) {
        out.push({ ...made[0]!, start, end });
      } else {
        // "3x15": split the span so each number can be rewritten on its own.
        const x = m[0].indexOf('x');
        out.push({ ...made[0]!, start, end: start + x });
        out.push({ ...made[1]!, start: start + x + 1, end: m[3] ? end - 1 : end });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export function parseStandard(text: string): Parsed {
  const p: Parsed = {};
  for (const t of tokenize(text)) {
    if (t.field === 'load_bw') {
      p.load_bw ??= t.value;
      if (t.added) p.load_added = true;
    } else if (p[t.field] === undefined) {
      (p as Record<string, number>)[t.field] = t.value;
    }
  }
  if (/per side/.test(text)) p.per_side = true;
  if (/% BW total|x BW total/.test(text)) p.load_total = true;
  if (/per hand/.test(text)) p.load_per_hand = true;
  return p;
}

const round = (v: number, step: number, mode: 'floor' | 'round' = 'round') =>
  +((mode === 'floor' ? Math.floor(v / step + 1e-9) : Math.round(v / step + 1e-9)) * step).toFixed(4);

function fmtNum(v: number): string {
  return String(+v.toFixed(3));
}

export function formatToken(t: Token, value: number): string {
  switch (t.style) {
    case 'clock': {
      const m = Math.floor(value / 60);
      const s = Math.round(value - m * 60);
      return `${m}:${String(s).padStart(2, '0')}`;
    }
    case 'x_bw':
      return `${t.added ? '+' : ''}${Number.isInteger(value) ? value.toFixed(1) : fmtNum(value)}x BW`;
    case 'pct_bw':
      return `${t.added ? '+' : ''}${fmtNum(value * 100)}% BW`;
    default:
      return fmtNum(value);
  }
}

/** Replace token values inside a text, keeping all other words. */
export function rewrite(text: string, tokens: Token[], values: (number | string)[]): string {
  let out = text;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]!;
    const v = values[i]!;
    const original = text.slice(t.start, t.end);
    let replacement: string;
    if (typeof v === 'string') replacement = v;
    else if (t.style === 'plain') replacement = original.replace(/\d+(\.\d+)?/, formatToken(t, v)); // keeps "cm", "s", "m"…
    else if (t.style === 'pct_bw' && t.value === 0 && v === 0) replacement = original; // "at bodyweight"
    else if (t.style === 'pct_bw' && t.value === 0) replacement = `at ${formatToken(t, v)}`;
    else replacement = formatToken(t, v);
    out = out.slice(0, t.start) + replacement + out.slice(t.end);
  }
  return out;
}

function midpoint(field: Field, a: number, b: number): number {
  const mid = (a + b) / 2;
  switch (field) {
    case 'reps':
      return Math.floor(mid);
    case 'seconds':
      return mid >= 10 ? round(mid, 5, 'floor') : Math.floor(mid);
    case 'time_s':
      return round(mid, 5);
    case 'load_bw':
      return round(mid, 0.025, 'floor');
    case 'height_ratio':
    case 'grip_ratio':
      return round(mid, 0.05);
    case 'minutes':
      return round(mid, 0.5, 'floor');
    case 'meters':
      return Math.floor(mid);
    default:
      return Math.round(mid);
  }
}

// Words allowed to appear in Mastered but not in Pass without changing what
// the standard means (they describe sets, sides, units).
const NEUTRAL_WORDS = new Set(['x', 's', 'reps', 'rep', 'per', 'side', 'at', 'bw', 'total', 'hold', 'holding', 'cm', 'm', 'min', 'of', 'lowers', 'both', 'sides', 'hand']);

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/\d+(\.\d+)?/g, ' ')
      .split(/[^a-z]+/)
      .filter(Boolean),
  );
}

export interface TierTwo {
  text: string | null;
  reason?: string;
}

/**
 * Tier II = the Mastered standard, with every number moved halfway back toward
 * the Pass standard (rounded down toward easier). Set counts stay as in Mastered.
 * If Mastered describes something Pass does not (a new position, a load that
 * Pass doesn't have), there is no clean midpoint and it is flagged for a human.
 */
export function tierTwo(pass: string, mastered: string): TierTwo {
  const pw = words(pass);
  const extra = [...words(mastered)].filter((w) => !pw.has(w) && !NEUTRAL_WORDS.has(w));
  if (extra.length) return { text: null, reason: `Mastered adds a condition Pass doesn't have ("${extra.join(' ')}")` };
  const pt = tokenize(pass);
  const mt = tokenize(mastered);
  if (!mt.some((t) => t.field !== 'sets')) return { text: null, reason: 'Mastered has no number to take a midpoint of' };
  const seen: Partial<Record<Field, number>> = {};
  const values: (number | string)[] = [];
  for (const t of mt) {
    const idx = seen[t.field] ?? 0;
    seen[t.field] = idx + 1;
    if (t.field === 'sets') {
      values.push(t.value);
      continue;
    }
    const match = pt.filter((p) => p.field === t.field)[idx];
    if (!match && t.field === 'minutes') {
      // "30s" → "2 min": compare in seconds
      const secs = pt.find((p) => p.field === 'seconds');
      if (secs) {
        values.push(`${midpoint('seconds', secs.value, t.value * 60)}s`);
        continue;
      }
    }
    if (!match) return { text: null, reason: `Pass has no "${t.field}" value to compare with Mastered` };
    values.push(midpoint(t.field, match.value, t.value));
  }
  // If only the set count differs (8 reps → 3x8), step the sets instead: 2x8.
  const same = mt.every((t, i) => t.field === 'sets' || values[i] === t.value);
  if (same) {
    const setsIdx = mt.findIndex((t) => t.field === 'sets');
    const passSets = pt.find((t) => t.field === 'sets')?.value ?? 1;
    if (setsIdx < 0 || mt[setsIdx]!.value - passSets < 2) return { text: null, reason: 'No room between Pass and Mastered for a midpoint' };
    values[setsIdx] = Math.floor((passSets + mt[setsIdx]!.value) / 2);
  }
  return { text: rewrite(mastered, mt, values) };
}

/** Scale every bodyweight load in a text by a factor, rounded to the nearest 2.5% BW. */
export function scaleLoads(text: string, factor: number): string {
  const toks = tokenize(text);
  const values = toks.map((t) => (t.field === 'load_bw' ? round(t.value * factor, 0.025) : t.value));
  return rewrite(text, toks, values);
}
