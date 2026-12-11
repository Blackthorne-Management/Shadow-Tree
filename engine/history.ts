// Turns logged sets into the next prescription per skill (the progression
// engine applied to each skill's history), and builds the generator's input
// from a member's profile. Shared by the app and the plan Edge Function.
import type { Muscle, Joint } from './catalog.ts';
import { skillProfile } from './catalog.ts';
import type { Activity, GeneratorInput, SplitId } from './generator.ts';
import { fromKg, presetEquipment, type Equipment } from './plates.ts';
import { adjust, isDeloadWeek, type Adjustment, type Kind, type LoggedSet, type Prescription, type SessionLog } from './progression.ts';
import type { Effort, Sex, Skill, Standard, Track, Units } from './types.ts';

/** A logged set as stored in tree.workout_sets (loads in kg), with its session's date. */
export interface SetRow {
  session_id: string;
  local_date: string; // YYYY-MM-DD
  skill_id: string | null;
  set_no: number;
  reps: number | null;
  seconds: number | null;
  load_kg: number | null;
  effort: Effort | null;
  prescribed: Prescription | null; // stored in the member's units
}

export interface PlanSettings {
  days?: number[];
  sessionMinutes?: 30 | 45 | 60 | 75;
  split?: SplitId | 'auto';
  flexFocus?: string[];
  weeklySets?: number;
  painFlags?: Joint[];
  cardioTarget?: number;
  priorityMuscles?: Muscle[];
  /** First Monday the member trained with Tree, for deload weeks. */
  startedOn?: string;
}

export interface ProfileRow {
  sex: Sex | null;
  track: Track | null;
  mode: 'hybrid' | 'calisthenics';
  units: Units;
  equipment: Partial<Equipment> | null;
  goal_skills: string[];
  plan_settings: PlanSettings | null;
}

export const DEFAULT_SETTINGS: Required<Omit<PlanSettings, 'startedOn' | 'priorityMuscles'>> = {
  days: [0, 2, 4],
  sessionMinutes: 60,
  split: 'auto',
  flexFocus: [],
  weeklySets: 10,
  painFlags: [],
  cardioTarget: 150,
};

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Monday of the week containing this date (YYYY-MM-DD). */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

/** The prescription a set row was logged against, or a guess from the set itself. */
function kindFor(skill: Skill | undefined, row: SetRow): Kind {
  if (row.prescribed?.kind) return row.prescribed.kind;
  if (row.load_kg !== null && row.load_kg !== undefined && skill && skillProfile(skill).implement !== 'bodyweight') return 'load';
  return row.seconds !== null && row.reps === null ? 'hold' : 'reps';
}

export interface ProgressionState {
  prescriptions: Record<string, Prescription>;
  adjustments: Record<string, Adjustment>;
  readyToTest: string[];
  stalledLastWeek: number;
}

/**
 * Run the progression engine over every skill's logged history.
 * Loads are converted from kg to the member's units, because plate math runs in those units.
 */
