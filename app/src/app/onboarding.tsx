// Onboarding: sex, track, mode (with photos), units, equipment, schedule, then placement
// as picture ladders, one screen per body area, that mark skills as Claimed. Claims open training right away but earn
// no points and don't count toward rank until a video verifies them.
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { areasFor, blockedBy, claimsFromPicks, effectivePicks, type Picks } from '../../../engine/ladders.ts';
import type { Equipment } from '../../../engine/plates.ts';
import type { Sex, Track } from '../../../engine/types.ts';
import { Demo, PhotoChoice } from '../components/media';
import { font, useTheme } from '../lib/theme';
import { Button, Card, Chip, ErrorBox, Eyebrow, Field, H1, H2, P, Row, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useCatalog } from '../lib/catalog';
import { deviceTimeZone, todayIn, WEEKDAYS_SHORT } from '../lib/dates';
import { explain, supabase } from '../lib/supabase';

const GEAR_GROUPS: { title: string; items: { id: string; label: string }[] }[] = [
  { title: 'Bars and rings', items: [{ id: 'bar', label: 'Pull-up bar' }, { id: 'low_bar', label: 'Low bar' }, { id: 'rings', label: 'Rings' }, { id: 'parallettes', label: 'Parallettes' }, { id: 'dip_station', label: 'Dip station' }, { id: 'pole', label: 'Pole' }] },
  { title: 'Free weights', items: [{ id: 'barbell', label: 'Barbell and plates' }, { id: 'squat_rack', label: 'Squat rack' }, { id: 'trap_bar', label: 'Trap bar' }, { id: 'dumbbell', label: 'Dumbbells' }, { id: 'kettlebell', label: 'Kettlebells' }, { id: 'dip_belt', label: 'Dip belt' }, { id: 'weight_vest', label: 'Weighted vest' }] },
  { title: 'Benches, boxes and stations', items: [{ id: 'wall', label: 'Wall space' }, { id: 'bench', label: 'Bench' }, { id: 'box', label: 'Box' }, { id: 'back_extension_bench', label: 'Back extension bench' }, { id: 'nordic_anchor', label: 'Nordic anchor' }] },
  { title: 'Small gear', items: [{ id: 'band', label: 'Band' }, { id: 'dowel', label: 'Dowel' }, { id: 'ab_wheel', label: 'Ab wheel' }, { id: 'jump_rope', label: 'Jump rope' }] },
  { title: 'Cardio machines', items: [{ id: 'rower', label: 'Rower' }] },
];
const GEAR = GEAR_GROUPS.flatMap((g) => g.items);
const PRESET_GEAR: Record<'gym' | 'home' | 'bodyweight', string[]> = {
  gym: GEAR.map((g) => g.id).filter((g) => g !== 'pole' && g !== 'weight_vest'),
  home: ['bar', 'rings', 'wall', 'bench', 'box', 'band', 'dowel', 'low_bar', 'dumbbell', 'kettlebell'],
  bodyweight: ['wall', 'bench'],
};
const PRESETS = [
  { id: 'gym', title: 'Gym', sub: 'Racks, barbells, dumbbells, machines' },
  { id: 'home', title: 'Home setup', sub: 'A bar, rings, some free weights' },
  { id: 'bodyweight', title: 'Bodyweight only', sub: 'The floor, a wall, a chair or bench' },
] as const;

type Step = 'sex' | 'track' | 'mode' | 'units' | 'gear' | 'schedule' | 'place' | 'save';
const STEPS: Step[] = ['sex', 'track', 'mode', 'units', 'gear', 'schedule', 'place', 'save'];

const TRACKS: Record<Sex, { id: Track; name: string; desc: string }[]> = {
  male: [
    { id: 'tsubasa', name: 'Tsubasa 翼', desc: 'Strength aesthetics: mass and V-taper' },
    { id: 'shinobi', name: 'Shinobi 忍び', desc: 'Athletic calisthenics skills' },
    { id: 'katachi', name: 'Katachi 形', desc: 'Custom: you set priority muscles' },
  ],
  female: [
    { id: 'momo', name: 'Momo 桃', desc: 'Strength aesthetics: glutes, lower body, slim waist' },
    { id: 'shinobi', name: 'Shinobi 忍び', desc: 'Athletic calisthenics skills' },
    { id: 'katachi', name: 'Katachi 形', desc: 'Custom: you set priority muscles' },
  ],
};

