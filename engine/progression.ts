// Progression engine: rewrites each exercise's next target from what was logged.
// It follows the spec's adjustment table row by row (see RULES below).
import { nextLoad, prevLoad, roundDown, type Equipment, type Implement } from './plates.ts';
import type { Effort, Parsed } from './types.ts';

/** Rep targets have a range this many reps below the target (target 8 = range 6-8). Decision D2. */
export const REP_RANGE_WIDTH = 2;
/** Hold targets have a range from this share of the target up to the target. Decision D2. */
export const HOLD_RANGE_FLOOR = 0.8;
/** Seconds added per hold increment (spec: +2s). */
export const HOLD_STEP = 2;

export type Kind = 'reps' | 'hold' | 'load';

export interface Prescription {
  kind: Kind;
  sets: number;
  /** Reps per set (reps and load) or seconds per set (hold). */
  target: number;
  /** Bottom of the range. */
  low: number;
  /** Load work only: the top of the rep range. With big dumbbell jumps, reps climb to here before the load goes up. */
  high?: number;
  /** Load in the member's units (for "added": what's on the belt or vest). */
  load?: number;
  implement?: Implement;
  body?: 'upper' | 'lower';
  perSide?: boolean;
}

export interface LoggedSet {
  reps?: number | null;
  seconds?: number | null;
  load?: number | null;
  effort?: Effort | null;
}

export interface SessionLog {
  prescribed: Prescription;
  sets: LoggedSet[];
}

export type Action =
  | 'increase' | 'repeat' | 'decrease' | 'regress' | 'jump' | 'resume' | 'retest' | 'deload';

export interface Adjustment {
  next: Prescription;
  action: Action;
  /** Training numbers reached the pass standard: "Ready to test? Record your video". */
  readyToTest: boolean;
  /** No progress for 3 sessions: swap in a support skill or easier variation. */
  suggestSwap: boolean;
  reason: string;
}

/** The spec's adjustment table, in the order the engine checks it. Shown in the app and tested row by row. */
export const RULES: { when: string; then: string; action: Action }[] = [
  { when: '21+ days off', then: 'Retest before training it again', action: 'retest' },
  { when: '7+ days off', then: 'Resume at 90%', action: 'resume' },
  { when: 'Did clearly more than prescribed', then: 'Re-estimate max now; jump up to 2 increments', action: 'jump' },
  { when: 'Top of range on all sets, Easy or Right', then: 'Add one increment: load, +1 rep, or +2s hold', action: 'increase' },
  { when: 'Missed the bottom of range twice in a row', then: 'Drop one increment or regress the variation', action: 'decrease' },
  { when: 'Missed the bottom of range once', then: 'Repeat', action: 'repeat' },
  { when: 'In range, Hard', then: 'Repeat the same target', action: 'repeat' },
];

// ---------------------------------------------------------------------------
// Starting targets
// ---------------------------------------------------------------------------

export function epley1RM(weight: number, reps: number): number {
  return reps <= 1 ? weight : weight * (1 + reps / 30);
}

/** The load you could lift for `reps` reps, from an estimated 1RM (Epley turned around). */
export function loadForReps(oneRm: number, reps: number): number {
  return reps <= 1 ? oneRm : oneRm / (1 + reps / 30);
}

export function repsPrescription(maxReps: number, sets = 3): Prescription {
  const target = Math.max(1, Math.round(0.7 * maxReps));
  return { kind: 'reps', sets, target, low: Math.max(1, target - REP_RANGE_WIDTH) };
}

export function holdPrescription(maxHold: number): Prescription {
  const target = Math.max(3, Math.min(60, Math.round(0.6 * maxHold)));
  // 30-60 s of total holding per static
  const sets = Math.max(1, Math.min(5, Math.ceil(30 / target), Math.floor(60 / target)));
  return { kind: 'hold', sets, target, low: Math.max(1, Math.floor(target * HOLD_RANGE_FLOOR)) };
}

/**
 * Working sets for a load from a tested set (weight x reps), in a rep range.
 * The load is aimed at the middle of the range and rounded down to the equipment.
 */
