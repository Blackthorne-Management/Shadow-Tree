// Rank, what's left for the next rank, domain ranks, this week's Tree bonus,
// weigh-ins, settings.
import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { checkRequirement, type CountedSkill } from '../../../../engine/rank.ts';
import { DOMAINS } from '../../../../engine/tree.ts';
import { Bar, Big, Button, Card, ErrorBox, Eyebrow, Field, H2, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { todayIn } from '../../lib/dates';
import { loadTree, useLoad } from '../../lib/hooks';
import { explain, supabase } from '../../lib/supabase';
import { font, useTheme } from '../../lib/theme';

interface Overview { rank: number; domain_ranks: Record<string, number>; bonus_this_week: number; placement_done: boolean; counted_sessions: number; is_coach: boolean }

export default function Me() {
  const { profile, session, signOut } = useAuth();
  const { ranks, byId } = useCatalog();
  const [weight, setWeight] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ov = useLoad(async () => {
    const { data, error } = await supabase.rpc('my_overview');
    if (error) throw error;
    return data as Overview;
  });
  const tree = useLoad(loadTree);
  const t = useTheme();
  if (!profile || !session) return null;
  const female = profile.sex === 'female';
  const rankName = (n: number) => {
    const r = ranks.find((x) => x.rank === n);
    return r ? `${female ? r.name_female : r.name_male} ${female ? r.kanji_female : r.kanji_male}` : '';
  };
  const meaning = (n: number) => {
    const r = ranks.find((x) => x.rank === n);
    return r ? (female ? r.meaning_female : r.meaning_male) : '';
  };
  const current = ov.data?.rank ?? 0;
  const next = ranks.find((r) => r.rank === current + 1);
  const counted: CountedSkill[] = (tree.data?.states ?? [])
    .filter((s) => s.status === 'passed' && s.tier)
    .map((s) => ({ skill_id: s.skill_id, domain: byId.get(s.skill_id)!.domain, ring: byId.get(s.skill_id)!.ring, tier: s.tier! }))
    .filter((c) => c.domain);
  const checks = next ? checkRequirement(next.requirement, counted, { placementDone: ov.data?.placement_done, firstWorkoutWithPhoto: (ov.data?.counted_sessions ?? 0) > 0 }) : [];

  const logWeight = async () => {
    setError(null); setMsg(null);
    const w = parseFloat(weight);
    if (!(w > 0)) return;
    const kg = profile.units === 'kg' ? w : w * 0.45359237;
    const { error } = await supabase.from('bodyweight_log').upsert({ user_id: session.user.id, logged_on: todayIn(profile.timezone), weight_kg: Math.round(kg * 100) / 100 });
    if (error) setError(explain(error)); else { setMsg('Weigh-in saved.'); setWeight(''); }
  };

  const metCount = checks.filter((c) => c.met).length;
  return (
    <Screen title={current > 0 ? rankName(current) : 'No rank yet'} eyebrow={`Rank ${current} of 10${current > 0 ? ` · ${meaning(current)}` : ''}`}>
      <ErrorBox message={ov.error ?? tree.error ?? error} />
      {next ? (
        <Card>
          <Eyebrow>Next rank</Eyebrow>
          <Big of={`/ ${checks.length || 1}`}>{metCount}</Big>
          <P>{rankName(next.rank)} · {meaning(next.rank)}</P>
          <Bar value={checks.length ? metCount / checks.length : 0} color={t.accent} />
          <P dim small>{next.requirement_text}</P>
          {checks.map((c) => (
            <Row key={c.label} style={{ justifyContent: 'space-between' }}>
              <Text style={{ fontFamily: font.regular, fontSize: 14, color: c.met ? t.jade : t.onPanel, flexShrink: 1 }}>{c.met ? '✓' : '○'}  {c.label}</Text>
              <Text style={{ fontFamily: font.regular, fontSize: 14, color: t.onPanelMuted, fontVariant: ['tabular-nums'] }}>{Math.min(c.have, c.need)} / {c.need}</Text>
            </Row>
          ))}
          <P dim small>Only passed skills count (claims don't), rusty skills don't count, no domain over 40%, Engine at most 2.</P>
        </Card>
      ) : null}
      <Card>
        <Eyebrow>Tree bonus this week</Eyebrow>
        <Big of="points">{ov.data?.bonus_this_week ?? 0}</Big>
        <P dim small>Added to your Shadow week, capped at 25% of your Shadow points.</P>
      </Card>
      <H2>Domain ranks</H2>
      <Row wrap gap={2}>
        {DOMAINS.map((d) => {
          const r = ov.data?.domain_ranks?.[d.id] ?? -1;
          return (
            <Card key={d.id} style={{ width: '31%', padding: 14, gap: 4 }}>
              <Eyebrow>{d.name}</Eyebrow>
              <Text style={{ fontFamily: font.light, fontSize: 26, color: r < 0 ? t.onPanelMuted : t.onPanel }}>{r < 0 ? '—' : `R${r}`}</Text>
            </Card>
          );
        })}
      </Row>
      <H2>Weigh-in</H2>
      <Row>
        <Field value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder={`Bodyweight (${profile.units})`} />
        <Button title="Save" onPress={logWeight} />
      </Row>
      {msg ? <P dim small>{msg}</P> : null}
      <P dim small>Bodyweight-ratio standards (like 1.5x BW) use a weigh-in within 14 days of the video.</P>
      <P dim small>Theme: {t.name}. It follows your Shadow theme; change it in Shadow under Me.</P>
      <Button title="Settings" kind="ghost" onPress={() => router.push('/settings')} />
      <Button title="Sign out" kind="ghost" onPress={signOut} />
    </Screen>
  );
}