export function progressionState(
  rows: SetRow[], skills: Skill[], standards: Standard[], sex: Sex, units: Units, equipment: Equipment,
  today: string, bodyweightKg?: number,
): ProgressionState {
  const byId = new Map(skills.map((s) => [s.id, s]));
  const bySkill = new Map<string, Map<string, { date: string; rows: SetRow[] }>>();
  for (const r of rows) {
    if (!r.skill_id) continue;
    if (r.reps === null && r.seconds === null && r.load_kg === null) continue; // not logged
    const sessions = bySkill.get(r.skill_id) ?? new Map();
    const s = sessions.get(r.session_id) ?? { date: r.local_date, rows: [] };
    s.rows.push(r);
    sessions.set(r.session_id, s);
    bySkill.set(r.skill_id, sessions);
  }
  const out: ProgressionState = { prescriptions: {}, adjustments: {}, readyToTest: [], stalledLastWeek: 0 };
  const lastWeek = mondayOf(today);
  for (const [skillId, sessions] of bySkill) {
    const skill = byId.get(skillId);
    const ordered = [...sessions.values()].sort((a, b) => a.date.localeCompare(b.date));
    const history: SessionLog[] = ordered.map((s) => {
      const rowsSorted = [...s.rows].sort((a, b) => a.set_no - b.set_no);
      const first = rowsSorted[0]!;
      const kind = kindFor(skill, first);
      const sets: LoggedSet[] = rowsSorted.map((r) => ({
        reps: r.reps, seconds: r.seconds, effort: r.effort,
        load: r.load_kg === null ? null : Math.round(fromKg(r.load_kg, units) * 100) / 100,
      }));
      const prescribed: Prescription = first.prescribed ?? {
        kind, sets: sets.length,
        target: Math.max(1, ...sets.map((x) => (kind === 'hold' ? x.seconds ?? 0 : x.reps ?? 0))),
        low: 1,
        load: kind === 'load' ? sets[0]?.load ?? undefined : undefined,
        implement: skill ? skillProfile(skill).implement : undefined,
        body: skill ? skillProfile(skill).body : undefined,
      };
      return { prescribed, sets };
    });
    const last = ordered[ordered.length - 1]!;
    const pass = standards.find((s) => s.skill_id === skillId && s.sex === sex && s.tier === 1)?.parsed;
    const a = adjust({
      history, daysOff: daysBetween(last.date, today), equipment, passStandard: pass,
      bodyweight: bodyweightKg ? fromKg(bodyweightKg, units) : undefined,
    });
    out.adjustments[skillId] = a;
    out.prescriptions[skillId] = a.next;
    if (a.readyToTest) out.readyToTest.push(skillId);
    if (a.suggestSwap && last.date >= daysAgo(lastWeek, 7) && last.date < lastWeek) out.stalledLastWeek++;
  }
  return out;
}

function daysAgo(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** The member's equipment, filled in from the preset that matches what they said they have. */
export function equipmentFor(profile: ProfileRow): Equipment {
  const stored = profile.equipment ?? {};
  const preset = (stored as { preset?: 'gym' | 'home' | 'bodyweight' }).preset ?? 'gym';
  const base = presetEquipment(profile.units, preset);
  return { ...base, ...stored, units: profile.units, has: stored.has ?? base.has } as Equipment;
}

/** Everything the generator needs, from the stored profile and the logs. */
export function generatorInput(args: {
  profile: ProfileRow;
  weekStart: string;
  today: string;
  bodyweightKg?: number;
  activities?: Activity[];
  progression?: ProgressionState;
}): GeneratorInput {
  const { profile } = args;
  const s = { ...DEFAULT_SETTINGS, ...(profile.plan_settings ?? {}) };
  const weekNumber = s.startedOn ? Math.floor(daysBetween(mondayOf(s.startedOn), args.weekStart) / 7) + 1 : 1;
  const sex = profile.sex ?? 'male';
  return {
    weekStart: args.weekStart,
    days: s.days,
    sessionMinutes: s.sessionMinutes,
    split: s.split,
    sex,
    track: profile.track ?? 'shinobi',
    mode: profile.mode,
    equipment: equipmentFor(profile),
    bodyweight: args.bodyweightKg ? Math.round(fromKg(args.bodyweightKg, profile.units) * 10) / 10 : undefined,
    goalSkills: profile.goal_skills ?? [],
    flexFocus: s.flexFocus,
    priorityMuscles: profile.plan_settings?.priorityMuscles,
    weeklySets: s.weeklySets,
    activities: args.activities ?? [],
    painFlags: s.painFlags,
    weekNumber,
    stalledLastWeek: args.progression?.stalledLastWeek ?? 0,
    cardioTarget: s.cardioTarget,
    prescriptions: args.progression?.prescriptions,
  };
}

export const deloadThisWeek = (input: GeneratorInput) => isDeloadWeek(input.weekNumber ?? 0, input.stalledLastWeek ?? 0);

/** What unit a benchmark is reported in, for the report form. */
export function benchmarkUnit(skillId: string, standards: Standard[]): 'seconds' | 'minutes' | 'reps' | 'done' {
  if (skillId === 'E6') return 'done';
  const p = standards.find((s) => s.skill_id === skillId && s.tier === 1)?.parsed;
  if (p?.time_s !== undefined) return 'seconds';
  if (p?.minutes !== undefined) return 'minutes';
  return 'reps';
}