export function loadPrescription(
  tested: { weight: number; reps: number },
  repRange: [number, number],
  implement: Implement,
  eq: Equipment,
  body: 'upper' | 'lower',
  sets = 3,
): Prescription {
  const [low, high] = repRange;
  const raw = loadForReps(epley1RM(tested.weight, tested.reps), (low + high) / 2);
  const loaded = roundDown(raw, implement, eq);
  return { kind: 'load', sets, target: low, low, high, load: loaded?.total ?? raw, implement, body };
}

// ---------------------------------------------------------------------------
// Reading a logged session
// ---------------------------------------------------------------------------

const value = (p: Prescription, s: LoggedSet) => (p.kind === 'hold' ? s.seconds ?? 0 : s.reps ?? 0);

/** A single number for "how well did that go", used for stall detection. */
export function performance(log: SessionLog): number {
  const p = log.prescribed;
  if (p.kind === 'load') {
    return Math.max(0, ...log.sets.map((s) => epley1RM(s.load ?? p.load ?? 0, s.reps ?? 0)));
  }
  return log.sets.reduce((sum, s) => sum + value(p, s), 0);
}

function missedBottom(log: SessionLog): boolean {
  const p = log.prescribed;
  if (log.sets.length < p.sets) return true;
  return log.sets.some((s) =>
    s.effort === 'failed' ||
    value(p, s) < p.low ||
    (p.kind === 'load' && p.load !== undefined && (s.load ?? p.load) < p.load));
}

function topOfRange(log: SessionLog): boolean {
  const p = log.prescribed;
  if (log.sets.length < p.sets) return false;
  return log.sets.every((s) =>
    value(p, s) >= p.target && (p.kind !== 'load' || p.load === undefined || (s.load ?? p.load) >= p.load));
}

const easyOrRight = (log: SessionLog) => log.sets.every((s) => !s.effort || s.effort === 'easy' || s.effort === 'right');

/** Decision D3: +3 reps, +25% hold, or +5% load at the target reps. */
function clearlyMore(log: SessionLog): boolean {
  const p = log.prescribed;
  if (!topOfRange(log)) return false;
  if (p.kind === 'reps') return log.sets.some((s) => (s.reps ?? 0) >= p.target + 3);
  if (p.kind === 'hold') return log.sets.some((s) => (s.seconds ?? 0) >= p.target * 1.25);
  return log.sets.some((s) =>
    ((s.reps ?? 0) >= p.target + 3) || (p.load !== undefined && p.load > 0 && (s.load ?? 0) >= p.load * 1.05));
}

/** Decision D4: none of the last 3 sessions beat the one before them. */
export function stalled(history: SessionLog[]): boolean {
  if (history.length < 4) return false;
  const base = performance(history[history.length - 4]!);
  return history.slice(-3).every((h) => performance(h) <= base);
}

// ---------------------------------------------------------------------------
// Increments
// ---------------------------------------------------------------------------

function withRange(p: Prescription, target: number): Prescription {
  if (p.kind === 'hold') return { ...p, target, low: Math.max(1, Math.floor(target * HOLD_RANGE_FLOOR)) };
  if (p.kind === 'reps') return { ...p, target, low: Math.max(1, target - REP_RANGE_WIDTH) };
  return { ...p, target };
}

function up(p: Prescription, eq: Equipment | undefined, steps: number): Prescription {
  if (p.kind === 'reps') return withRange(p, p.target + steps);
  if (p.kind === 'hold') return withRange(p, p.target + HOLD_STEP * steps);
  // Load work
  const high = p.high ?? p.target;
  if (!eq || !p.implement || p.implement === 'bodyweight' || p.load === undefined) {
    return { ...p, target: Math.min(high, p.target + steps) };
  }
  const nl = nextLoad(p.load, p.implement, eq, p.body ?? 'upper', steps);
  if (!nl) return { ...p, target: Math.min(high + 2, p.target + 1) }; // heaviest owned: more reps
  if (nl.bigJump && p.target < high) return { ...p, target: p.target + 1 }; // add reps first, then jump
  return { ...p, load: nl.total, target: p.low };
}

function down(p: Prescription, eq: Equipment | undefined): { next: Prescription; floor: boolean } {
  if (p.kind === 'reps') {
    if (p.target <= 1) return { next: p, floor: true };
    return { next: withRange(p, p.target - 1), floor: false };
  }
  if (p.kind === 'hold') {
    if (p.target <= HOLD_STEP + 1) return { next: p, floor: true };
    return { next: withRange(p, p.target - HOLD_STEP), floor: false };
  }
  if (!eq || !p.implement || p.load === undefined) return { next: p, floor: true };
  const lighter = prevLoad(p.load, p.implement, eq);
  if (lighter === null) return { next: p, floor: true };
  return { next: { ...p, load: lighter }, floor: false };
}

