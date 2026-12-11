// Plate math: every prescribed weight is one the member's equipment can load.
// All weights here are in the member's own units (kg or lb).
import type { Units } from './types.ts';

export interface PlateStock {
  size: number;
  /** How many of this plate per side (pairs owned). */
  pairs: number;
}

export interface Equipment {
  units: Units;
  /** Gear the member has: bar, rings, parallettes, dip_station, bench, box, wall, squat_rack, ... */
  has: string[];
  barbell?: { bar: number; plates: PlateStock[] };
  /** Dumbbell sizes owned (each dumbbell). */
  dumbbells?: number[];
  kettlebells?: number[];
  /** Weighted vest settings, e.g. [5, 10, 15, 20]. */
  vest?: number[];
  /** A dip belt loads the barbell plates (or dumbbells/kettlebells hung on it). */
  dipBelt?: boolean;
}

export type Implement = 'barbell' | 'dumbbell' | 'kettlebell' | 'added' | 'bodyweight';

const KG_PER_LB = 0.45359237;
export const toKg = (v: number, units: Units) => (units === 'kg' ? v : v * KG_PER_LB);
export const fromKg = (kg: number, units: Units) => (units === 'kg' ? kg : kg / KG_PER_LB);

/** Integer arithmetic on weights avoids 0.1 + 0.2 style drift (handles 0.25 kg microplates). */
const SCALE = 1000;
const i = (v: number) => Math.round(v * SCALE);
const f = (v: number) => v / SCALE;

export function range(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (let v = i(min); v <= i(max); v += i(step)) out.push(f(v));
  return out;
}

/** Standard gym and home presets from the spec. */
export function presetEquipment(units: Units, preset: 'gym' | 'home' | 'bodyweight'): Equipment {
  const kg = units === 'kg';
  const gymPlates = kg ? [25, 20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5];
  if (preset === 'bodyweight') return { units, has: ['wall', 'bench'] };
  if (preset === 'home') {
    return {
      units,
      has: ['bar', 'rings', 'wall', 'bench', 'box', 'band', 'dowel', 'low_bar', 'dumbbell', 'kettlebell'],
      dumbbells: kg ? range(2, 24, 2) : range(5, 50, 5),
      kettlebells: kg ? range(8, 24, 4) : [18, 26, 35, 44, 53],
    };
  }
  return {
    units,
    has: ['bar', 'rings', 'parallettes', 'dip_station', 'bench', 'box', 'wall', 'squat_rack', 'barbell', 'dumbbell',
      'kettlebell', 'dip_belt', 'band', 'dowel', 'low_bar', 'ab_wheel', 'back_extension_bench', 'rower', 'jump_rope',
      'trap_bar', 'nordic_anchor'],
    barbell: { bar: kg ? 20 : 45, plates: gymPlates.map((size) => ({ size, pairs: size >= (kg ? 20 : 45) ? 4 : 2 })) },
    dumbbells: kg ? [...range(2, 10, 1), ...range(12, 50, 2)] : range(5, 120, 5),
    kettlebells: kg ? range(8, 32, 4) : [18, 26, 35, 44, 53, 62, 70],
    dipBelt: true,
  };
}

/** Does the member have this gear? Items like "dumbbell|kettlebell" need any one. */
export function hasGear(eq: Equipment, needs: string[]): boolean {
  const has = new Set(eq.has);
  if (eq.barbell) has.add('barbell');
  if (eq.dumbbells?.length) has.add('dumbbell');
  if (eq.kettlebells?.length) has.add('kettlebell');
  if (eq.vest?.length) has.add('weight_vest');
  if (eq.dipBelt) has.add('dip_belt');
  if (has.has('rings') || has.has('bar')) has.add('low_bar|rings'); // rings or a bar set low work as a low bar
  return needs.every((n) => has.has(n) || n.split('|').some((o) => has.has(o)));
}

// ---------------------------------------------------------------------------
// Barbell
// ---------------------------------------------------------------------------

/** Every per-side load the plates can make, with the fewest plates for each. */
function perSideOptions(plates: PlateStock[]): Map<number, number[]> {
  const best = new Map<number, number[]>([[0, []]]);
  const sorted = [...plates].filter((p) => p.pairs > 0 && p.size > 0).sort((a, b) => b.size - a.size);
  for (const p of sorted) {
    const entries = [...best.entries()];
    for (const [sum, stack] of entries) {
      for (let n = 1; n <= p.pairs; n++) {
        const s = sum + n * i(p.size);
        const st = [...stack, ...Array(n).fill(p.size)];
        const cur = best.get(s);
        if (!cur || st.length < cur.length) best.set(s, st);
      }
    }
  }
  return best;
}

export interface Loaded {
  /** The weight to use. */
  total: number;
  /** Plates on each side, heaviest first (barbell only). */
  perSide?: number[];
  /** True when the weight equals the target. */
  exact: boolean;
  /** True when nothing at or under the target can be loaded, so this is the lightest option. */
  aboveTarget: boolean;
}

/** Every total this barbell can make, lightest first. */
export function barbellTotals(eq: Equipment): number[] {
  if (!eq.barbell) return [];
  const bar = i(eq.barbell.bar);
  return [...perSideOptions(eq.barbell.plates).keys()].map((s) => f(bar + 2 * s)).sort((a, b) => a - b);
}

