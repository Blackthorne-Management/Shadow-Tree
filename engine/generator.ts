// Workout generator v1: a deterministic rules engine. Same inputs, same plan.
// It picks a split from the days per week, spreads weekly sets per muscle across
// the sessions, chooses exercises from the member's place on the tree, and fills
// in targets from the progression engine (or from the skill's standard).
import { MUSCLES, SLOT_ORDER, skillProfile, type Joint, type Muscle, type Slot } from './catalog.ts';
import { describeLoad, hasGear, roundDown, type Equipment } from './plates.ts';
import { deload, epley1RM, holdPrescription, loadForReps, repsPrescription, type Prescription } from './progression.ts';
import { goalPath, heldTiers, requirements } from './tree.ts';
import type { Edge, Sex, Skill, SkillState, Standard, Track } from './types.ts';

export type DayType = 'full_a' | 'full_b' | 'upper' | 'lower' | 'push' | 'pull' | 'legs' | 'skill_mobility';
export type SplitId = 'full' | 'ppl' | 'upper_lower' | 'full4' | 'ppl_full' | 'ul_ppl' | 'full3_skill2' | 'ppl2' | 'ul3';

/** Split by days per week (spec table). The first option is the default. */
export const SPLITS: Record<number, { id: SplitId; label: string; days: DayType[] }[]> = {
  1: [{ id: 'full', label: 'Full body', days: ['full_a'] }],
  2: [{ id: 'full', label: 'Full body A/B', days: ['full_a', 'full_b'] }],
  3: [
    { id: 'full', label: 'Full body A/B/A', days: ['full_a', 'full_b', 'full_a'] },
    { id: 'ppl', label: 'Push/Pull/Legs', days: ['push', 'pull', 'legs'] },
  ],
  4: [
    { id: 'upper_lower', label: 'Upper/Lower x2', days: ['upper', 'lower', 'upper', 'lower'] },
    { id: 'full4', label: 'Full body x4', days: ['full_a', 'full_b', 'full_a', 'full_b'] },
    { id: 'ppl_full', label: 'Push/Pull/Legs + Full', days: ['push', 'pull', 'legs', 'full_a'] },
  ],
  5: [
    { id: 'ul_ppl', label: 'Upper/Lower + Push/Pull/Legs', days: ['upper', 'lower', 'push', 'pull', 'legs'] },
    { id: 'full3_skill2', label: 'Full body x3 + 2 skill-and-mobility days', days: ['full_a', 'skill_mobility', 'full_b', 'skill_mobility', 'full_a'] },
  ],
  6: [
    { id: 'ppl2', label: 'Push/Pull/Legs x2', days: ['push', 'pull', 'legs', 'push', 'pull', 'legs'] },
    { id: 'ul3', label: 'Upper/Lower x3', days: ['upper', 'lower', 'upper', 'lower', 'upper', 'lower'] },
  ],
};

const PUSH: Muscle[] = ['chest', 'shoulders', 'triceps', 'side_delts'];
const PULL: Muscle[] = ['back', 'biceps', 'rear_delts'];
const LEGS: Muscle[] = ['quads', 'hamstrings', 'glutes', 'calves'];
export const DAY_MUSCLES: Record<DayType, Muscle[]> = {
  full_a: [...PUSH, ...PULL, ...LEGS, 'core'],
  full_b: [...PUSH, ...PULL, ...LEGS, 'core'],
  upper: [...PUSH, ...PULL, 'core'],
  lower: [...LEGS, 'core'],
  push: [...PUSH, 'core'],
  pull: [...PULL, 'core'],
  legs: [...LEGS, 'core'],
  skill_mobility: [],
};
const DAY_LABEL: Record<DayType, string> = {
  full_a: 'Full body A', full_b: 'Full body B', upper: 'Upper', lower: 'Lower', push: 'Push', pull: 'Pull',
  legs: 'Legs', skill_mobility: 'Skill and mobility',
};

