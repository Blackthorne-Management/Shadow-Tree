// One skill: standards (your sex, Tiers I-III), requirements, what it unlocks,
// support links, your status and videos, and the buttons to film it or set it as a goal.
import { router, useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { requirements, standardsFor, supportLinks, unlocks } from '../../../../engine/tree.ts';
import { Demo } from '../../components/media';
import { Button, Card, ErrorBox, H1, H2, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { loadTree, TIER, useLoad } from '../../lib/hooks';
import { explain, supabase } from '../../lib/supabase';
import { SKY, font, statusColors, useTheme } from '../../lib/theme';
import { SkyProvider } from '../../components/sky/Sky';
import { formatBest } from '../../lib/treeGraph';

const CAMERA: Record<string, string> = { side: 'Side view', front: 'Front view', front_or_side: 'Front or side view', none: 'No camera rule' };
const REASON: Record<string, string> = {
  out_of_frame: 'Out of frame', short_of_standard: 'Short of the standard', form_fault: 'Form fault', wrong_angle: 'Wrong camera angle',
  suspected_fake: 'Suspected fake', reused_clip: 'Reused clip',
};

interface Attempt { id: string; status: string; route: string; target_tier: number; tier_awarded: number | null; reason_code: string | null; created_at: string; appealed_at: string | null }

// The skill page is part of the tree, so it sits on the same night sky.
export default function SkillScreen() {
  return <SkyProvider><SkillBody /></SkyProvider>;
}

function SkillBody() {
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

  const reqs = requirements(id, edges);
  const opens = unlocks(id, edges);
  const chip = (sid: string, ok: boolean, extra = '') => (
    <Pressable key={sid} onPress={() => router.push(`/skill/${sid}`)} hitSlop={4}
      style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1.5, borderColor: ok ? t.jade : t.inkLine }}>
      <Text numberOfLines={1} style={{ fontFamily: font.regular, fontSize: 12.5, color: ok ? t.jade : t.ink }}>{ok ? '✓ ' : ''}{name(sid)}{extra}</Text>
    </Pressable>
  );
  const sc = statusColors(t, false)[status] ?? t.inkMuted;
  const best = formatBest(skill.metric, row?.best_value);
  const recordTitle = status === 'passed' || status === 'dimmed' ? 'Film again: re-verify or go for a higher tier' : status === 'claimed' ? 'Record to verify' : 'Record to unlock';
  return (
    <Screen>
      <Stack.Screen options={{ title: `${skill.id} · Ring ${skill.ring}`, headerStyle: { backgroundColor: SKY.bg }, headerTintColor: SKY.text, headerShadowVisible: false, contentStyle: { backgroundColor: SKY.bg } }} />
      <View style={{ gap: 2 }}>
        <Text style={{ fontFamily: font.regular, fontSize: 26, letterSpacing: -0.5, color: t.ink }}>{skill.name}</Text>
        <P dim small>{skill.domain_name ?? skill.domain} · {skill.mode === 'FW' ? 'Barbell' : skill.mode === 'WC' ? 'Weighted calisthenics' : 'Bodyweight'} · {CAMERA[skill.camera ?? 'side']}</P>
      </View>
      <Row gap={3} style={{ alignItems: 'flex-start' }}>
        {!isEngine ? <Demo skillId={skill.id} name={skill.name} width="42%" style={{ alignSelf: 'flex-start' }} /> : null}
        <View style={{ flex: 1, gap: 10 }}>
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: sc }}>
            <Text style={{ fontFamily: font.medium, fontSize: 12, color: sc }}>
              {status === 'hidden' ? 'Hidden (calisthenics only)' : status === 'dimmed' ? 'Rusty' : status[0]!.toUpperCase() + status.slice(1)}{st?.tier ? ` · Tier ${TIER[st.tier]}` : ''}{best ? ` · best ${best}` : ''}
            </Text>
          </View>
          {std.map((s, i) => (
            <View key={i} style={{ gap: 1 }}>
              <Text style={{ fontFamily: font.medium, fontSize: 10.5, letterSpacing: 1.3, color: (st?.tier ?? 0) > i ? t.jade : t.inkMuted }}>
                {i === 0 ? 'PASS · TIER I' : i === 1 ? 'TIER II' : 'MASTERED · TIER III'}{(st?.tier ?? 0) > i ? ' ✓' : ''}
              </Text>
              <Text style={{ fontFamily: font.regular, fontSize: 14, lineHeight: 18, color: t.ink }}>{s?.text ?? '—'}</Text>
            </View>
          ))}
        </View>
      </Row>
      <View style={{ gap: 6 }}>
        <Text style={{ fontFamily: font.medium, fontSize: 10.5, letterSpacing: 1.3, color: t.inkMuted }}>NEEDS</Text>
        {reqs.length === 0 ? <P dim small>Nothing: a starting point.</P> : (
          <Row wrap gap={1.5}>
            {reqs.map((req) => req.options.length > 1
              ? <Row key={req.options.map((o) => o.skill).join()} gap={1} wrap>{req.options.map((o, k) => <Row key={o.skill} gap={1}>{k ? <P dim small>or</P> : null}{chip(o.skill, met(o.skill, o.mastery), o.mastery ? ' (III)' : '')}</Row>)}</Row>
              : chip(req.options[0]!.skill, met(req.options[0]!.skill, req.options[0]!.mastery), req.options[0]!.mastery ? ' (III)' : ''))}
          </Row>
        )}
      </View>
      <View style={{ gap: 6 }}>
        <Text style={{ fontFamily: font.medium, fontSize: 10.5, letterSpacing: 1.3, color: t.inkMuted }}>OPENS</Text>
        {opens.length === 0 ? <P dim small>Nothing further on this line.</P> : <Row wrap gap={1.5}>{opens.map((c) => chip(c, false))}</Row>}
      </View>
      <ErrorBox message={error ?? tree.error} />
      {canFilm && !isEngine ? <Button title={recordTitle} onPress={() => router.push(`/film/${id}`)} /> : null}
      {canFilm && isEngine ? <Button title="Report a benchmark" onPress={() => router.push({ pathname: '/log-activity', params: { benchmark: id } })} /> : null}
      {!canFilm && status === 'locked' ? <P dim small>Locked: pass what it needs first, then film it.</P> : null}

      <H2>More</H2>
      {row?.via === 'placement' ? <P dim small>Claimed at placement. A video makes it count for points and rank.</P> : null}
      {row?.last_verified_at ? <P dim small>Last verified {row.last_verified_at.slice(0, 10)}{row.last_trained_at ? ` · last trained ${row.last_trained_at.slice(0, 10)}` : ''}</P> : null}
      <P dim small>Gear: {skill.equipment.length ? skill.equipment.map((e) => e.replace(/_/g, ' ').replace(/\|/g, ' or ')).join(', ') : 'none'}.</P>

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