/** Round down to the heaviest barbell load at or under the target. */
export function loadBarbell(target: number, eq: Equipment): Loaded | null {
  if (!eq.barbell) return null;
  const bar = i(eq.barbell.bar);
  const options = perSideOptions(eq.barbell.plates);
  let pick: number | null = null;
  for (const s of options.keys()) {
    if (bar + 2 * s <= i(target) && (pick === null || s > pick)) pick = s;
  }
  const aboveTarget = pick === null;
  if (pick === null) pick = 0; // just the bar
  const total = f(bar + 2 * pick);
  return { total, perSide: options.get(pick)!, exact: i(total) === i(target), aboveTarget };
}

/** "20 + 10 + 2.5 each side", or "empty bar". */
export function formatPlates(perSide: number[] | undefined): string {
  if (!perSide || perSide.length === 0) return 'empty bar';
  return `${perSide.map(fmt).join(' + ')} each side`;
}

export function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}

/** The smallest barbell jump: two of the smallest plates. */
export function smallestBarbellJump(eq: Equipment): number | null {
  const sizes = eq.barbell?.plates.filter((p) => p.pairs > 0).map((p) => p.size) ?? [];
  return sizes.length ? 2 * Math.min(...sizes) : null;
}

// ---------------------------------------------------------------------------
// Any implement
// ---------------------------------------------------------------------------

/** Loads an implement can take, lightest first (for "added": what a belt or vest can add, starting at 0). */
export function loadOptions(implement: Implement, eq: Equipment): number[] {
  switch (implement) {
    case 'barbell':
      return barbellTotals(eq);
    case 'dumbbell':
      return [...(eq.dumbbells ?? [])].sort((a, b) => a - b);
    case 'kettlebell':
      return [...(eq.kettlebells ?? [])].sort((a, b) => a - b);
    case 'added': {
      const set = new Set<number>([0]);
      for (const v of eq.vest ?? []) set.add(i(v));
      if (eq.dipBelt) {
        // Any combination of single plates (not pairs) hung on the belt, or one dumbbell/kettlebell
        const singles: PlateStock[] = (eq.barbell?.plates ?? []).map((p) => ({ size: p.size, pairs: p.pairs * 2 }));
        for (const s of perSideOptions(singles).keys()) set.add(s);
        for (const v of [...(eq.dumbbells ?? []), ...(eq.kettlebells ?? [])]) set.add(i(v));
      }
      return [...set].map((v) => (v === 0 ? 0 : f(v))).sort((a, b) => a - b);
    }
    default:
      return [0];
  }
}

/** Round a target down to something the member can load. */
export function roundDown(target: number, implement: Implement, eq: Equipment): Loaded | null {
  if (implement === 'barbell') return loadBarbell(target, eq);
  const opts = loadOptions(implement, eq);
  if (opts.length === 0) return null;
  const under = opts.filter((v) => i(v) <= i(target));
  if (under.length === 0) return { total: opts[0]!, exact: false, aboveTarget: true };
  const total = under[under.length - 1]!;
  return { total, exact: i(total) === i(target), aboveTarget: false };
}

export interface NextLoad {
  total: number;
  /** The next size is more than 10% heavier: add reps first, then jump. */
  bigJump: boolean;
}

/**
 * The next heavier load.
 * Barbell, upper body: the next loadable weight (the smallest jump).
 * Barbell, lower body: the heaviest loadable weight up to +5 kg / +10 lb, at least the next one.
 * steps = 2 for a "did clearly more" jump.
 */
export function nextLoad(current: number, implement: Implement, eq: Equipment, body: 'upper' | 'lower', steps = 1): NextLoad | null {
  const opts = loadOptions(implement, eq).filter((v) => i(v) > i(current));
  if (opts.length === 0) return null;
  let total = opts[Math.min(steps, opts.length) - 1]!;
  if (implement === 'barbell' && body === 'lower') {
    const cap = (eq.units === 'kg' ? 5 : 10) * steps;
    const within = opts.filter((v) => i(v) <= i(current + cap));
    if (within.length) total = within[within.length - 1]!;
  }
  const bigJump = implement !== 'barbell' && implement !== 'added' && current > 0 && total > current * 1.1;
  return { total, bigJump };
}

/** The next lighter load, or null at the lightest. */
export function prevLoad(current: number, implement: Implement, eq: Equipment): number | null {
  const opts = loadOptions(implement, eq).filter((v) => i(v) < i(current));
  return opts.length ? opts[opts.length - 1]! : null;
}

/** Text for a load, e.g. "60 kg (20 + 10 each side)" or "+10 kg" or "2 x 12 kg". */
export function describeLoad(total: number, implement: Implement, eq: Equipment, opts: { perHand?: boolean } = {}): string {
  const u = eq.units;
  if (implement === 'barbell') return `${fmt(total)} ${u} (${formatPlates(loadBarbell(total, eq)?.perSide)})`;
  if (implement === 'added') return total === 0 ? 'bodyweight' : `+${fmt(total)} ${u}`;
  if (opts.perHand) return `2 x ${fmt(total)} ${u}`;
  return `${fmt(total)} ${u}`;
}