/** Weekly hard sets per muscle, by track (spec "Tracks by sex"), at the default volume of 10. */
export const TRACK_VOLUME: Record<Track, Partial<Record<Muscle, number>>> = {
  shinobi: { chest: 10, back: 10, shoulders: 8, side_delts: 6, rear_delts: 4, biceps: 6, triceps: 6, quads: 10, hamstrings: 8, glutes: 8, calves: 4, core: 8 },
  katachi: { chest: 10, back: 10, shoulders: 8, side_delts: 6, rear_delts: 4, biceps: 6, triceps: 6, quads: 10, hamstrings: 8, glutes: 8, calves: 4, core: 8 },
  tsubasa: { chest: 14, back: 17, shoulders: 8, side_delts: 13, rear_delts: 6, biceps: 12, triceps: 12, quads: 11, hamstrings: 8, glutes: 6, calves: 4, core: 8 },
  momo: { chest: 6, back: 12, shoulders: 6, side_delts: 8, rear_delts: 4, biceps: 6, triceps: 6, quads: 12, hamstrings: 12, glutes: 17, calves: 4, core: 8 },
};

/** Working sets per session by length. Decision D8. */
export const SETS_PER_SESSION: Record<number, number> = { 30: 10, 45: 15, 60: 20, 75: 24 };

export interface Activity {
  /** "spin class", "zone 2 walk", ... */
  name: string;
  minutes: number;
  intensity: 'moderate' | 'vigorous';
}

export interface GeneratorInput {
  weekStart: string; // ISO date of Monday
  /** Training days, 0 = Monday ... 6 = Sunday. */
  days: number[];
  sessionMinutes: 30 | 45 | 60 | 75;
  split?: SplitId | 'auto';
  sex: Sex;
  track: Track;
  mode: 'hybrid' | 'calisthenics';
  equipment: Equipment;
  /** Bodyweight in the member's units (for bodyweight-ratio loads). */
  bodyweight?: number;
  goalSkills: string[];
  /** Flexibility focus skill ids, e.g. ["F9"] for the front split. */
  flexFocus?: string[];
  /** Katachi: muscles to prioritize. */
  priorityMuscles?: Muscle[];
  /** Weekly hard sets per muscle, 6-20 (default 10). */
  weeklySets?: number;
  activities?: Activity[];
  painFlags?: Joint[];
  /** Training week number since the member started (for every-5th-week deloads). */
  weekNumber?: number;
  /** How many exercises stalled last week (2+ means deload). */
  stalledLastWeek?: number;
  /** Weekly cardio target in moderate minutes (default 150; vigorous counts double). */
  cardioTarget?: number;
  /** The progression engine's latest prescription per skill. */
  prescriptions?: Record<string, Prescription>;
}

export interface Catalog {
  skills: Skill[];
  edges: Edge[];
  standards: Standard[];
}

export interface PlanItem {
  skillId: string;
  name: string;
  slot: Slot;
  /** work = volume on a skill you hold; practice = the next skill; maintain = a Mastered skill. */
  role: 'work' | 'practice' | 'maintain' | 'flex' | 'mobility' | 'cardio';
  prescription: Prescription;
  /** e.g. "3 x 8", "3 x 20s", "3 x 6 per side at 60 kg (20 + 10 each side)" */
  text: string;
  loadText?: string;
  restSec: number;
  onGoalPath: boolean;
  note?: string;
}

export interface PlanSession {
  day: number;
  type: DayType;
  label: string;
  minutes: number;
  warmup: string[];
  items: PlanItem[];
}

