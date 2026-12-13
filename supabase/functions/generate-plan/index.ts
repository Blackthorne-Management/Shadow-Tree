// generate-plan: builds the member's week with the deterministic rules engine
// (no LLM in plan logic) and saves it to tree.plans.
// Called by the app with the member's own login; every read and write goes
// through row-level security as that member. No service key needed.
//
// POST { "weekStart"?: "YYYY-MM-DD" }  ->  { plan, readyToTest, weekStart }
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  generatePlan, generatorInput, mondayOf, progressionState, type Activity, type Catalog, type ProfileRow,
  type SetRow, type SkillState,
} from '../_shared/engine/index.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
// Supabase returns at most 1000 rows per request: page until a short page comes back.
// deno-lint-ignore no-explicit-any
async function fetchAll(query: () => any): Promise<{ data: any[] | null; error: unknown }> {
  const all: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) return { data: null, error };
    all.push(...(data ?? []));
    if (!data || data.length < 1000) return { data: all, error: null };
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

let catalogCache: { at: number; data: Catalog } | null = null;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'NOT_SIGNED_IN' }, 401);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    db: { schema: 'tree' },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (userErr || !userData.user) return json({ error: 'NOT_SIGNED_IN' }, 401);
  const uid = userData.user.id;

  const body = await req.json().catch(() => ({})) as { weekStart?: string };

  // The map changes rarely: keep it for 10 minutes per instance
  if (!catalogCache || Date.now() - catalogCache.at > 600_000) {
    const [skills, edges, standards] = await Promise.all([
      sb.from('skills').select('*'),
      fetchAll(() => sb.from('skill_edges').select('*').order('parent').order('child').order('kind')),
      fetchAll(() => sb.from('skill_standards').select('skill_id, sex, tier, text, parsed').order('skill_id').order('sex').order('tier')),
    ]);
    if (skills.error || edges.error || standards.error) return json({ error: 'MAP_UNAVAILABLE' }, 500);
    catalogCache = { at: Date.now(), data: { skills: skills.data, edges: edges.data ?? [], standards: standards.data ?? [] } };
  }
  const catalog = catalogCache.data;

  const { data: profile, error: pErr } = await sb.from('profiles')
    .select('sex, track, mode, units, equipment, goal_skills, plan_settings, timezone').eq('user_id', uid).maybeSingle();
  if (pErr) return json({ error: pErr.message }, 500);
  if (!profile) return json({ error: 'NO_PROFILE' }, 400);

  const today = new Date().toLocaleDateString('en-CA', { timeZone: profile.timezone || 'UTC' });
  const weekStart = body.weekStart && /^\d{4}-\d{2}-\d{2}$/.test(body.weekStart) ? mondayOf(body.weekStart) : mondayOf(today);
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 56 * 86_400_000).toISOString().slice(0, 10);

  const [tree, weight, sets, sessions] = await Promise.all([
    sb.rpc('my_skill_tree'),
    sb.from('bodyweight_log').select('weight_kg, logged_on').order('logged_on', { ascending: false }).limit(1),
    fetchAll(() => sb.from('workout_sets').select('id, session_id, skill_id, set_no, reps, seconds, load_kg, effort, prescribed, workout_sessions!inner(local_date)')
      .gte('workout_sessions.local_date', since).order('id')),
    sb.from('workout_sessions').select('kind, activity, minutes, intensity, local_date, counted_at')
      .gte('local_date', weekStart).in('kind', ['cardio', 'class']),
  ]);
  if (tree.error) return json({ error: tree.error.message }, 500);

  const rows: SetRow[] = (sets.data ?? []).map((r: Record<string, unknown>) => ({
    ...(r as unknown as SetRow),
    local_date: (r.workout_sessions as { local_date: string }).local_date,
  }));
  const bodyweightKg = weight.data?.[0]?.weight_kg ? Number(weight.data[0].weight_kg) : undefined;
  const p = profile as unknown as ProfileRow;
  const baseInput = generatorInput({ profile: p, weekStart, today, bodyweightKg });
  const progression = progressionState(rows, catalog.skills, catalog.standards, baseInput.sex, p.units, baseInput.equipment, today, bodyweightKg);
  const activities: Activity[] = (sessions.data ?? []).filter((s) => s.minutes).map((s) => ({
    name: s.activity ?? s.kind, minutes: s.minutes!, intensity: s.intensity ?? 'moderate',
  }));
  const input = generatorInput({ profile: p, weekStart, today, bodyweightKg, activities, progression });
  const plan = generatePlan(input, catalog, tree.data as SkillState[]);

  const { error: saveErr } = await sb.from('plans').upsert(
    { user_id: uid, week_start: weekStart, inputs: input, sessions: plan, generated_at: new Date().toISOString() },
    { onConflict: 'user_id,week_start' });
  if (saveErr) return json({ error: saveErr.message, plan }, 500);

  return json({ plan, readyToTest: progression.readyToTest, weekStart });
});
