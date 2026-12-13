// Onboarding: sex, track, mode, units, equipment, schedule, goals, then placement
// questions that mark skills as Claimed. Claims open training right away but earn
// no points and don't count toward rank until a video verifies them.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import type { Equipment } from '../../../engine/plates.ts';
import { answer, claimFor, linesFor, nextQuestion, startLine, type LineState } from '../../../engine/placement.ts';
import type { Sex, Track } from '../../../engine/types.ts';
import { useTheme } from '../lib/theme';
import { Button, Card, Chip, ErrorBox, Field, H1, H2, P, Row, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useCatalog } from '../lib/catalog';
import { deviceTimeZone, todayIn, WEEKDAYS_SHORT } from '../lib/dates';
import { explain, supabase } from '../lib/supabase';

const GEAR: { id: string; label: string }[] = [
  { id: 'bar', label: 'Pull-up bar' }, { id: 'rings', label: 'Rings' }, { id: 'parallettes', label: 'Parallettes' },
  { id: 'dip_station', label: 'Dip station' }, { id: 'bench', label: 'Bench' }, { id: 'box', label: 'Box' },
  { id: 'wall', label: 'Wall space' }, { id: 'low_bar', label: 'Low bar' }, { id: 'band', label: 'Band' },
  { id: 'dowel', label: 'Dowel' }, { id: 'ab_wheel', label: 'Ab wheel' }, { id: 'pole', label: 'Pole' },
  { id: 'nordic_anchor', label: 'Nordic anchor' }, { id: 'back_extension_bench', label: 'Back extension bench' },
  { id: 'jump_rope', label: 'Jump rope' }, { id: 'rower', label: 'Rower' }, { id: 'squat_rack', label: 'Squat rack' },
  { id: 'barbell', label: 'Barbell and plates' }, { id: 'dumbbell', label: 'Dumbbells' }, { id: 'kettlebell', label: 'Kettlebells' },
  { id: 'dip_belt', label: 'Dip belt' }, { id: 'weight_vest', label: 'Weighted vest' }, { id: 'trap_bar', label: 'Trap bar' },
];
const PRESET_GEAR: Record<'gym' | 'home' | 'bodyweight', string[]> = {
  gym: GEAR.map((g) => g.id).filter((g) => g !== 'pole' && g !== 'weight_vest'),
  home: ['bar', 'rings', 'wall', 'bench', 'box', 'band', 'dowel', 'low_bar', 'dumbbell', 'kettlebell'],
  bodyweight: ['wall', 'bench'],
};

type Step = 'sex' | 'track' | 'mode' | 'units' | 'gear' | 'schedule' | 'place' | 'save';