export interface Plan {
  weekStart: string;
  split: { id: SplitId; label: string };
  deload: boolean;
  sessions: PlanSession[];
  /** Optional 10-15 minute daily micro-session (handstand balance, flexibility goals). */
  micro: PlanItem[];
  cardio: { targetMinutes: number; loggedMinutes: number; remainingMinutes: number; suggestions: string[] };
  /** Planned hard sets per muscle this week. */
  volume: Record<Muscle, number>;
  warnings: string[];
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WARMUP = ['Wrist circles and rocks, 1 min', 'Shoulder circles and band pull-aparts, 2 min', 'Hip circles and deep squat, 2 min', 'Easy reps of the first exercise, 1-2 sets'];

interface Candidate {
  skill: Skill;
  slot: Slot;
  muscles: Muscle[];
  role: PlanItem['role'];
  onGoalPath: boolean;
  /** Lower sorts first. */
  rank: number;
}

/** Days apart, counting the wrap from Sunday to Monday. */
const gap = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));

/** Consecutive days that hit the same muscles (the 48-hour rule). Core is exempt. */
function conflicts(days: number[], types: DayType[]): number {
  let n = 0;
  for (let x = 0; x < days.length; x++) {
    for (let y = x + 1; y < days.length; y++) {
      if (gap(days[x]!, days[y]!) !== 1) continue;
      const a = DAY_MUSCLES[types[x]!].filter((m) => m !== 'core');
      if (a.some((m) => DAY_MUSCLES[types[y]!].includes(m))) n++;
    }
  }
  return n;
}

export function chooseSplit(days: number[], choice: SplitId | 'auto' = 'auto') {
  const n = Math.max(1, Math.min(6, days.length));
  const options = SPLITS[n]!;
  const sorted = [...days].sort((a, b) => a - b);
  if (choice !== 'auto') {
    const picked = options.find((o) => o.id === choice);
    if (picked) return { ...picked, conflicts: conflicts(sorted, picked.days) };
  }
  // Default first; switch to an alternative only if it breaks fewer 48-hour rules
  let best = { ...options[0]!, conflicts: conflicts(sorted, options[0]!.days) };
  for (const o of options.slice(1)) {
    const c = conflicts(sorted, o.days);
    if (c < best.conflicts) best = { ...o, conflicts: c };
  }
  return best;
}

/** Text like "3 x 8", "3 x 20s", "3 x 5 per side". */
export function prescriptionText(p: Prescription): string {
  const unit = p.kind === 'hold' ? 's' : '';
  return `${p.sets} x ${p.target}${unit}${p.perSide ? ' per side' : ''}`;
}

