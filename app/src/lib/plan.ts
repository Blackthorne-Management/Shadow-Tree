// This week's plan: read the saved one, or ask the generate-plan Edge Function,
// or (if that's unreachable) build it on the phone with the same engine. Decision D20.
import type { Catalog, Plan } from '../../../engine/generator.ts';
import { generatePlan } from '../../../engine/generator.ts';
import { generatorInput, mondayOf, progressionState, type SetRow } from '../../../engine/history.ts';
import type { SkillState } from '../../../engine/types.ts';
import type { Profile } from './auth';
import { todayIn } from './dates';
import { supabase } from './supabase';
import { fetchAll } from './fetchAll';

export interface PlanResult { plan: Plan; readyToTest: string[]; source: 'saved' | 'server' | 'phone' }

export async function loadSetRows(sinceDays = 56): Promise<SetRow[]> {
  const since = new Date(Date.now() - sinceDays * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await fetchAll<Record<string, unknown>>(() => supabase.from('workout_sets')
    .select('id, session_id, skill_id, set_no, reps, seconds, load_kg, effort, prescribed, workout_sessions!inner(local_date)')
    .gte('workout_sessions.local_date', since).order('id'));
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...(r as unknown as SetRow),
    load_kg: r.load_kg === null ? null : Number(r.load_kg),
    local_date: (r.workout_sessions as { local_date: string }).local_date,
  }));
}

export async function latestBodyweightKg(): Promise<number | undefined> {
  const { data } = await supabase.from('bodyweight_log').select('weight_kg').order('logged_on', { ascending: false }).limit(1);
  return data?.[0]?.weight_kg ? Number(data[0].weight_kg) : undefined;
}

export async function buildOnPhone(profile: Profile, catalog: Catalog, weekStart: string): Promise<PlanResult> {
  const today = todayIn(profile.timezone);
  const [tree, rows, bw, acts] = await Promise.all([
    supabase.rpc('my_skill_tree'),
    loadSetRows(),
    latestBodyweightKg(),
    supabase.from('workout_sessions').select('kind, activity, minutes, intensity').gte('local_date', weekStart).in('kind', ['cardio', 'class']),
  ]);
  if (tree.error) throw tree.error;
  const base = generatorInput({ profile, weekStart, today, bodyweightKg: bw });
  const progression = progressionState(rows, catalog.skills, catalog.standards, base.sex, profile.units, base.equipment, today, bw);
  const activities = (acts.data ?? []).filter((a) => a.minutes).map((a) => ({ name: a.activity ?? a.kind, minutes: a.minutes as number, intensity: (a.intensity ?? 'moderate') as 'moderate' | 'vigorous' }));
  const input = generatorInput({ profile, weekStart, today, bodyweightKg: bw, activities, progression });
  const plan = generatePlan(input, catalog, tree.data as SkillState[]);
  await supabase.from('plans').upsert({ user_id: profile.user_id, week_start: weekStart, inputs: input, sessions: plan, generated_at: new Date().toISOString() }, { onConflict: 'user_id,week_start' });
  return { plan, readyToTest: progression.readyToTest, source: 'phone' };
}

export async function getPlan(profile: Profile, catalog: Catalog, opts: { fresh?: boolean } = {}): Promise<PlanResult> {
  const weekStart = mondayOf(todayIn(profile.timezone));
  if (!opts.fresh) {
    const { data } = await supabase.from('plans').select('sessions').eq('week_start', weekStart).maybeSingle();
    if (data?.sessions) return { plan: data.sessions as Plan, readyToTest: [], source: 'saved' };
  }
  try {
    const { data, error } = await supabase.functions.invoke('generate-plan', { body: { weekStart } });
    if (error || !data?.plan) throw error ?? new Error('no plan');
    return { plan: data.plan as Plan, readyToTest: data.readyToTest ?? [], source: 'server' };
  } catch {
    return buildOnPhone(profile, catalog, weekStart);
  }
}