export default function Onboarding() {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const { skills, loading, error: catalogError } = useCatalog();
  const t = useTheme();
  const [step, setStep] = useState<Step>('sex');
  const [sex, setSex] = useState<Sex | null>(profile?.sex ?? null);
  const [track, setTrack] = useState<Track | null>(profile?.track ?? null);
  const [mode, setMode] = useState<'hybrid' | 'calisthenics'>(profile?.mode ?? 'hybrid');
  const [units, setUnits] = useState<'kg' | 'lb'>(profile?.units ?? 'kg');
  const [weight, setWeight] = useState('');
  const [preset, setPreset] = useState<'gym' | 'home' | 'bodyweight'>('gym');
  const [gear, setGear] = useState<string[]>(PRESET_GEAR.gym);
  const [days, setDays] = useState<number[]>([0, 2, 4]);
  const [minutes, setMinutes] = useState<30 | 45 | 60 | 75>(60);
  const [lineIdx, setLineIdx] = useState(0);
  const [lineState, setLineState] = useState<LineState | null>(null);
  const [claims, setClaims] = useState<{ skill: string; tier: 1 }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lines = useMemo(() => linesFor(mode, skills), [mode, skills]);
  const line = lines[lineIdx];
  const state = lineState ?? (line ? startLine(line) : null);
  const question = state ? nextQuestion(state, skills) : null;

  const finishLine = (st: LineState) => {
    const c = claimFor(st);
    if (c) setClaims((cs) => [...cs.filter((x) => x.skill !== c.skill), c]);
    setLineState(null);
    if (lineIdx + 1 >= lines.length) setStep('save');
    else setLineIdx(lineIdx + 1);
  };
  const reply = (yes: boolean) => {
    if (!state) return;
    const st = answer(state, yes);
    if (nextQuestion(st, skills)) setLineState(st);
    else finishLine(st);
  };

  const save = async () => {
    if (!session) return;
    setBusy(true); setError(null);
    try {
      const hasBarbell = gear.includes('barbell');
      const equipment: Partial<Equipment> & { preset: string } = {
        preset, has: gear,
        ...(hasBarbell ? {} : { barbell: undefined }),
        ...(gear.includes('dumbbell') ? {} : { dumbbells: [] }),
        ...(gear.includes('kettlebell') ? {} : { kettlebells: [] }),
        ...(gear.includes('dip_belt') ? { dipBelt: true } : { dipBelt: false }),
        ...(gear.includes('weight_vest') ? { vest: units === 'kg' ? [5, 10, 15, 20] : [10, 20, 30, 40] } : {}),
      };
      if (!hasBarbell) (equipment as Record<string, unknown>).barbell = null;
      const row = {
        sex, track, mode, units, timezone: deviceTimeZone(), equipment, updated_at: new Date().toISOString(),
        plan_settings: { days, sessionMinutes: minutes, split: 'auto' },
      };
      const existing = await supabase.from('profiles').select('user_id').eq('user_id', session.user.id).maybeSingle();
      if (existing.error) throw existing.error;
      const res = existing.data
        ? await supabase.from('profiles').update(row).eq('user_id', session.user.id)
        : await supabase.from('profiles').insert({ user_id: session.user.id, ...row });
      if (res.error) throw res.error;
      const w = parseFloat(weight);
      if (w > 0) {
        const kg = units === 'kg' ? w : w * 0.45359237;
        await supabase.from('bodyweight_log').upsert({ user_id: session.user.id, logged_on: todayIn(deviceTimeZone()), weight_kg: Math.round(kg * 100) / 100 });
      }
      const { error: e2 } = await supabase.rpc('complete_placement', { p_claims: claims });
      if (e2) throw e2;
      await refreshProfile();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Screen><P dim>Loading the skill map…</P></Screen>;
  if (catalogError) return <Screen><ErrorBox message={explain(catalogError)} /><Button title="Sign out" kind="ghost" onPress={signOut} /></Screen>;

  return (
    <Screen>
      <H1>Set up Shadow Tree</H1>
      {step === 'sex' && (
        <Card>
          <H2>Male or female?</H2>
          <P dim>This sets your track menu, rank names and load standards. Bodyweight standards are the same for everyone.</P>
          <Row gap={2}>
            <Chip label="Male" active={sex === 'male'} onPress={() => { setSex('male'); setTrack(null); }} />
            <Chip label="Female" active={sex === 'female'} onPress={() => { setSex('female'); setTrack(null); }} />
          </Row>
          <Button title="Next" disabled={!sex} onPress={() => setStep('track')} />
        </Card>
      )}
      {step === 'track' && sex && (
        <Card>
          <H2>Pick a track</H2>
          {([
            sex === 'male' ? ['tsubasa', 'Tsubasa 翼', 'Strength aesthetics: mass and V-taper'] : ['momo', 'Momo 桃', 'Strength aesthetics: glutes, lower body, slim waist'],
            ['shinobi', 'Shinobi 忍び', 'Athletic calisthenics skills'],
            ['katachi', 'Katachi 形', 'Custom: you set priority muscles'],
          ] as [string, string, string][])
            .map(([id, name, desc]) => (
              <Card key={id} onPress={() => setTrack(id as Track)} style={track === id ? { borderColor: t.accent, borderWidth: 1.5 } : undefined}>
                <P>{name}</P><P dim small>{desc}</P>
              </Card>
            ))}
          <Row><Button title="Back" kind="ghost" onPress={() => setStep('sex')} /><View style={{ flex: 1 }}><Button title="Next" disabled={!track} onPress={() => setStep('mode')} /></View></Row>
        </Card>
      )}
      {step === 'mode' && (
        <Card>
          <H2>Training mode</H2>
          <Card onPress={() => setMode('hybrid')} style={mode === 'hybrid' ? { borderColor: t.accent, borderWidth: 1.5 } : undefined}>
            <P>Hybrid</P><P dim small>All 207 skills, including barbell lifts.</P>
          </Card>
          <Card onPress={() => setMode('calisthenics')} style={mode === 'calisthenics' ? { borderColor: t.accent, borderWidth: 1.5 } : undefined}>
            <P>Calisthenics only</P><P dim small>Hides barbell lifts. Keeps bodyweight and weighted calisthenics. You can switch anytime.</P>
          </Card>
          <Row><Button title="Back" kind="ghost" onPress={() => setStep('track')} /><View style={{ flex: 1 }}><Button title="Next" onPress={() => setStep('units')} /></View></Row>
        </Card>
      )}
      {step === 'units' && (
        <Card>
          <H2>Units and bodyweight</H2>
          <Row><Chip label="kg" active={units === 'kg'} onPress={() => setUnits('kg')} /><Chip label="lb" active={units === 'lb'} onPress={() => setUnits('lb')} /></Row>
          <Field label={`Bodyweight (${units}), optional`} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="Used for loads like 1.5x BW" />
          <Row><Button title="Back" kind="ghost" onPress={() => setStep('mode')} /><View style={{ flex: 1 }}><Button title="Next" onPress={() => setStep('gear')} /></View></Row>
        </Card>
      )}
      {step === 'gear' && (
        <Card>
          <H2>Your equipment</H2>
          <P dim small>The plan only uses what you have, and every weight it gives is one you can load.</P>
          <Row wrap>
            {(['gym', 'home', 'bodyweight'] as const).map((p) => (
              <Chip key={p} label={p === 'gym' ? 'Gym' : p === 'home' ? 'Home setup' : 'Bodyweight only'} active={preset === p}
                onPress={() => { setPreset(p); setGear(PRESET_GEAR[p]); }} />
            ))}
          </Row>
          <Row wrap>
            {GEAR.map((g) => (
              <Chip key={g.id} label={g.label} active={gear.includes(g.id)}
                onPress={() => setGear((cur) => (cur.includes(g.id) ? cur.filter((x) => x !== g.id) : [...cur, g.id]))} />
            ))}
          </Row>
          <Row><Button title="Back" kind="ghost" onPress={() => setStep('units')} /><View style={{ flex: 1 }}><Button title="Next" onPress={() => setStep('schedule')} /></View></Row>
        </Card>
      )}
      {step === 'schedule' && (
        <Card>
          <H2>When do you train?</H2>
          <Row wrap>
            {WEEKDAYS_SHORT.map((d, i) => (
              <Chip key={d} label={d} active={days.includes(i)}
                onPress={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort()))} />
            ))}
          </Row>
          <P dim small>Session length</P>
          <Row wrap>{([30, 45, 60, 75] as const).map((m) => <Chip key={m} label={`${m} min`} active={minutes === m} onPress={() => setMinutes(m)} />)}</Row>
          <Row><Button title="Back" kind="ghost" onPress={() => setStep('gear')} /><View style={{ flex: 1 }}><Button title="Next" disabled={days.length === 0 || days.length > 6} onPress={() => setStep('place')} /></View></Row>
        </Card>
      )}
      {step === 'place' && line && question && (
        <Card>
          <P dim small>Placement {lineIdx + 1} of {lines.length}: {line.title}</P>
          <H2>{question.text}</H2>
          <P dim small>Answer for today, with good form. "Yes" marks it Claimed: training on the next skills opens now, and a video later makes it count.</P>
          <Row>
            <View style={{ flex: 1 }}><Button title="Yes" onPress={() => reply(true)} /></View>
            <View style={{ flex: 1 }}><Button title="No" kind="ghost" onPress={() => reply(false)} /></View>
          </Row>
          <Button title="Skip this line" kind="ghost" onPress={() => state && finishLine({ ...state, lo: 1, hi: 0 })} />
        </Card>
      )}
      {step === 'save' && (
        <Card>
          <H2>You're placed</H2>
          <P dim>{claims.length ? `Claimed: ${claims.map((c) => skills.find((s) => s.id === c.skill)?.name ?? c.skill).join(', ')}` : 'No claims: you start from the roots of the tree.'}</P>
          <ErrorBox message={error} />
          <Button title="Start" onPress={save} busy={busy} />
          <Button title="Redo placement" kind="ghost" onPress={() => { setClaims([]); setLineIdx(0); setLineState(null); setStep('place'); }} />
        </Card>
      )}
      <Button title="Sign out" kind="ghost" onPress={signOut} />
    </Screen>
  );
}
