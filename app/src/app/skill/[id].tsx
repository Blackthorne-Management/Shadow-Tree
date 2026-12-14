// One skill: standards (your sex, Tiers I-III), requirements, what it unlocks,
// support links, your status and videos, and the buttons to film it or set it as a goal.
import { router, useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { requirements, standardsFor, supportLinks, unlocks } from '../../../../engine/tree.ts';
import { Demo } from '../../components/media';
import { Button, Card, ErrorBox, H1, H2, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { loadTree, TIER, useLoad } from '../../lib/hooks';
import { explain, supabase } from '../../lib/supabase';
import { font, statusColors, useTheme } from '../../lib/theme';

const CAMERA: Record<string, string> = { side: 'Side view', front: 'Front view', front_or_side: 'Front or side view', none: 'No camera rule' };
const REASON: Record<string, string> = {
  out_of_frame: 'Out of frame', short_of_standard: 'Short of the standard', form_fault: 'Form fault', wrong_angle: 'Wrong camera angle',
  suspected_fake: 'Suspected fake', reused_clip: 'Reused clip',
};

interface Attempt { id: string; status: string; route: string; target_tier: number; tier_awarded: number | null; reason_code: string | null; created_at: string; appealed_at: string | null }

export default function SkillScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const { profile, refreshProfile } = useAuth();
  const { byId, edges, standards } = useCatalog();
  const skill = byId.get(id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tree = useLoad(loadTree);
  const attempts = useLoad(async () => {
    const { data, error } = await supabase.from('skill_attempts')
      .select('id, status, route, target_tier, tier_awarded, reason_code, created_at, appealed_at')
      .eq('skill_id', id).order('created_at', { ascending: false }).limit(10);
    if (error) throw error;
    return data as Attempt[];
  }, [id]);

  if (!skill) return <Screen><P>Skill not found.</P></Screen>;
  const st = tree.data?.states.find((s) => s.skill_id === id);
  const row = tree.data?.rows.get(id);
  const status = st?.status ?? (tree.data ? 'hidden' : 'locked');
  const tiers = new Map((tree.data?.states ?? []).filter((s) => s.tier).map((s) => [s.skill_id, s.tier!]));
  const sex = profile?.sex ?? 'male';
  const std = standardsFor(id, sex, standards);
  const goals = profile?.goal_skills ?? [];
  const isGoal = goals.includes(id);
  const canFilm = status === 'available' || status === 'claimed' || status === 'passed' || status === 'dimmed';
  const isEngine = skill.domain === 'E';

  const toggleGoal = async () => {
    setBusy(true); setError(null);
    const next = isGoal ? goals.filter((g) => g !== id) : [...goals, id].slice(-3);
    const { error } = await supabase.from('profiles').update({ goal_skills: next, updated_at: new Date().toISOString() }).eq('user_id', profile!.user_id);
    if (error) setError(explain(error)); else await refreshProfile();
    setBusy(false);
  };
  const appeal = async (attemptId: string) => {
    const { error } = await supabase.rpc('appeal_attempt', { p_attempt: attemptId });
    if (error) setError(explain(error)); else attempts.reload();
  };

  const name = (sid: string) => `${sid} · ${byId.get(sid)?.name ?? sid}`;
  const met = (sid: string, mastery: boolean) => (tiers.get(sid) ?? 0) >= (mastery ? 3 : 1);

  return (
    <Screen>
      <Stack.Screen options={{ title: skill.id }} />
      <H1>{skill.name}</H1>
      <P dim>{skill.domain_name ?? skill.domain} · Ring {skill.ring} · {skill.mode === 'FW' ? 'Barbell' : skill.mode === 'WC' ? 'Weighted calisthenics' : 'Bodyweight'}</P>
      {skill.domain !== 'E' ? <Demo skillId={skill.id} name={skill.name} /> : null}
      <Card style={{ borderLeftWidth: 4, borderLeftColor: statusColors(t, true)[status] ?? t.panelLine }}>
        <P>{status === 'hidden' ? 'Hidden in calisthenics-only mode' : status === 'dimmed' ? 'Rusty: train it or film it again so it counts toward rank' : status[0]!.toUpperCase() + status.slice(1)}{st?.tier ? ` · Tier ${TIER[st.tier]}` : ''}</P>
        {row?.via === 'placement' ? <P dim small>Claimed at placement. A video makes it count for points and rank.</P> : null}
        {row?.last_verified_at ? <P dim small>Last verified {row.last_verified_at.slice(0, 10)}{row.last_trained_at ? ` · last trained ${row.last_trained_at.slice(0, 10)}` : ''}</P> : null}
      </Card>

      <H2>Standards</H2>
      {std.map((s, i) => (
        <Row key={i} style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: t.inkMuted, fontFamily: font.regular, width: 90 }}>Tier {TIER[i + 1]}{i === 0 ? ' (Pass)' : i === 2 ? ' (Mastered)' : ''}</Text>
          <Text style={{ color: t.ink, fontFamily: font.regular, flex: 1 }}>{s?.text ?? '—'}</Text>
        </Row>
      ))}
      <P dim small>Film it: {CAMERA[skill.camera ?? 'side']}. Gear: {skill.equipment.length ? skill.equipment.map((e) => e.replace(/_/g, ' ').replace(/\|/g, ' or ')).join(', ') : 'none'}.</P>

      <H2>Requirements</H2>
      {requirements(id, edges).length === 0 ? <P dim>None: a starting point.</P> : requirements(id, edges).map((req, i) => (
        <Card key={i}>
          {req.options.length > 1 ? <P dim small>Any one of:</P> : null}
          {req.options.map((o) => (
            <Text key={o.skill} onPress={() => router.push(`/skill/${o.skill}`)} style={{ color: met(o.skill, o.mastery) ? t.jade : t.onPanel, fontFamily: font.regular, fontSize: 15 }}>
              {met(o.skill, o.mastery) ? '✓ ' : '○ '}{name(o.skill)}{o.mastery ? ' (Mastered, Tier III)' : ''}
            </Text>
          ))}
        </Card>
      ))}

      <H2>Unlocks</H2>
      {unlocks(id, edges).length === 0 ? <P dim>Nothing further on this line.</P> : unlocks(id, edges).map((c) => (
        <Text key={c} onPress={() => router.push(`/skill/${c}`)} style={{ color: t.ink, fontFamily: font.regular, fontSize: 15, paddingVertical: 4 }}>→ {name(c)}</Text>
      ))}

      {(() => {
        const sl = supportLinks(id, edges);
        if (!sl.helpedBy.length && !sl.helps.length) return null;
        return (
          <View>
            <H2>Support links</H2>
            {sl.helpedBy.map((x) => <P key={`b${x.skill}`} dim small>Helped by {name(x.skill)}{x.why ? `: ${x.why}` : ''}</P>)}
            {sl.helps.map((x) => <P key={`h${x.skill}`} dim small>Helps {name(x.skill)}{x.why ? `: ${x.why}` : ''}</P>)}
          </View>
        );
      })()}

      <ErrorBox message={error ?? tree.error} />
      {canFilm && !isEngine ? <Button title={status === 'passed' || status === 'dimmed' ? 'Film again (re-verify or go for Tier III)' : 'Record your video'} onPress={() => router.push(`/film/${id}`)} /> : null}
      {canFilm && isEngine ? <Button title="Report a benchmark" onPress={() => router.push({ pathname: '/log-activity', params: { benchmark: id } })} /> : null}
      <Button title={isGoal ? 'Remove from goals' : goals.length >= 3 ? 'Make this a goal (replaces your oldest)' : 'Make this a goal'} kind="ghost" onPress={toggleGoal} busy={busy} />

      {attempts.data && attempts.data.length > 0 ? <H2>Your videos</H2> : null}
      {attempts.data?.map((a) => (
        <Card key={a.id}>
          <P>{a.created_at.slice(0, 10)} · {a.status === 'approved' ? `Approved, Tier ${TIER[a.tier_awarded ?? 1]}` : a.status === 'pending' ? `Waiting for ${a.route === 'peer' ? 'peer review' : 'a coach'}` : a.status === 're_record' ? 'Re-record' : 'Rejected'}</P>
          {a.reason_code ? <P dim small>{REASON[a.reason_code] ?? a.reason_code}</P> : null}
          {a.status === 're_record' ? <Button title="Record again" kind="ghost" onPress={() => router.push(`/film/${id}`)} /> : null}
          {a.status === 'rejected' && !a.appealed_at && a.reason_code !== 'reused_clip' ? <Button title="Appeal to a coach (once)" kind="ghost" onPress={() => appeal(a.id)} /> : null}
        </Card>
      ))}
    </Screen>
  );
}
