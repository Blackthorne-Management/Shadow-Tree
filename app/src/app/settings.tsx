// Settings: track, mode, units, equipment, schedule, split, volume, goals, flexibility
// focus, pain flags and the cardio target. Changes apply to the next plan.
import { useState } from 'react';
import { JOINTS, MUSCLES, type Joint, type Muscle } from '../../../engine/catalog.ts';
import { SPLITS, type SplitId } from '../../../engine/generator.ts';
import { DEFAULT_SETTINGS, type PlanSettings } from '../../../engine/history.ts';
import type { Track } from '../../../engine/types.ts';
import { Button, Chip, ErrorBox, Field, H1, H2, P, Row, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useCatalog } from '../lib/catalog';
import { WEEKDAYS_SHORT } from '../lib/dates';
import { explain, supabase } from '../lib/supabase';

const FLEX = ['F5', 'F9', 'F8', 'F10', 'F3', 'F7', 'F11', 'F13'];

export default function Settings() {
  const { profile, refreshProfile } = useAuth();
  const { byId } = useCatalog();
  const s0: PlanSettings = { ...DEFAULT_SETTINGS, ...(profile?.plan_settings ?? {}) };
  const [track, setTrack] = useState<Track>(profile?.track ?? 'shinobi');
  const [mode, setMode] = useState(profile?.mode ?? 'hybrid');
  const [units, setUnits] = useState(profile?.units ?? 'kg');
  const [s, setS] = useState<PlanSettings>(s0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!profile) return null;
  const set = (patch: Partial<PlanSettings>) => setS((cur) => ({ ...cur, ...patch }));
  const toggle = <T,>(list: T[] | undefined, v: T) => (list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v];
  const days = s.days ?? [];
  const splitOptions = SPLITS[Math.max(1, Math.min(6, days.length))] ?? [];

  const save = async () => {
    setBusy(true); setError(null); setMsg(null);
    const { error } = await supabase.from('profiles').update({ track, mode, units, plan_settings: s, updated_at: new Date().toISOString() }).eq('user_id', profile.user_id);
    if (error) setError(explain(error)); else { await refreshProfile(); setMsg('Saved. Rebuild the plan on the Train tab to use it.'); }
    setBusy(false);
  };

  return (
    <Screen>
      <H1>Settings</H1>
      <H2>Track</H2>
      <Row wrap>
        {(profile.sex === 'female' ? ['momo', 'shinobi', 'katachi'] : ['tsubasa', 'shinobi', 'katachi']).map((t) => (
          <Chip key={t} label={t[0]!.toUpperCase() + t.slice(1)} active={track === t} onPress={() => setTrack(t as Track)} />
        ))}
      </Row>
      {track === 'katachi' ? (
        <>
          <P dim small>Priority muscles</P>
          <Row wrap>{MUSCLES.map((m) => <Chip key={m} label={m.replace('_', ' ')} active={s.priorityMuscles?.includes(m)} onPress={() => set({ priorityMuscles: toggle<Muscle>(s.priorityMuscles, m) })} />)}</Row>
        </>
      ) : null}
      <H2>Mode and units</H2>
      <Row wrap>
        <Chip label="Hybrid" active={mode === 'hybrid'} onPress={() => setMode('hybrid')} />
        <Chip label="Calisthenics only" active={mode === 'calisthenics'} onPress={() => setMode('calisthenics')} />
        <Chip label="kg" active={units === 'kg'} onPress={() => setUnits('kg')} />
        <Chip label="lb" active={units === 'lb'} onPress={() => setUnits('lb')} />
      </Row>
      <H2>Schedule</H2>
      <Row wrap>{WEEKDAYS_SHORT.map((d, i) => <Chip key={d} label={d} active={days.includes(i)} onPress={() => set({ days: toggle(days, i).sort() })} />)}</Row>
      <Row wrap>{([30, 45, 60, 75] as const).map((m) => <Chip key={m} label={`${m} min`} active={s.sessionMinutes === m} onPress={() => set({ sessionMinutes: m })} />)}</Row>
      <P dim small>Split</P>
      <Row wrap>
        <Chip label="Auto (recommended)" active={!s.split || s.split === 'auto'} onPress={() => set({ split: 'auto' })} />
        {splitOptions.map((o) => <Chip key={o.id} label={o.label} active={s.split === o.id} onPress={() => set({ split: o.id as SplitId })} />)}
      </Row>
      <Field label="Hard sets per muscle per week (6-20)" value={String(s.weeklySets ?? 10)} keyboardType="number-pad"
        onChangeText={(t) => set({ weeklySets: Math.max(6, Math.min(20, parseInt(t, 10) || 10)) })} />
      <Field label="Weekly cardio target (moderate minutes)" value={String(s.cardioTarget ?? 150)} keyboardType="number-pad"
        onChangeText={(t) => set({ cardioTarget: parseInt(t, 10) || 150 })} />
      <H2>Flexibility focus</H2>
      <Row wrap>{FLEX.map((f) => <Chip key={f} label={byId.get(f)?.name ?? f} active={s.flexFocus?.includes(f)} onPress={() => set({ flexFocus: toggle(s.flexFocus, f) })} />)}</Row>
      <H2>Something hurts?</H2>
      <P dim small>The plan swaps in easier versions for that joint until you clear it.</P>
      <Row wrap>{JOINTS.map((j) => <Chip key={j} label={j.replace('_', ' ')} active={s.painFlags?.includes(j)} onPress={() => set({ painFlags: toggle<Joint>(s.painFlags, j) })} />)}</Row>
      <H2>Goals</H2>
      <P dim>{(profile.goal_skills ?? []).map((g) => byId.get(g)?.name ?? g).join(', ') || 'None yet. Open a skill on the Tree tab and tap "Make this a goal".'}</P>
      <ErrorBox message={error} />
      {msg ? <P dim>{msg}</P> : null}
      <Button title="Save" onPress={save} busy={busy} />
    </Screen>
  );
}