export function generatePlan(input: GeneratorInput, catalog: Catalog, states: SkillState[]): Plan {
  const warnings: string[] = [];
  const eq = input.equipment;
  const tiers = heldTiers(states);
  const statusOf = new Map(states.map((s) => [s.skill_id, s.status]));
  const pain = new Set(input.painFlags ?? []);
  const days = [...new Set(input.days)].sort((a, b) => a - b);

  // Goal paths: every unheld skill on the way, plus their support links
  const goalSet = new Set<string>();
  const supportSet = new Set<string>();
  for (const g of input.goalSkills.slice(0, 3)) {
    const { path, support } = goalPath(g, catalog.edges, tiers);
    path.forEach((s) => goalSet.add(s));
    support.forEach((s) => supportSet.add(s));
  }

  // What the member can train: not hidden by mode, gear owned, not painful (else its easier parent)
  const usable = (s: Skill) =>
    !(input.mode === 'calisthenics' && s.mode === 'FW') && hasGear(eq, s.equipment);
  const byId = new Map(catalog.skills.map((s) => [s.id, s]));
  const regressFor = (s: Skill): Skill | null => {
    for (const req of requirements(s.id, catalog.edges)) {
      for (const o of req.options) {
        const p = byId.get(o.skill);
        if (p && p.domain === s.domain && usable(p) && !skillProfile(p).joints.some((j) => pain.has(j))) return p;
      }
    }
    return null;
  };

  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  for (const s of catalog.skills) {
    if (!usable(s)) continue;
    const status = statusOf.get(s.id) ?? 'locked';
    const tier = tiers.get(s.id) ?? 0;
    let role: PlanItem['role'];
    let rank: number;
    if ((status === 'claimed' || status === 'passed' || status === 'dimmed') && tier < 3) {
      role = 'work'; rank = 100 - s.ring * 10; // the hardest skill you hold comes first
    } else if (status === 'available') {
      role = 'practice'; rank = 200 + s.ring * 10; // the easiest next skill comes first
    } else if (tier >= 3) {
      role = 'maintain'; rank = 300 - s.ring * 10 + (status === 'dimmed' ? -250 : 0); // dimmed: train it to clear the rust
    } else continue;
    let skill = s;
    let note: string | undefined;
    const prof = skillProfile(s);
    if (prof.joints.some((j) => pain.has(j))) {
      const r = regressFor(s);
      if (!r) continue;
      skill = r; note = `Easier version of ${s.name} while your ${prof.joints.filter((j) => pain.has(j)).join(', ').replace('_', ' ')} recovers`;
    }
    if (seen.has(skill.id)) continue;
    seen.add(skill.id);
    const onGoalPath = goalSet.has(s.id) || input.goalSkills.includes(s.id);
    if (onGoalPath) rank -= 1000;
    else if (supportSet.has(s.id)) rank -= 500;
    const p = skillProfile(skill);
    candidates.push({ skill, slot: p.slot, muscles: p.muscles, role: p.slot === 'flex' ? 'flex' : p.slot === 'mobility' ? 'mobility' : p.slot === 'cardio' ? 'cardio' : role, onGoalPath, rank });
    if (note) (candidates[candidates.length - 1] as Candidate & { note?: string }).note = note;
  }
  candidates.sort((a, b) => a.rank - b.rank || a.skill.ring - b.skill.ring || a.skill.id.localeCompare(b.skill.id, 'en', { numeric: true }));

  // Split and weekly volume
  const split = chooseSplit(days, input.split ?? 'auto');
  if (split.conflicts > 0) warnings.push('Some training days are back to back for the same muscles. Spread them out to keep 48 hours between hard sessions.');
  const deloadWeek = (input.weekNumber ?? 0) > 0 && (input.weekNumber! % 5 === 0) || (input.stalledLastWeek ?? 0) >= 2;
  const factor = Math.max(6, Math.min(20, input.weeklySets ?? 10)) / 10;
  const weekly: Record<Muscle, number> = Object.fromEntries(MUSCLES.map((m) => {
    let v = TRACK_VOLUME[input.track][m] ?? 6;
    if (input.track === 'katachi' && input.priorityMuscles?.includes(m)) v = 16;
    return [m, Math.round(v * factor)];
  })) as Record<Muscle, number>;
  const sessionsFor = (m: Muscle) => split.days.filter((d) => DAY_MUSCLES[d].includes(m)).length;

  const budget = SETS_PER_SESSION[input.sessionMinutes] ?? 20;
  const volume = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;

  const sessions: PlanSession[] = split.days.map((type, idx) => {
    const day = days[idx] ?? idx;
    // Full body B, and the second Upper (or Push, ...) of the week, take each slot's second choice where there is one
    const occurrence = split.days.slice(0, idx).filter((d) => d === type).length;
    const alt = type === 'full_b' || occurrence % 2 === 1 ? 1 : 0;
    const items: PlanItem[] = [];
    const used = new Set<string>();
    let setsLeft = budget;
    const rotate = <T,>(pool: T[]) => (alt && pool.length > 1 ? [pool[1]!, pool[0]!, ...pool.slice(2)] : pool);

    const add = (c: Candidate, sets: number, role = c.role) => {
      const presc = prescribe(c.skill, role, sets, input, catalog, tiers.get(c.skill.id) ?? 0);
      if (!presc) return 0;
      if (role !== 'flex' && role !== 'mobility') presc.p = { ...presc.p, sets: Math.min(presc.p.sets, sets) };
      used.add(c.skill.id);
      const note = (c as Candidate & { note?: string }).note ?? presc.note;
      items.push({
        skillId: c.skill.id, name: c.skill.name, slot: c.slot, role, prescription: presc.p,
        text: prescriptionText(presc.p) + (presc.loadText ? ` at ${presc.loadText}` : ''),
        loadText: presc.loadText, restSec: restFor(c.slot, presc.p), onGoalPath: c.onGoalPath, note,
      });
      return presc.p.sets;
    };

    // 1-2. Skill and balance work, then straight-arm statics: fresh, early, low fatigue
    const dayMuscles = DAY_MUSCLES[type];
    const fitsDay = (c: Candidate) => type === 'skill_mobility' || type.startsWith('full') ||
      c.muscles.some((m) => dayMuscles.includes(m));
    // Aesthetics tracks (Tsubasa, Momo) keep weekly skill practice but give the time to volume:
    // one skill-or-static item per session unless it's on a goal path
    const aesthetics = input.track === 'tsubasa' || input.track === 'momo';
    for (const slot of ['skill', 'static'] as const) {
      const pool = rotate(candidates.filter((c) => c.slot === slot && c.role !== 'practice' && fitsDay(c) && !used.has(c.skill.id)))
        .filter((c) => !aesthetics || c.onGoalPath || !items.some((it) => it.slot === 'skill' || it.slot === 'static'));
      const want = type === 'skill_mobility' ? 2 : 1;
      for (const c of pool.slice(0, want)) {
        const sets = Math.min(3, setsLeft);
        if (sets < 2) break;
        setsLeft -= add(c, sets);
      }
    }

    // Practice sets on the next skill along a goal path, while fresh
    const practice = candidates.find((c) => c.role === 'practice' && c.onGoalPath && c.slot !== 'flex' && c.slot !== 'mobility' && c.slot !== 'cardio' && fitsDay(c) && !used.has(c.skill.id));
    if (practice && setsLeft >= 2) setsLeft -= add(practice, 2, 'practice');

    // 3-5. Strength and accessories: each muscle's weekly target spread over its sessions,
    // scaled down evenly when it doesn't fit the session length
    if (type !== 'skill_mobility') {
      const done = (m: Muscle) => items.filter((it) => it.role !== 'practice' && skillProfile(byId.get(it.skillId)!).muscles[0] === m)
        .reduce((n, it) => n + it.prescription.sets, 0);
      const pools = new Map(dayMuscles.map((m) => [m, rotate(candidates.filter((c) => c.muscles[0] === m &&
        (c.slot === 'strength' || c.slot === 'accessory') && c.role !== 'practice'))]));
      const want = new Map(dayMuscles.filter((m) => pools.get(m)!.length > 0)
        .map((m) => [m, Math.max(0, Math.ceil(weekly[m] / Math.max(1, sessionsFor(m))) - done(m))]));
      const total = [...want.values()].reduce((a, b) => a + b, 0);
      if (total > setsLeft && total > 0) {
        const share = setsLeft / total;
        // Low-priority muscles drop out first, so the track's emphasis survives a short session
        for (const [m, v] of want) want.set(m, v * share >= 1.5 ? Math.max(2, Math.round(v * share)) : 0);
      }
      const order = [...want.keys()].sort((a, b) => weekly[b] - weekly[a]);
      for (const m of order) {
        let need = want.get(m)!;
        for (const c of pools.get(m)!) {
          if (need <= 0 || setsLeft < 2) break;
          if (used.has(c.skill.id)) continue;
          const sets = Math.min(4, Math.max(2, need), setsLeft);
          const got = add(c, sets); need -= got; setsLeft -= got;
        }
      }
    }

    // 6. Mobility and flexibility (not counted in the set budget)
    const focus = new Set([...(input.flexFocus ?? []), ...input.goalSkills.filter((g) => byId.get(g)?.domain === 'F')]);
    const flex = candidates.filter((c) => (c.slot === 'flex' || c.slot === 'mobility') && !used.has(c.skill.id))
      .sort((a, b) => Number(focus.has(b.skill.id) || b.onGoalPath) - Number(focus.has(a.skill.id) || a.onGoalPath));
    for (const c of flex.slice(0, type === 'skill_mobility' ? 4 : 2)) add(c, 2);

    items.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
    if (deloadWeek) for (const it of items) { it.prescription = deload(it.prescription); it.text = prescriptionText(it.prescription) + (it.loadText ? ` at ${it.loadText}` : ''); }
    for (const it of items) {
      if (it.role === 'flex' || it.role === 'mobility' || it.role === 'practice') continue;
      const m = skillProfile(byId.get(it.skillId)!).muscles[0];
      if (m) volume[m] += it.prescription.sets;
    }
    return { day, type, label: `${WEEKDAYS[day] ?? ''} · ${DAY_LABEL[type]}`, minutes: input.sessionMinutes, warmup: WARMUP, items };
  });

  // Daily micro-session: handstand balance and flexibility goals
  const micro: PlanItem[] = [];
  const balance = candidates.find((c) => c.skill.domain === 'H' && c.slot === 'skill' && c.role !== 'practice');
  const wantsBalance = input.track === 'shinobi' || input.goalSkills.some((g) => byId.get(g)?.domain === 'H');
  if (balance && wantsBalance) {
    const p = prescribe(balance.skill, 'work', 3, input, catalog, tiers.get(balance.skill.id) ?? 0);
    if (p) micro.push({ skillId: balance.skill.id, name: balance.skill.name, slot: 'skill', role: 'work', prescription: p.p, text: prescriptionText(p.p), restSec: 45, onGoalPath: balance.onGoalPath });
  }
  for (const id of input.flexFocus ?? []) {
    const s = byId.get(id);
    if (!s) continue;
    const p = prescribe(s, 'flex', 2, input, catalog, tiers.get(id) ?? 0);
    if (p) micro.push({ skillId: id, name: s.name, slot: 'flex', role: 'flex', prescription: p.p, text: prescriptionText(p.p), restSec: 15, onGoalPath: true });
  }

  // Cardio: weekly target in moderate minutes; vigorous counts double
  const target = input.cardioTarget ?? 150;
  const logged = (input.activities ?? []).reduce((n, a) => n + a.minutes * (a.intensity === 'vigorous' ? 2 : 1), 0);
  const remaining = Math.max(0, target - logged);
  const restDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !days.includes(d));
  const engine = candidates.filter((c) => c.slot === 'cardio').slice(0, 2).map((c) => c.skill.name);
  const suggestions: string[] = [];
  if (remaining > 0) {
    const slots = Math.max(1, Math.min(restDays.length || 3, Math.ceil(remaining / 30)));
    const each = Math.ceil(remaining / slots / 5) * 5;
    for (let k = 0; k < slots; k++) {
      const d = restDays[k];
      suggestions.push(`${d !== undefined ? WEEKDAYS[d] : 'Any day'}: ${each} min zone 2 (walk, bike, easy run)`);
    }
    if (engine.length) suggestions.push(`Benchmark to work toward: ${engine.join(', ')}`);
  }

  if (days.length === 0) warnings.push('Pick at least one training day.');
  if (input.mode === 'hybrid' && !eq.barbell) warnings.push('No barbell in your equipment, so barbell lifts are left out.');

  return {
    weekStart: input.weekStart,
    split: { id: split.id, label: split.label },
    deload: deloadWeek,
    sessions,
    micro,
    cardio: { targetMinutes: target, loggedMinutes: logged, remainingMinutes: remaining, suggestions },
    volume,
    warnings,
  };
}