function Nav({ back, next, nextTitle = 'Next', disabled }: { back?: () => void; next: () => void; nextTitle?: string; disabled?: boolean }) {
  return (
    <Row>
      {back ? <Button title="Back" kind="ghost" onPress={back} /> : null}
      <View style={{ flex: 1 }}><Button title={nextTitle} disabled={disabled} onPress={next} /></View>
    </Row>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ borderWidth: 1.5, borderColor: t.inkLine, borderRadius: t.radius.md, padding: 14, gap: 10 }}>
      <Eyebrow>{title}</Eyebrow>
      {children}
    </View>
  );
}

export default function Onboarding({ placementOnly = false }: { placementOnly?: boolean } = {}) {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const { skills, edges, loading, error: catalogError } = useCatalog();
  const t = useTheme();
  const [step, setStep] = useState<Step>(placementOnly ? 'place' : 'sex');
  const [sex, setSex] = useState<Sex | null>(profile?.sex ?? null);
  const [track, setTrack] = useState<Track | null>(profile?.track ?? null);
  const [mode, setMode] = useState<'hybrid' | 'calisthenics'>(profile?.mode ?? 'hybrid');
  const [units, setUnits] = useState<'kg' | 'lb'>(profile?.units ?? 'kg');
  const [weight, setWeight] = useState('');
  const [preset, setPreset] = useState<'gym' | 'home' | 'bodyweight' | null>(null);
  const [gear, setGear] = useState<string[]>([]);
  const [extraGear, setExtraGear] = useState(false);
  const [days, setDays] = useState<number[]>([0, 2, 4]);
  const [minutes, setMinutes] = useState<30 | 45 | 60 | 75>(60);
  const [areaIdx, setAreaIdx] = useState(0);
  const [picks, setPicks] = useState<Picks>({});
  const [focus, setFocus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const areas = useMemo(() => areasFor(mode, skills), [mode, skills]);
  const area = areas[areaIdx];
  const byId = useMemo(() => new Map(skills.map((s) => [s.id, s])), [skills]);
  const eff = useMemo(() => effectivePicks(picks, edges), [picks, edges]);
  const blocked = useMemo(() => blockedBy(picks, edges), [picks, edges]);
  const claims = useMemo(() => claimsFromPicks(picks, edges), [picks, edges]);
  const name = (id: string) => byId.get(id)?.name ?? id;
  const go = (s: Step) => { setStep(s); setFocus(null); };

  const save = async () => {
    if (!session) return;
    setBusy(true); setError(null);
    if (placementOnly) {
      const { error: e } = await supabase.rpc('complete_placement', { p_claims: claims });
      setBusy(false);
      if (e) { setError(explain(e)); return; }
      router.replace('/');
      return;
    }
    try {
      const hasBarbell = gear.includes('barbell');
      const equipment: Partial<Equipment> & { preset: string } = {
        preset: preset ?? 'bodyweight', has: gear,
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

  const stepNo = STEPS.indexOf(step) + 1;
  const header = (title: string, sub?: string) => (
    <View style={{ gap: 6 }}>
      <Eyebrow>Set up Shadow Tree · Step {stepNo} of {STEPS.length}</Eyebrow>
      <H1>{title}</H1>
      {sub ? <P dim>{sub}</P> : null}
    </View>
  );

  // One placement ladder: "Not yet" then the line's skills, easiest first.
  const ladder = (line: { id: string; title: string; skills: string[] }) => {
    const pick = picks[line.id];
    const effective = eff[line.id] ?? -1;
    const raised = effective > (pick ?? -1);
    const allBlocked = line.skills.every((id) => blocked.has(id));
    const focusHere = focus && line.skills.includes(focus) ? focus : null;
    const tile = (key: string, label: string, sub: string, on: boolean, dim: boolean, onPress: () => void) => (
      <Pressable key={key} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }}
        style={{ width: 132, minHeight: 84, borderRadius: t.radius.sm, borderWidth: 1.5, padding: 10, gap: 4, justifyContent: 'space-between',
          borderColor: on ? t.ink : t.inkLine, backgroundColor: on ? t.ink : 'transparent', opacity: dim ? 0.4 : 1 }}>
        <Text style={{ fontFamily: font.medium, fontSize: 13.5, lineHeight: 17, color: on ? t.paper : t.ink }}>{label}</Text>
        <Text style={{ fontFamily: font.regular, fontSize: 11, color: on ? t.paper : t.inkMuted }}>{sub}</Text>
      </Pressable>
    );
    return (
      <View key={line.id} style={{ gap: 8 }}>
        <H2>{line.title}</H2>
        {allBlocked ? <P dim small>Not yet: this line starts after {name(blocked.get(line.skills[0]!)!)}.</P> : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
            {tile('none', 'Not yet', 'None of these', pick === -1 && !raised, false, () => { setPicks((p) => ({ ...p, [line.id]: -1 })); setFocus(null); })}
            {line.skills.map((id, i) => {
              const b = blocked.get(id);
              const on = effective === i;
              return tile(id, name(id), b ? `Needs ${name(b)}` : `Ring ${byId.get(id)?.ring ?? ''}`, on, !!b, () => {
                setFocus(id);
                if (!b) setPicks((p) => ({ ...p, [line.id]: i }));
              });
            })}
          </ScrollView>
        )}
        {raised ? <P dim small>At least {name(line.skills[effective]!)}, from your other answers.</P> : null}
        {focusHere ? (
          <View style={{ gap: 6 }}>
            <Demo skillId={focusHere} name={name(focusHere)} width="50%" />
            <P small><Text style={{ fontFamily: font.medium }}>{name(focusHere)}</Text> · pass: {byId.get(focusHere)?.pass}</P>
            {blocked.get(focusHere) ? <P dim small>Needs {name(blocked.get(focusHere)!)} first, going by your answers.</P> : null}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <Screen>
      {step === 'sex' && (
        <>
          {header('Male or female?', 'Sets your track menu, rank names and load standards. Bodyweight standards are the same for everyone.')}
          <Row gap={3}>
            <PhotoChoice photo="sex-male" title="Male" selected={sex === 'male'} onPress={() => { setSex('male'); setTrack(null); }} />
            <PhotoChoice photo="sex-female" title="Female" selected={sex === 'female'} onPress={() => { setSex('female'); setTrack(null); }} />
          </Row>
          <Nav next={() => go('track')} disabled={!sex} />
        </>
      )}
      {step === 'track' && sex && (
        <>
          {header('Pick a track', 'Your track shapes the programming and your rank names. You can change it later.')}
          <Row gap={3} wrap>
            {TRACKS[sex].map((tr) => (
              <PhotoChoice key={tr.id} photo={`track-${sex}-${tr.id}`} title={tr.name} subtitle={tr.desc} selected={track === tr.id} onPress={() => setTrack(tr.id)} />
            ))}
          </Row>
          <Nav back={() => go('sex')} next={() => go('mode')} disabled={!track} />
        </>
      )}
      {step === 'mode' && (
        <>
          {header('Training mode')}
          <Row gap={3} wrap>
            <PhotoChoice photo="mode-hybrid" title="Hybrid" subtitle="All 207 skills, including barbell lifts." selected={mode === 'hybrid'} onPress={() => setMode('hybrid')} />
            <PhotoChoice photo="mode-calisthenics" title="Calisthenics only" subtitle="Hides barbell lifts. Keeps bodyweight and weighted calisthenics. Switch anytime." selected={mode === 'calisthenics'} onPress={() => setMode('calisthenics')} />
          </Row>
          <Nav back={() => go('track')} next={() => go('units')} />
        </>
      )}
      {step === 'units' && (
        <>
          {header('Units and bodyweight')}
          <Row><Chip label="kg" active={units === 'kg'} onPress={() => setUnits('kg')} /><Chip label="lb" active={units === 'lb'} onPress={() => setUnits('lb')} /></Row>
          <Field label={`Bodyweight (${units}), optional`} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="Used for loads like 1.5x BW" />
          <Nav back={() => go('mode')} next={() => go('gear')} />
        </>
      )}
      {step === 'gear' && (
        <>
          {header('Where do you train?', 'The plan only uses what you have, and every weight it gives is one you can load.')}
          <Row gap={3} wrap>
            {PRESETS.map((p) => (
              <PhotoChoice key={p.id} photo={`gear-${p.id}`} title={p.title} subtitle={p.sub} selected={preset === p.id}
                onPress={() => { setPreset(p.id); setGear(PRESET_GEAR[p.id]); setExtraGear(false); }} />
            ))}
          </Row>
          {preset ? (
            <>
              <H2>{preset === 'bodyweight' ? 'Bodyweight only' : `What's in your ${preset === 'gym' ? 'gym' : 'home setup'}?`}</H2>
              {preset === 'bodyweight' && !extraGear ? (
                <>
                  <P dim>Nothing to set up: you'll train with the floor, a wall and a chair or bench.</P>
                  <Button title="I have a few pieces of equipment" kind="ghost" onPress={() => setExtraGear(true)} />
                </>
              ) : (
                <>
                  <P dim small>We ticked the usual {preset === 'gym' ? 'gym' : preset === 'home' ? 'home' : ''} equipment. Tap to change.</P>
                  {GEAR_GROUPS.map((g) => (
                    <Section key={g.title} title={g.title}>
                      <Row wrap>
                        {g.items.map((it) => (
                          <Chip key={it.id} label={it.label} active={gear.includes(it.id)}
                            onPress={() => setGear((cur) => (cur.includes(it.id) ? cur.filter((x) => x !== it.id) : [...cur, it.id]))} />
                        ))}
                      </Row>
                    </Section>
                  ))}
                </>
              )}
            </>
          ) : null}
          <Nav back={() => go('units')} next={() => go('schedule')} disabled={!preset} />
        </>
      )}
      {step === 'schedule' && (
        <>
          {header('When do you train?')}
          <Section title="Days">
            <Row wrap>
              {WEEKDAYS_SHORT.map((d, i) => (
                <Chip key={d} label={d} active={days.includes(i)}
                  onPress={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort()))} />
              ))}
            </Row>
          </Section>
          <Section title="Session length">
            <Row wrap>{([30, 45, 60, 75] as const).map((m) => <Chip key={m} label={`${m} min`} active={minutes === m} onPress={() => setMinutes(m)} />)}</Row>
          </Section>
          <Nav back={() => go('gear')} next={() => { setAreaIdx(0); go('place'); }} disabled={days.length === 0 || days.length > 6} />
        </>
      )}
      {step === 'place' && area && (
        <>
          <View style={{ gap: 6 }}>
            <Eyebrow>Placement · {areaIdx + 1} of {areas.length}</Eyebrow>
            <H1>{area.title}</H1>
            <P dim>Tap the hardest one you can do today with good form. Tap any skill to see it. Not sure? Leave it: it counts as not yet.</P>
          </View>
          {area.ladder.map(ladder)}
          <Nav
            back={() => (areaIdx === 0 ? (placementOnly ? router.back() : go('schedule')) : (setAreaIdx(areaIdx - 1), setFocus(null)))}
            next={() => {
              setPicks((p) => { const n = { ...p }; for (const l of area.ladder) if (n[l.id] === undefined) n[l.id] = -1; return n; });
              setFocus(null);
              if (areaIdx + 1 >= areas.length) go('save'); else setAreaIdx(areaIdx + 1);
            }} />
        </>
      )}
      {step === 'save' && (
        <>
          {header("You're placed", 'Claimed skills open training on the next ones right away. A video later makes them count for points and rank.')}
          <Card>
            <Eyebrow>Claimed</Eyebrow>
            {claims.length ? claims.map((c) => <P key={c.skill}>{name(c.skill)}</P>) : <P dim>No claims: you start from the roots of the tree.</P>}
          </Card>
          <ErrorBox message={error} />
          <Button title="Start" onPress={save} busy={busy} />
          <Button title="Redo placement" kind="ghost" onPress={() => { setPicks({}); setAreaIdx(0); go('place'); }} />
        </>
      )}
      {placementOnly ? null : <Button title="Sign out" kind="ghost" onPress={signOut} />}
    </Screen>
  );
}
