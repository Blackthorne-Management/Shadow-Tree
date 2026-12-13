// The skill tree: domain tabs, skills grouped by ring. Tap a skill for its standards,
// requirements, unlocks and support links. Calisthenics-only mode hides barbell skills
// (the database leaves them out of the member's tree).
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { goalPath, heldTiers } from '../../../../engine/tree.ts';
import { DOMAINS } from '../../../../engine/tree.ts';
import type { Domain } from '../../../../engine/types.ts';
import { Card, Chip, ErrorBox, Eyebrow, Loading, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { loadTree, TIER, useLoad } from '../../lib/hooks';
import { font, space, statusColors, useTheme } from '../../lib/theme';

const STATUS_LABEL: Record<string, string> = { passed: 'Passed', claimed: 'Claimed', available: 'Open', locked: 'Locked', dimmed: 'Rusty' };

export default function TreeScreen() {
  const { profile } = useAuth();
  const { skills, edges, byId } = useCatalog();
  const [domain, setDomain] = useState<Domain>('P');
  const { data, error, loading } = useLoad(loadTree);
  const t = useTheme();
  const statusColor = statusColors(t, false);

  const goalSet = useMemo(() => {
    const s = new Set<string>();
    if (!data) return s;
    const tiers = heldTiers(data.states);
    for (const g of profile?.goal_skills ?? []) goalPath(g, edges, tiers).path.forEach((x) => s.add(x));
    return s;
  }, [data, edges, profile?.goal_skills]);

  const visible = new Set(data?.states.map((s) => s.skill_id));
  const stateOf = new Map(data?.states.map((s) => [s.skill_id, s]));
  const inDomain = skills.filter((s) => s.domain === domain && visible.has(s.id));
  const counts = (d: Domain) => data?.states.filter((s) => byId.get(s.skill_id)?.domain === d && (s.status === 'passed' || s.status === 'dimmed')).length ?? 0;

  return (
    <Screen title="Tree" eyebrow={`Shadow Tree · ${data?.states.filter((x) => x.status === 'passed' || x.status === 'dimmed').length ?? 0} passed`}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
        {DOMAINS.filter((d) => skills.some((s) => s.domain === d.id && visible.has(s.id))).map((d) => (
          <Chip key={d.id} label={`${d.name} ${counts(d.id) || ''}`.trim()} active={domain === d.id} onPress={() => setDomain(d.id)} />
        ))}
      </ScrollView>
      <ErrorBox message={error} />
      {loading && !data ? <Loading /> : null}
      <Row wrap gap={3}>
        {Object.entries(STATUS_LABEL).map(([k, v]) => (
          <Row key={k} gap={1}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusColor[k] }} /><P dim small>{v}</P></Row>
        ))}
      </Row>
      {[0, 1, 2, 3, 4, 5].map((ring) => {
        const list = inDomain.filter((s) => s.ring === ring);
        if (!list.length) return null;
        return (
          <View key={ring} style={{ gap: space(2) }}>
            <Eyebrow style={{ marginTop: space(2), marginHorizontal: space(1) }}>Ring {ring}</Eyebrow>
            {list.map((s) => {
              const st = stateOf.get(s.id);
              const status = st?.status ?? 'locked';
              return (
                <Card light key={s.id} onPress={() => router.push(`/skill/${s.id}`)}
                  style={{ opacity: status === 'locked' ? 0.55 : 1, borderColor: status === 'locked' ? t.inkLine : t.ink }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Row gap={2} style={{ flexShrink: 1 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusColor[status] }} />
                      <Text style={{ fontFamily: font.medium, color: t.ink, fontSize: 15, flexShrink: 1 }}>{s.name}</Text>
                    </Row>
                    <Text style={{ fontFamily: font.medium, color: t.inkMuted, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>
                      {STATUS_LABEL[status]}{st?.tier ? ` · ${TIER[st.tier]}` : ''}
                    </Text>
                  </Row>
                  <P dim small>{s.id} · Pass: {s.pass}{goalSet.has(s.id) ? '  · on your goal path' : ''}</P>
                </Card>
              );
            })}
          </View>
        );
      })}
    </Screen>
  );
}