function restFor(slot: Slot, p: Prescription): number {
  if (slot === 'flex' || slot === 'mobility') return 15;
  if (slot === 'skill' || slot === 'static') return 120;
  if (p.kind === 'load' && (p.target <= 6)) return 180;
  return slot === 'accessory' ? 60 : 120;
}

/**
 * Targets for one exercise: the progression engine's latest prescription if there is one,
 * otherwise a start from the standard the member has shown (decision D9):
 *  work / maintain: the standard of the tier they hold, at about 70% (reps) or 60% (holds)
 *  practice (not held yet): about 60% of the pass standard, 2 sets
 *  loads: estimated 1RM from the held standard (Epley), working weight for the track's rep range,
 *         rounded down to the equipment
 */
function prescribe(skill: Skill, role: PlanItem['role'], sets: number, input: GeneratorInput, catalog: Catalog, tier: number):
  { p: Prescription; loadText?: string; note?: string } | null {
  const prof = skillProfile(skill);
  const eq = input.equipment;
  const known = input.prescriptions?.[skill.id];
  const held = role !== 'practice' && tier >= 1;
  const stdTier = held ? Math.min(3, tier) : 1;
  const std = catalog.standards.find((s) => s.skill_id === skill.id && s.sex === input.sex && s.tier === stdTier)?.parsed ?? {};
  const perSide = !!std.per_side;
  const share = held ? 1 : 0.6;

  let p: Prescription;
  if (known) {
    return { p: { ...known, sets: role === 'practice' ? Math.min(known.sets, 2) : sets },
      loadText: known.load !== undefined && known.implement && known.implement !== 'bodyweight' ? describeLoad(known.load, known.implement, eq) : undefined };
  }
  if (role === 'flex' || role === 'mobility') {
    if (std.reps && !std.seconds) return { p: { kind: 'reps', sets: 2, target: std.reps, low: Math.max(1, std.reps - 2), perSide } };
    const secs = std.seconds ?? (std.minutes ? std.minutes * 60 : 30);
    return { p: { kind: 'hold', sets: 2, target: Math.min(60, Math.max(30, secs)), low: 20, perSide } };
  }
  if (skill.metric === 'time' || skill.metric === 'distance') {
    return { p: { kind: 'reps', sets: 1, target: 1, low: 1 }, note: 'Benchmark: report your result' };
  }
  if (prof.implement !== 'bodyweight' && (skill.metric === 'load' || std.load_bw !== undefined)) {
    const strength = !(input.track === 'tsubasa' || input.track === 'momo');
    const [low, high] = prof.body === 'lower' || prof.implement === 'barbell'
      ? (strength ? [5, 8] : [8, 12]) : (strength ? [6, 10] : [8, 12]);
    p = { kind: 'load', sets, target: low!, low: low!, high: high!, implement: prof.implement, body: prof.body, perSide };
    if (std.load_bw === undefined) return { p };
    if (!input.bodyweight) return { p, note: 'Log your bodyweight to get a load for this one' };
    // Load in the standard: a share of bodyweight, added on top for belts and vests
    const stdLoad = std.load_bw * input.bodyweight * share;
    const oneRm = epley1RM(stdLoad, std.reps ?? 1);
    let raw = loadForReps(oneRm, (low! + high!) / 2);
    if (prof.implement === 'dumbbell' && std.load_total) raw /= 2; // two dumbbells
    const loaded = roundDown(raw, prof.implement, eq);
    if (!loaded) return null;
    p.load = loaded.total;
    const perHand = !!std.load_per_hand || (prof.implement === 'dumbbell' && !!std.load_total);
    return { p, loadText: describeLoad(loaded.total, prof.implement, eq, { perHand }), note: loaded.aboveTarget ? 'Lightest you can load' : undefined };
  }
  if (skill.metric === 'hold' || (std.seconds !== undefined && std.reps === undefined)) {
    p = holdPrescription((std.seconds ?? 10) * (held ? 1 : 1));
    if (!held) p = { ...p, sets: 2 };
    return { p: { ...p, perSide } };
  }
  const reps = std.reps ?? 5;
  p = held ? repsPrescription(Math.max(1, reps), sets) : repsPrescription(Math.max(1, reps * share), 2);
  return { p: { ...p, perSide } };
}
