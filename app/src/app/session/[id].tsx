// A workout, walked through one exercise at a time: the demo clip, the target, each
// set (reps, seconds or load, plus one tap for effort), a rest timer between sets,
// then the one photo and finish. "See the whole workout" shows every set on one page. Without its photo a workout stays a draft: it still feeds the
// progression engine, but doesn't count for Shadow, streaks or points.
import { useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { fromKg, toKg } from '../../../../engine/plates.ts';
import type { Effort } from '../../../../engine/types.ts';
import { Demo } from '../../components/media';
import { Bar, Big, Button, Card, Chip, ErrorBox, Eyebrow, H1, H2, Loading, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { useLoad } from '../../lib/hooks';
import { capture, upload } from '../../lib/media';
import { explain, supabase } from '../../lib/supabase';
import { font, space, useTheme } from '../../lib/theme';

interface SetRow {
  id: string; skill_id: string | null; exercise: string | null; set_no: number; reps: number | null; seconds: number | null;
  load_kg: number | null; effort: Effort | null;
  prescribed: { kind: 'reps' | 'hold' | 'load'; target: number; load?: number; perSide?: boolean; text?: string; loadText?: string | null; role?: string; restSec?: number } | null;
}
const EFFORTS: Effort[] = ['easy', 'right', 'hard', 'failed'];

export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, profile } = useAuth();
  const { byId } = useCatalog();
  const t = useTheme();
  const units = profile?.units ?? 'kg';
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [guided, setGuided] = useState<boolean | null>(null); // null: guided until the workout is finished
  const [stepIdx, setStepIdx] = useState(0);
  const [restUntil, setRestUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!restUntil) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= restUntil) setRestUntil(null);
    }, 250);
    return () => clearInterval(timer);
  }, [restUntil]);
  const data = useLoad(async () => {
    const [s, sets, photo] = await Promise.all([
      supabase.from('workout_sessions').select('*').eq('id', id).single(),
      supabase.from('workout_sets').select('id, skill_id, exercise, set_no, reps, seconds, load_kg, effort, prescribed').eq('session_id', id).order('set_no'),
      supabase.from('workout_photos').select('storage_path').eq('session_id', id).maybeSingle(),
    ]);
    if (s.error) throw s.error;
    if (sets.error) throw sets.error;
    return { s: s.data, sets: (sets.data as SetRow[]).map((r) => ({ ...r, load_kg: r.load_kg === null ? null : Number(r.load_kg) })), photo: photo.data };
  }, [id]);

  if (!data.data) return <Screen>{data.error ? <ErrorBox message={data.error} /> : <Loading />}</Screen>;
  const { s, sets, photo } = data.data;

  const patch = (rowId: string, change: Partial<SetRow>) =>
    data.setData((d) => d && { ...d, sets: d.sets.map((r) => (r.id === rowId ? { ...r, ...change } : r)) });
  const save = async (r: SetRow) => {
    const { error } = await supabase.from('workout_sets').update({ reps: r.reps, seconds: r.seconds, load_kg: r.load_kg, effort: r.effort }).eq('id', r.id);
    if (error) setError(explain(error));
  };
  const fillTarget = (r: SetRow) => {
    const p = r.prescribed;
    if (!p) return;
    const change: Partial<SetRow> = p.kind === 'hold' ? { seconds: p.target } : { reps: p.target };
    if (p.load !== undefined && p.kind === 'load') change.load_kg = Math.round(toKg(p.load, units) * 100) / 100;
    const next = { ...r, ...change, effort: r.effort ?? 'right' };
    patch(r.id, next); save(next);
  };
  const addSet = async (skillId: string | null, from: SetRow) => {
    const { error } = await supabase.from('workout_sets').insert({
      session_id: id, user_id: session!.user.id, skill_id: skillId, exercise: from.exercise,
      set_no: Math.max(...sets.map((x) => x.set_no)) + 1, prescribed: null,
    });
    if (error) setError(explain(error)); else data.reload();
  };
  const addPhoto = async (from: 'camera' | 'library') => {
    setBusy('photo'); setError(null);
    try {
      const p = await capture('photo', from);
      if (!p) return;
      const { path } = await upload('tree-photos', session!.user.id, p);
      const { error } = await supabase.from('workout_photos').insert({ session_id: id, user_id: session!.user.id, storage_path: path, source_app: 'tree' });
      if (error) throw error;
      setNotice('Photo added: this workout counts in Tree and Shadow.');
      data.reload();
    } catch (e) { setError(explain(e)); } finally { setBusy(null); }
  };
  const finish = async () => {
    setBusy('finish'); setError(null);
    const { data: r, error } = await supabase.rpc('finish_session', { p_session: id });
    setBusy(null);
    if (error) { setError(explain(error)); return; }
    const res = r as { completed: boolean; counted: boolean };
    setNotice(`${res.completed ? 'Every set logged: full session.' : 'Saved.'} ${res.counted ? 'It counts (photo in).' : 'Add your photo to make it count.'}`);
    data.reload();
  };

  // Group sets by exercise, in plan order
  const groups: { key: string; skillId: string | null; rows: SetRow[] }[] = [];
  for (const r of sets) {
    const key = r.skill_id ?? r.exercise ?? '?';
    const g = groups.find((x) => x.key === key);
    if (g) g.rows.push(r); else groups.push({ key, skillId: r.skill_id, rows: [r] });
  }

  // Set inputs sit inside a card, so they use the card's (panel) colours.
  const inputStyle = {
    backgroundColor: t.panel2, color: t.onPanel, borderRadius: t.radius.sm, borderWidth: 1.5, borderColor: t.panelLine,
    paddingHorizontal: 10, paddingVertical: 7, minWidth: 64, fontSize: 16, fontFamily: font.regular,
  } as const;
  const kindOf = (g: { skillId: string | null; rows: SetRow[] }) => {
    const skill = g.skillId ? byId.get(g.skillId) : undefined;
    return g.rows[0]!.prescribed?.kind ?? (skill?.metric === 'hold' ? 'hold' : skill?.metric === 'load' ? 'load' : 'reps');
  };
  const doneSet = (r: SetRow) => r.effort !== null || r.reps !== null || r.seconds !== null;
  const logSet = (r: SetRow, kind: string, effort: Effort) => {
    const p = r.prescribed;
    const next: SetRow = { ...r, effort };
    if (kind === 'hold') next.seconds = r.seconds ?? p?.target ?? null;
    else next.reps = r.reps ?? p?.target ?? null;
    if (kind === 'load' && next.load_kg === null && p?.load !== undefined) next.load_kg = Math.round(toKg(p.load, units) * 100) / 100;
    patch(r.id, next); save(next);
    const rest = p?.restSec ?? 90;
    setRestUntil(Date.now() + rest * 1000); setNow(Date.now());
  };

  const isGuided = guided ?? !s.ended_at;
  if (isGuided && groups.length) {
    const last = groups.length; // the final step: photo and finish
    const step = Math.min(stepIdx, last);
    const goTo = (i: number) => { setStepIdx(i); setRestUntil(null); };
    const resting = restUntil ? Math.max(0, Math.ceil((restUntil - now) / 1000)) : 0;
    const g = step < last ? groups[step]! : null;
    const skill = g?.skillId ? byId.get(g.skillId) : undefined;
    const kind = g ? kindOf(g) : 'reps';
    const first = g?.rows[0]!.prescribed;
    const current = g?.rows.find((r) => !doneSet(r));
    const setNo = g && current ? g.rows.indexOf(current) + 1 : 0;
    return (
      <Screen>
        <Stack.Screen options={{ title: s.activity ?? 'Workout' }} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Eyebrow>{step < last ? `Exercise ${step + 1} of ${groups.length}` : 'Last step'}</Eyebrow>
          <Button small kind="ghost" title="See the whole workout" onPress={() => setGuided(false)} />
        </Row>
        <Bar value={step / last} color={t.accent} />
        <ErrorBox message={error} />
        {notice ? <Card><P>{notice}</P></Card> : null}
        {g ? (
          <>
            <H1>{skill?.name ?? g.key}</H1>
            {g.skillId ? <Demo skillId={g.skillId} name={skill?.name ?? g.key} /> : null}
            <Card>
              <Eyebrow>Target</Eyebrow>
              <P>{first?.text ?? `${g.rows.length} sets`}{first?.loadText ? ` at ${first.loadText}` : ''}{first?.role === 'practice' ? ' (practice)' : ''}</P>
              {skill ? <P dim small>Pass standard: {skill.pass}</P> : null}
            </Card>
            {resting > 0 ? (
              <Card>
                <Eyebrow>Rest</Eyebrow>
                <Big of="sec">{resting}</Big>
                <Bar value={1 - resting / Math.max(1, first?.restSec ?? 90)} color={t.jade} />
                <Button title="Skip rest" kind="ghost" onPress={() => setRestUntil(null)} />
              </Card>
            ) : current ? (
              <Card>
                <Eyebrow>Set {setNo} of {g.rows.length}</Eyebrow>
                <Row gap={2}>
                  <TextInput style={[inputStyle, { flex: 1, fontSize: 22, paddingVertical: 12 }]} keyboardType="number-pad"
                    placeholder={`${first?.target ?? ''} ${kind === 'hold' ? 'sec' : 'reps'}`.trim()} placeholderTextColor={t.onPanelMuted}
                    value={(kind === 'hold' ? current.seconds : current.reps)?.toString() ?? ''}
                    onChangeText={(v) => patch(current.id, kind === 'hold' ? { seconds: v ? parseInt(v, 10) : null } : { reps: v ? parseInt(v, 10) : null })} />
                  {kind === 'load' ? (
                    <TextInput style={[inputStyle, { flex: 1, fontSize: 22, paddingVertical: 12 }]} keyboardType="decimal-pad"
                      placeholder={first?.load !== undefined ? `${first.load} ${units}` : units} placeholderTextColor={t.onPanelMuted}
                      value={current.load_kg === null ? '' : String(Math.round(fromKg(current.load_kg, units) * 10) / 10)}
                      onChangeText={(v) => patch(current.id, { load_kg: v ? Math.round(toKg(parseFloat(v), units) * 100) / 100 : null })} />
                  ) : null}
                </Row>
                <P dim small>Leave it empty if you hit the target. Then tap how it felt:</P>
                <Row gap={1} wrap>
                  {EFFORTS.map((e) => (
                    <Chip key={e} label={e === 'right' ? 'About right' : e[0]!.toUpperCase() + e.slice(1)} onPress={() => logSet(current, kind, e)} />
                  ))}
                </Row>
              </Card>
            ) : (
              <Card>
                <P>All {g.rows.length} sets done.</P>
                <Button title={step + 1 < last ? 'Next exercise' : 'Finish up'} onPress={() => goTo(step + 1)} />
                <Button title="+ One more set" kind="ghost" onPress={() => addSet(g.skillId, g.rows[g.rows.length - 1]!)} />
              </Card>
            )}
            <Row gap={1} wrap>
              {g.rows.map((r, i) => (
                <Text key={r.id} style={{ fontFamily: font.regular, fontSize: 13, color: doneSet(r) ? t.ink : t.inkMuted }}>
                  {doneSet(r) ? '●' : '○'} Set {i + 1}{doneSet(r) ? `: ${kind === 'hold' ? `${r.seconds ?? '–'}s` : `${r.reps ?? '–'}`}${r.effort ? `, ${r.effort}` : ''}` : ''}   
                </Text>
              ))}
            </Row>
            <Row>
              {step > 0 ? <Button title="Previous" kind="ghost" onPress={() => goTo(step - 1)} /> : null}
              <View style={{ flex: 1 }}><Button title="Skip to next" kind="ghost" onPress={() => goTo(step + 1)} /></View>
            </Row>
          </>
        ) : (
          <>
            <H1>Nice work</H1>
            <H2>The photo</H2>
            {photo ? <P>Photo added ✓</P> : (
              <View style={{ gap: space(2) }}>
                <P dim>One photo from the session, any photo. It counts in both apps; nobody asks twice. A skill video recorded today also counts.</P>
                <Row>
                  <Button title="Take photo" onPress={() => addPhoto('camera')} busy={busy === 'photo'} />
                  <Button title="From camera roll" kind="ghost" onPress={() => addPhoto('library')} />
                </Row>
              </View>
            )}
            <Button title={s.ended_at ? 'Save changes' : 'Finish workout'} onPress={finish} busy={busy === 'finish'} />
            <Button title="Back to the last exercise" kind="ghost" onPress={() => goTo(last - 1)} />
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: s.activity ?? 'Workout' }} />
      {!s.ended_at && groups.length ? <Button small kind="ghost" title="Step by step" onPress={() => setGuided(true)} /> : null}
      <H1>{s.activity ?? 'Workout'}</H1>
      <P dim>{s.local_date}{s.counted_at ? ' · Counted' : ' · Draft until it has its photo'}{s.completed_at ? ' · Full session' : ''}</P>
      {notice ? <Card><P>{notice}</P></Card> : null}
      <ErrorBox message={error} />
      {groups.map((g) => {
        const skill = g.skillId ? byId.get(g.skillId) : undefined;
        const first = g.rows[0]!.prescribed;
        const kind = first?.kind ?? (skill?.metric === 'hold' ? 'hold' : skill?.metric === 'load' ? 'load' : 'reps');
        return (
          <Card key={g.key}>
            <P>{skill?.name ?? g.key}</P>
            {first?.text ? <P dim small>Target: {first.text}{first.loadText ? ` at ${first.loadText}` : ''}{first.role === 'practice' ? ' (practice)' : ''}</P> : null}
            {g.rows.map((r, i) => (
              <View key={r.id} style={{ gap: space(1), paddingVertical: space(1) }}>
                <Row gap={2}>
                  <Text style={{ color: t.onPanelMuted, fontFamily: font.regular, width: 44 }}>Set {i + 1}</Text>
                  <TextInput
                    style={inputStyle} keyboardType="number-pad" placeholder={kind === 'hold' ? 'sec' : 'reps'} placeholderTextColor={t.onPanelMuted}
                    value={(kind === 'hold' ? r.seconds : r.reps)?.toString() ?? ''}
                    onChangeText={(t) => patch(r.id, kind === 'hold' ? { seconds: t ? parseInt(t, 10) : null } : { reps: t ? parseInt(t, 10) : null })}
                    onEndEditing={() => save(sets.find((x) => x.id === r.id)!)} />
                  {kind === 'load' ? (
                    <TextInput
                      style={inputStyle} keyboardType="decimal-pad" placeholder={units} placeholderTextColor={t.onPanelMuted}
                      value={r.load_kg === null ? '' : String(Math.round(fromKg(r.load_kg, units) * 10) / 10)}
                      onChangeText={(t) => patch(r.id, { load_kg: t ? Math.round(toKg(parseFloat(t), units) * 100) / 100 : null })}
                      onEndEditing={() => save(sets.find((x) => x.id === r.id)!)} />
                  ) : null}
                  {r.prescribed ? <Chip label="✓ as planned" onPress={() => fillTarget(r)} /> : null}
                </Row>
                <Row gap={1} wrap>
                  {EFFORTS.map((e) => (
                    <Chip key={e} label={e[0]!.toUpperCase() + e.slice(1)} active={r.effort === e}
                      onPress={() => { const next = { ...r, effort: e }; patch(r.id, { effort: e }); save(next); }} />
                  ))}
                </Row>
              </View>
            ))}
            <Button title="+ Add a set" kind="ghost" onPress={() => addSet(g.skillId, g.rows[g.rows.length - 1]!)} />
          </Card>
        );
      })}
      <H2>The photo</H2>
      {photo ? <P>Photo added ✓</P> : (
        <View style={{ gap: space(2) }}>
          <P dim small>One photo from the session, any photo. It counts in both apps; nobody asks twice. A skill video recorded today also counts.</P>
          <Row>
            <Button title="Take photo" onPress={() => addPhoto('camera')} busy={busy === 'photo'} />
            <Button title="From camera roll" kind="ghost" onPress={() => addPhoto('library')} />
          </Row>
        </View>
      )}
      <Button title={s.ended_at ? 'Save changes' : 'Finish workout'} onPress={finish} busy={busy === 'finish'} />
    </Screen>
  );
}