function scale(p: Prescription, share: number, eq?: Equipment): Prescription {
  if (p.kind === 'load' && p.load !== undefined && p.implement && eq) {
    const loaded = roundDown(p.load * share, p.implement, eq);
    return { ...p, load: loaded?.total ?? p.load };
  }
  if (p.kind === 'load') return p;
  return withRange(p, Math.max(1, Math.floor(p.target * share)));
}

// ---------------------------------------------------------------------------
// Pass standard check
// ---------------------------------------------------------------------------

/**
 * Do the logged sets meet a standard? Used for "Ready to test?".
 * Bodyweight ratios use the member's bodyweight in the same units as the loads.
 */
export function meetsStandard(sets: LoggedSet[], std: Parsed | null | undefined, bodyweight?: number): boolean {
  if (!std || sets.length === 0) return false;
  const needSets = std.sets ?? 1;
  const ok = sets.filter((s) => {
    if (std.reps !== undefined && (s.reps ?? 0) < std.reps) return false;
    if (std.seconds !== undefined && std.reps === undefined && (s.seconds ?? 0) < std.seconds) return false;
    if (std.load_bw !== undefined) {
      if (!bodyweight) return false;
      const need = std.load_bw * bodyweight;
      if ((s.load ?? 0) < need - 1e-9) return false;
    }
    return std.reps !== undefined || std.seconds !== undefined;
  });
  return ok.length >= needSets;
}

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

export interface AdjustInput {
  /** Every logged session of this exercise, oldest first. The last one is the one being adjusted from. */
  history: SessionLog[];
  /** Days since that last session, counted up to the next one. */
  daysOff?: number;
  equipment?: Equipment;
  /** The skill's pass standard (Tier I), for "Ready to test?". */
  passStandard?: Parsed | null;
  bodyweight?: number;
}

export function adjust(input: AdjustInput): Adjustment {
  const { history, equipment: eq } = input;
  const last = history[history.length - 1];
  if (!last) throw new Error('adjust() needs at least one logged session');
  const p = last.prescribed;
  const readyToTest = meetsStandard(last.sets, input.passStandard, input.bodyweight);
  const suggestSwap = stalled(history);
  const out = (next: Prescription, action: Action, reason: string): Adjustment =>
    ({ next, action, readyToTest, suggestSwap, reason });

  const days = input.daysOff ?? 0;
  if (days >= 21) return out(p, 'retest', '21+ days off: retest before training it again');
  if (days >= 7) return out(scale(p, 0.9, eq), 'resume', '7+ days off: resume at 90%');

  if (clearlyMore(last)) {
    // The logs beat the target by a clear margin: move up 2 increments at once
    return out(up(p, eq, 2), 'jump', 'Did clearly more than prescribed: jump up to 2 increments');
  }
  if (topOfRange(last) && easyOrRight(last)) {
    return out(up(p, eq, 1), 'increase', 'Top of range on all sets: add one increment');
  }
  if (missedBottom(last)) {
    const prev = history[history.length - 2];
    if (prev && missedBottom(prev)) {
      const d = down(p, eq);
      if (d.floor) return { ...out(p, 'regress', 'Missed twice at the easiest setting: switch to an easier variation'), suggestSwap: true };
      return out(d.next, 'decrease', 'Missed the bottom of range twice in a row: drop one increment');
    }
    return out(p, 'repeat', 'Missed the bottom of range once: repeat');
  }
  return out(p, 'repeat', 'In range: repeat the same target');
}

/** Deload: about 50% volume (sets halved, rounded up), same targets. Decision D5. */
export function deload(p: Prescription): Prescription {
  return { ...p, sets: Math.max(1, Math.ceil(p.sets / 2)) };
}

/** Every 5th training week, or 2+ exercises stalled this week. */
export function isDeloadWeek(trainingWeekNumber: number, stalledThisWeek: number): boolean {
  return (trainingWeekNumber > 0 && trainingWeekNumber % 5 === 0) || stalledThisWeek >= 2;
}
