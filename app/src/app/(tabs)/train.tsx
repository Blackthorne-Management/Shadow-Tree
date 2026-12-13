// This week's plan, today's session, cardio progress and recent workouts.
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { PlanSession } from '../../../../engine/generator.ts';
import { Bar, Button, Card, ErrorBox, Eyebrow, H2, Loading, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { todayIn, weekdayIndex } from '../../lib/dates';
import { useLoad } from '../../lib/hooks';
import { getPlan } from '../../lib/plan';
import { explain, supabase } from '../../lib/supabase';
import { useTheme } from '../../lib/theme';

interface SessionRow { id: string; local_date: string; kind: string; activity: string | null; minutes: number | null; counted_at: string | null; completed_at: string | null; ended_at: string | null; photo_source: string | null }

export default function Train() {
  const { profile, session } = useAuth();
  const catalog = useCatalog();
  const [fresh, setFresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useTheme();
  const plan = useLoad(async () => {
    if (!profile || catalog.loading) return null;
    await supabase.rpc('sync_my_sessions'); // Shadow photos taken since last time now count here too
    return getPlan(profile, catalog, { fresh: fresh > 0 });
  }, [fresh, catalog.loading]);
  const recent = useLoad(async () => {
    const { data, error } = await supabase.from('workout_sessions')
      .select('id, local_date, kind, activity, minutes, counted_at, completed_at, ended_at, photo_source')
      .order('local_date', { ascending: false }).order('created_at', { ascending: false }).limit(10);
    if (error) throw error;
    return data as SessionRow[];
  });

  if (!profile || !session) return null;
  const today = todayIn(profile.timezone);
  const todayIdx = weekdayIndex(today);
  const p = plan.data?.plan;
  const openToday = recent.data?.find((s) => s.local_date === today && !s.ended_at && s.kind !== 'cardio' && s.kind !== 'class');

  const start = async (ps: PlanSession) => {
    setBusy(true); setError(null);
    try {
      const { data: s, error } = await supabase.from('workout_sessions').insert({
        user_id: session.user.id, local_date: today, kind: ps.type === 'skill_mobility' ? 'skill' : 'strength',
        activity: ps.label, started_at: new Date().toISOString(),
      }).select('id').single();
      if (error) throw error;
      let n = 0;
      const rows = ps.items.flatMap((it) => Array.from({ length: it.prescription.sets }, () => ({
        session_id: s.id, user_id: session.user.id, skill_id: it.skillId, set_no: ++n,
        prescribed: { ...it.prescription, text: it.text, loadText: it.loadText ?? null, role: it.role },
      })));
      if (rows.length) {
        const { error: e2 } = await supabase.from('workout_sets').insert(rows);
        if (e2) throw e2;
      }
      router.push(`/session/${s.id}`);
    } catch (e) { setError(explain(e)); } finally { setBusy(false); }
  };

  return (
    <Screen title="Train" eyebrow={p ? p.split.label : 'This week'}>
      <ErrorBox message={plan.error ?? error} />
      {plan.loading && !p ? <Loading label="Building your week…" /> : null}
      {openToday ? <Button title="Continue today's workout" onPress={() => router.push(`/session/${openToday.id}`)} /> : null}
      {p ? (
        <View style={{ gap: 12 }}>
          {p.deload ? <P dim>Deload week: half the sets</P> : null}
          {p.warnings.map((w) => <P key={w} small style={{ color: t.amber }}>{w}</P>)}
          {plan.data?.readyToTest.length ? (
            <Card>
              <P>Ready to test? Your training numbers reached the pass standard:</P>
              {plan.data.readyToTest.map((id) => (
                <Button key={id} kind="ghost" title={`Record ${catalog.byId.get(id)?.name ?? id}`} onPress={() => router.push(`/film/${id}`)} />
              ))}
            </Card>
          ) : null}
          {p.sessions.map((ps) => (
            <Card key={`${ps.day}-${ps.type}`} style={ps.day === todayIdx ? { borderColor: t.accent, borderWidth: 1 } : undefined}>
              <Row style={{ justifyContent: 'space-between' }}>
                <P>{ps.label}</P>
                {ps.day === todayIdx ? <Eyebrow style={{ color: t.accent }}>Today</Eyebrow> : null}
              </Row>
              {ps.items.map((it, i) => (
                <P key={i} small dim>
                  {it.role === 'practice' ? 'Practice · ' : ''}{it.name}: {it.text}{it.onGoalPath ? ' ★' : ''}{it.note ? ` (${it.note})` : ''}
                </P>
              ))}
              <Button title={ps.day === todayIdx ? 'Start' : 'Start this session today'} kind={ps.day === todayIdx ? 'accent' : 'ghost'} busy={busy} onPress={() => start(ps)} />
            </Card>
          ))}
          {p.micro.length ? (
            <Card>
              <P>Daily 10–15 minutes (optional)</P>
              {p.micro.map((it) => <P key={it.skillId} small dim>{it.name}: {it.text}</P>)}
            </Card>
          ) : null}
          <Card>
            <P>Cardio: {p.cardio.loggedMinutes} of {p.cardio.targetMinutes} min this week</P>
            <Bar value={p.cardio.loggedMinutes / Math.max(1, p.cardio.targetMinutes)} color={t.jade} />
            {p.cardio.suggestions.map((s) => <P key={s} small dim>{s}</P>)}
            <Button title="Log cardio, a class or a benchmark" kind="ghost" onPress={() => router.push('/log-activity')} />
          </Card>
          <Button title="Rebuild this week's plan" kind="ghost" onPress={() => setFresh((f) => f + 1)} />
        </View>
      ) : null}

      <H2>Recent workouts</H2>
      {recent.data?.length === 0 ? <P dim>No workouts yet.</P> : null}
      {recent.data?.map((s) => (
        <Card light key={s.id} onPress={() => router.push(`/session/${s.id}`)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <P>{s.local_date} · {s.activity ?? s.kind}{s.minutes ? ` · ${s.minutes} min` : ''}</P>
            <P small style={{ color: s.counted_at ? t.jade : t.amber }}>{s.counted_at ? 'Counted' : 'Draft: needs its photo'}</P>
          </Row>
          {s.counted_at && s.photo_source && s.photo_source !== 'tree' ? <P dim small>Photo from {s.photo_source === 'shadow' ? 'Shadow' : 'your skill video'}</P> : null}
        </Card>
      ))}
    </Screen>
  );
}
