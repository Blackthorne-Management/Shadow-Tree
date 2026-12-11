// Cardio sessions and classes log like any workout, with one photo. Engine
// benchmarks (E1-E14) are reported here too; they pay a small bonus once the
// session has its photo (max 2 a week).
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { benchmarkUnit } from '../../../engine/history.ts';
import { Button, Card, Chip, ErrorBox, Field, H1, H2, P, Row, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useCatalog } from '../lib/catalog';
import { todayIn } from '../lib/dates';
import { loadTree, useLoad } from '../lib/hooks';
import { capture, upload } from '../lib/media';
import { explain, supabase } from '../lib/supabase';

// From the spec's cardio and classes table
const ACTIVITIES: { name: string; kind: 'cardio' | 'class'; intensity: 'moderate' | 'vigorous' | 'choose' }[] = [
  { name: 'Zone 2 walk', kind: 'cardio', intensity: 'moderate' }, { name: 'Incline walk', kind: 'cardio', intensity: 'moderate' },
  { name: 'Stair stepper', kind: 'cardio', intensity: 'moderate' }, { name: 'Bike', kind: 'cardio', intensity: 'moderate' },
  { name: 'Easy run', kind: 'cardio', intensity: 'moderate' }, { name: 'Spin class', kind: 'class', intensity: 'vigorous' },
  { name: 'Solidcore / Pilates-style class', kind: 'class', intensity: 'moderate' }, { name: 'Hot yoga', kind: 'class', intensity: 'moderate' },
  { name: 'Yin yoga', kind: 'class', intensity: 'moderate' }, { name: 'Intervals / HIIT', kind: 'cardio', intensity: 'vigorous' },
  { name: 'Sports', kind: 'cardio', intensity: 'choose' },
];

export default function LogActivity() {
  const { benchmark } = useLocalSearchParams<{ benchmark?: string }>();
  const { session, profile } = useAuth();
  const { skills, standards, byId } = useCatalog();
  const tree = useLoad(loadTree);
  const [act, setAct] = useState(ACTIVITIES[0]!);
  const [intensity, setIntensity] = useState<'moderate' | 'vigorous'>('moderate');
  const [minutes, setMinutes] = useState('30');
  const [bench, setBench] = useState<string | null>(benchmark ?? null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!session || !profile) return null;

  const open = new Set(tree.data?.states.filter((s) => s.status !== 'locked').map((s) => s.skill_id));
  const engine = skills.filter((s) => s.domain === 'E' && open.has(s.id));
  const unit = bench ? benchmarkUnit(bench, standards) : null;

  const parseValue = (): number | null => {
    if (!bench) return null;
    if (unit === 'done') return 1;
    if (unit === 'seconds') {
      const m = value.trim().match(/^(\d+):(\d{1,2})$/);
      return m ? Number(m[1]) * 60 + Number(m[2]) : Number(value) || null;
    }
    return Number(value) || null;
  };

  const save = async (from: 'camera' | 'library' | null) => {
    setBusy(true); setError(null);
    try {
      const v = parseValue();
      if (bench && v === null) throw new Error(unit === 'seconds' ? 'Enter your time as m:ss.' : 'Enter your result.');
      const { data: s, error } = await supabase.from('workout_sessions').insert({
        user_id: session.user.id, local_date: todayIn(profile.timezone), kind: act.kind, activity: act.name,
        minutes: Number(minutes) || null, intensity: act.intensity === 'choose' ? intensity : act.intensity,
        started_at: new Date().toISOString(), ended_at: new Date().toISOString(),
      }).select('id').single();
      if (error) throw error;
      let tier: number | null = null;
      if (bench && v !== null) {
        const r = await supabase.rpc('report_benchmark', { p_session: s.id, p_skill: bench, p_value: v });
        if (r.error) throw r.error;
        tier = r.data as number | null;
      }
      if (from) {
        const p = await capture('photo', from);
        if (p) {
          const { path } = await upload('tree-photos', session.user.id, p);
          const ph = await supabase.from('workout_photos').insert({ session_id: s.id, user_id: session.user.id, storage_path: path, source_app: 'tree' });
          if (ph.error) throw ph.error;
        }
      }
      await supabase.rpc('finish_session', { p_session: s.id });
      setDone(`${act.name} logged.${bench ? (tier ? ` ${byId.get(bench)?.name} passed at Tier ${['', 'I', 'II', 'III'][tier]}.` : ' Benchmark saved; not at the standard yet.') : ''}${from ? '' : ' Add a photo from the workout list to make it count.'}`);
    } catch (e) { setError(explain(e)); } finally { setBusy(false); }
  };

  if (done) return <Screen><H1>Saved</H1><P>{done}</P><Button title="Done" onPress={() => router.back()} /></Screen>;

  return (
    <Screen>
      <H1>Log cardio or a class</H1>
      <Row wrap>{ACTIVITIES.map((a) => <Chip key={a.name} label={a.name} active={act.name === a.name} onPress={() => setAct(a)} />)}</Row>
      {act.intensity === 'choose' ? (
        <Row><Chip label="Moderate" active={intensity === 'moderate'} onPress={() => setIntensity('moderate')} /><Chip label="Vigorous" active={intensity === 'vigorous'} onPress={() => setIntensity('vigorous')} /></Row>
      ) : <P dim small>Counts as {act.intensity} cardio minutes{act.name.includes('yoga') ? ' plus flexibility' : ''}.</P>}
      <Field label="Minutes" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
      <Card>
        <H2>Engine benchmark (optional)</H2>
        <Row wrap>
          <Chip label="None" active={!bench} onPress={() => setBench(null)} />
          {engine.map((e) => <Chip key={e.id} label={e.name} active={bench === e.id} onPress={() => setBench(e.id)} />)}
        </Row>
        {bench ? (
          <>
            <P dim small>Standard: {standards.find((x) => x.skill_id === bench && x.sex === (profile.sex ?? 'male') && x.tier === 1)?.text}</P>
            {unit !== 'done' ? <Field label={unit === 'seconds' ? 'Your time (m:ss)' : unit === 'minutes' ? 'Minutes' : 'Reps'} value={value} onChangeText={setValue} /> : <P dim small>Logging this marks the session done.</P>}
          </>
        ) : null}
      </Card>
      <ErrorBox message={error ?? tree.error} />
      <Button title="Save with a photo" onPress={() => save('camera')} busy={busy} />
      <Button title="Save, photo from camera roll" kind="ghost" onPress={() => save('library')} />
      <Button title="Save without a photo (draft)" kind="ghost" onPress={() => save(null)} />
    </Screen>
  );
}
