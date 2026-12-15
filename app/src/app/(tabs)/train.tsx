// Today's workout up top with one Start button (Start walks you through it one
// exercise at a time), then the rest of the week, cardio and recent workouts.
import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { View } from 'react-native';
import type { PlanSession } from '../../../../engine/generator.ts';
import { Bar, Button, Card, ErrorBox, Eyebrow, H2, Loading, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { todayIn, weekdayIndex, WEEKDAYS_SHORT } from '../../lib/dates';
import { useLoad } from '../../lib/hooks';
import { getPlan } from '../../lib/plan';
import { explain, supabase } from '../../lib/supabase';
import { font, useTheme } from '../../lib/theme';
import { Demo } from '../../components/media';

interface SessionRow { id: string; local_date: string; kind: string; activity: string | null; minutes: number | null; counted_at: string | null; completed_at: string | null; ended_at: string | null; photo_source: string | null }

export default function Train() {
  const { profile, session } = useAuth();
  const catalog = useCatalog();
  const [fresh, setFresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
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
        prescribed: { ...it.prescription, text: it.text, loadText: it.loadText ?? null, role: it.role, restSec: it.restSec },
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
          {(() => {
            const todays = p.sessions.filter((ps) => ps.day === todayIdx);
            const later = p.sessions.filter((ps) => ps.day !== todayIdx).sort((a, b) => ((a.day - todayIdx + 7) % 7) - ((b.day - todayIdx + 7) % 7));
            const row = (ps: PlanSession) => {
              const key = `${ps.day}-${ps.type}`;
              const isOpen = open === key;
              return (
                <Card light key={key} onPress={() => setOpen(isOpen ? null : key)}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Row gap={3} style={{ flexShrink: 1 }}>
                      <Text style={{ fontFamily: font.medium, fontSize: 12, letterSpacing: 1.4, color: t.inkMuted, width: 34 }}>{WEEKDAYS_SHORT[ps.day]?.toUpperCase()}</Text>
                      <Text style={{ fontFamily: font.medium, fontSize: 15, color: t.ink, flexShrink: 1 }}>{ps.label}</Text>
                    </Row>
                    <Text style={{ fontFamily: font.regular, fontSize: 12, color: t.inkMuted }}>{ps.items.length} exercises {isOpen ? '▴' : '▾'}</Text>
                  </Row>
                  {isOpen ? (
                    <>
                      {ps.items.map((it, i) => <P key={i} small dim>{it.name}: {it.text}{it.onGoalPath ? ' ★' : ''}</P>)}
                      <Button small kind="ghost" title="Do this one today instead" busy={busy} onPress={() => start(ps)} />
                    </>
                  ) : null}
                </Card>
              );
            };
            return (
              <>
                {todays.length ? todays.map((ps) => (
                  <Card key={`${ps.day}-${ps.type}`}>
                    <Eyebrow>Today · {ps.minutes} min</Eyebrow>
                    <Text style={{ fontFamily: font.light, fontSize: 30, letterSpacing: -0.8, color: t.onPanel }}>{ps.label}</Text>
                    {ps.items[0] ? <Demo skillId={ps.items[0].skillId} name={ps.items[0].name} width="42%" /> : null}
                    {ps.items.map((it, i) => (
                      <Row key={i} style={{ justifyContent: 'space-between' }}>
                        <Text style={{ fontFamily: font.regular, fontSize: 14, color: t.onPanel, flexShrink: 1 }}>{i + 1}. {it.name}{it.onGoalPath ? ' ★' : ''}</Text>
                        <Text style={{ fontFamily: font.regular, fontSize: 13, color: t.onPanelMuted }}>{it.text}</Text>
                      </Row>
                    ))}
                    <Button title={openToday ? 'Continue' : 'Start'} kind="accent" busy={busy}
                      onPress={() => (openToday ? router.push(`/session/${openToday.id}`) : start(ps))} />
                    <P dim small>Start walks you through it one exercise at a time, with a demo of each.</P>
                  </Card>
                )) : (
                  <Card>
                    <Eyebrow>Today</Eyebrow>
                    <P>Rest day. Cardio or a mobility session fits well.</P>
                  </Card>
                )}
                {later.length ? <H2>Rest of the week</H2> : null}
                {later.map(row)}
              </>
            );
          })()}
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
