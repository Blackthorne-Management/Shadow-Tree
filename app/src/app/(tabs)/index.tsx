// The skill tree: one map of every skill, rings from the middle outward, lines to
// what each skill needs. Drag, pinch or use the buttons; tap a skill to open it.
// Calisthenics-only mode hides barbell skills (the database leaves them out).
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { goalPath, heldTiers } from '../../../../engine/tree.ts';
import { TreeMap } from '../../components/TreeMap';
import { ErrorBox, Eyebrow, Loading, Row } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { loadTree, useLoad } from '../../lib/hooks';
import { font, statusColors, useTheme } from '../../lib/theme';

const STATUS_LABEL: Record<string, string> = { passed: 'Passed', claimed: 'Claimed', available: 'Open', dimmed: 'Rusty', locked: 'Locked' };

export default function TreeScreen() {
  const { profile } = useAuth();
  const { skills, edges } = useCatalog();
  const { data, error, loading } = useLoad(loadTree);
  const t = useTheme();
  const colors = statusColors(t, false);

  const stateOf = useMemo(() => new Map(data?.states.map((s) => [s.skill_id, s.status as string])), [data]);
  const shown = useMemo(() => skills.filter((s) => !data || stateOf.has(s.id)), [skills, data, stateOf]);
  const goalSet = useMemo(() => {
    const s = new Set<string>();
    if (!data) return s;
    const tiers = heldTiers(data.states);
    for (const g of profile?.goal_skills ?? []) goalPath(g, edges, tiers).path.forEach((x) => s.add(x));
    return s;
  }, [data, edges, profile?.goal_skills]);
  const passed = data?.states.filter((x) => x.status === 'passed' || x.status === 'dimmed').length ?? 0;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: t.paper }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: t.inkLine }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: font.regular, fontSize: 28, letterSpacing: -0.6, color: t.ink }}>Tree</Text>
          <Eyebrow>{passed} passed · {shown.length} skills</Eyebrow>
        </Row>
        <Row wrap gap={3}>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <Row key={k} gap={1}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors[k] }} />
              <Text style={{ fontFamily: font.regular, fontSize: 12, color: t.inkMuted }}>{v}</Text>
            </Row>
          ))}
          <Row gap={1}>
            <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: t.accent }} />
            <Text style={{ fontFamily: font.regular, fontSize: 12, color: t.inkMuted }}>Goal path</Text>
          </Row>
        </Row>
        <ErrorBox message={error} />
      </View>
      {loading && !data ? <Loading /> : (
        <View style={{ flex: 1, paddingBottom: 0 }}>
          <TreeMap skills={shown} edges={edges} status={(id) => stateOf.get(id) ?? 'locked'}
            onGoalPath={(id) => goalSet.has(id)} onOpen={(id) => router.push(`/skill/${id}`)} />
        </View>
      )}
    </SafeAreaView>
  );
}
