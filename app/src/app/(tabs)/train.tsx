// This week's plan, today's session, cardio progress and recent workouts.
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { PlanSession } from '../../../../engine/generator.ts';
import { Button, Card, ErrorBox, H1, H2, Loading, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { todayIn, weekdayIndex } from '../../lib/dates';
import { useLoad } from '../../lib/hooks';
import { getPlan } from '../../lib/plan';
import { explain, supabase } from '../../lib/supabase';
import { colors } from '../../lib/theme';

interface SessionRow { id: string; local_date: string; kind: string; activity: string | null; minutes: number | null; counted_at: string | null; completed_at: string | null; ended_at: string | null; photo_source: string | null }

export default function Train() {
  const { profile, session } = useAuth();
  const catalog = useCatalog();
  const [fresh, setFresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    <Screen>
      <H1>Train</H1>
      <ErrorBox message={plan.error ?? error} />
      {plan.loading && !p ? <Loading label="Building your week…" /> : null}
      {openToday ? <Button title="Continue today's workout" onPress={() => router.push(`/session/${openToday.id}`)} /> : null}
      {p ? (
        <View style={{ gap: 12 }}>
          <P dim>{p.split.label}{p.deload ? ' · Deload week: half the sets' : ''}</P>
          {p.warnings.map((w) => <P key={w} small style={{ color: colors.warn }}>{w}</P>)}
          {plan.data?.readyToTest.length ? (
            <Card>
              <P>Ready to test? Your training numbers reached the pass standard:</P>
              {plan.data.readyToTest.map((id) => (
                <Button key={id} kind="ghost" title={`Record ${catalog.byId.get(id)?.name ?? id}`} onPress={() => router.push(`/film/${id}`)} />
              ))}
            </Card>
          ) : null}
          {p.sessions.map((ps) => (
            <Card key={`${ps.day}-${ps.type}`} style={ps.day === todayIdx ? { borderColor: colors.accent } : undefined}>
              <Row style={{ justifyContent: 'space-between' }}>
                <P>{ps.label}</P>
                {ps.day === todayIdx ? <P small style={{ color: colors.accent }}>Today</P> : null}
              </Row>
              {ps.items.map((it, i) => (
                <P key={i} small dim>
                  {it.role === 'practice' ? 'Practice · ' : ''}{it.name}: {it.text}{it.onGoalPath ? ' ★' : ''}{it.note ? ` (${it.note})` : ''}
                </P>
              ))}
              <Button title={ps.day === todayIdx ? 'Start' : 'Start this session today'} kind={ps.day === todayIdx ? 'primary' : 'ghost'} busy={busy} onPress={() => start(ps)} />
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
            <View style={{ height: 6, backgroundColor: colors.line, borderRadius: 3 }}>
              <View style={{ width: `${Math.min(100, (100 * p.cardio.loggedMinutes) / Math.max(1, p.cardio.targetMinutes))}%`, height: 6, backgroundColor: colors.available, borderRadius: 3 }} />
            </View>
            {p.cardio.suggestions.map((s) => <P key={s} small dim>{s}</P>)}
            <Button title="Log cardio, a class or a benchmark" kind="ghost" onPress={() => router.push('/log-activity')} />
          </Card>
          <Button title="Rebuild this week's plan" kind="ghost" onPress={() => setFresh((f) => f + 1)} />
        </View>
      ) : null}

      <H2>Recent workouts</H2>
      {recent.data?.length === 0 ? <P dim>No workouts yet.</P> : null}
      {recent.data?.map((s) => (
        <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <P>{s.local_date} · {s.activity ?? s.kind}{s.minutes ? ` · ${s.minutes} min` : ''}</P>
            <P small style={{ color: s.counted_at ? colors.available : colors.warn }}>{s.counted_at ? 'Counted' : 'Draft: needs its photo'}</P>
          </Row>
          {s.counted_at && s.photo_source && s.photo_source !== 'tree' ? <P dim small>Photo from {s.photo_source === 'shadow' ? 'Shadow' : 'your skill video'}</P> : null}
        </Card>
      ))}
    </Screen>
  );
}
