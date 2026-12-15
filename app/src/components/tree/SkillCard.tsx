// The card under the tree (like Kinetic's): name, tier and best result, what it opens
// next, what it needs, and one main button.
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { requirements } from '../../../../engine/tree.ts';
import { font, useTheme } from '../../lib/theme';
import { sameDomainChildren } from '../../lib/treeGraph';
import { Button } from '../ui';
import { owned, type TreeModel } from './types';

const TIER = ['', 'I', 'II', 'III'];
const LABEL: Record<string, string> = { passed: 'Passed', claimed: 'Claimed: verify with a video', available: 'Open: ready to train', dimmed: 'Rusty', locked: 'Locked', hidden: 'Hidden' };

export function SkillCard({ id, m, onGo }: { id: string; m: TreeModel; onGo: (id: string) => void }) {
  const t = useTheme();
  const s = m.byId.get(id);
  if (!s) return null;
  const st = m.status(id);
  const tier = m.tier(id);
  const best = m.best(id);
  const next = sameDomainChildren(id, m.edges, m.byId).filter((c) => m.status(c) !== 'hidden');
  const reqs = requirements(id, m.edges);
  const met = (o: { skill: string; mastery: boolean }) => owned(m.status(o.skill)) && (m.tier(o.skill) ?? 0) >= (o.mastery ? 3 : 1);
  const firstUnmet = reqs.map((r) => r.options).find((opts) => !opts.some(met))?.[0]?.skill;
  const engine = s.domain === 'E';
  const link = (cid: string, ok?: boolean, mastery?: boolean) => (
    <Pressable key={cid} onPress={() => onGo(cid)} hitSlop={4}
      style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: ok ? t.jade : t.panelLine }}>
      <Text numberOfLines={1} style={{ fontFamily: font.regular, fontSize: 12, color: ok ? t.jade : t.onPanel }}>{ok ? '✓ ' : ''}{m.byId.get(cid)?.name ?? cid}{mastery ? ' · Mastered' : ''}</Text>
    </Pressable>
  );
  let primary: { title: string; go: () => void };
  if (st === 'locked' && firstUnmet) primary = { title: `Start with ${m.byId.get(firstUnmet)?.name ?? firstUnmet}`, go: () => onGo(firstUnmet) };
  else if (engine) primary = { title: 'Report a benchmark', go: () => router.push({ pathname: '/log-activity', params: { benchmark: id } }) };
  else if (st === 'available') primary = { title: 'Record to unlock', go: () => router.push(`/film/${id}`) };
  else if (st === 'claimed') primary = { title: 'Record to verify', go: () => router.push(`/film/${id}`) };
  else primary = { title: 'Train this', go: () => router.push(`/skill/${id}`) };

  return (
    <View style={{ backgroundColor: t.panel2, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: t.panelLine,
      paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flexShrink: 1, gap: 2 }}>
          <Text numberOfLines={1} style={{ fontFamily: font.medium, fontSize: 17, color: t.onPanel }}>{s.name}</Text>
          <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: t.onPanelMuted }}>
            {s.id} · Ring {s.ring} · {LABEL[st]}{tier && owned(st) ? ` · Tier ${TIER[tier]}` : ''}{best && owned(st) ? ` · best ${best}` : ''}
          </Text>
        </View>
        <Pressable onPress={() => router.push(`/skill/${id}`)} hitSlop={8}>
          <Text style={{ fontFamily: font.medium, fontSize: 12, letterSpacing: 1, color: t.onPanelMuted }}>DETAILS ›</Text>
        </Pressable>
      </View>
      {next.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          <Text style={{ fontFamily: font.medium, fontSize: 11, letterSpacing: 1.2, color: t.onPanelMuted, width: 44 }}>NEXT</Text>
          {next.map((c) => link(c))}
        </ScrollView>
      ) : null}
      {reqs.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          <Text style={{ fontFamily: font.medium, fontSize: 11, letterSpacing: 1.2, color: t.onPanelMuted, width: 44 }}>NEEDS</Text>
          {reqs.map((r) => {
            const o = r.options.find(met) ?? r.options[0]!;
            return link(o.skill, met(o), o.mastery);
          })}
        </ScrollView>
      ) : <Text style={{ fontFamily: font.regular, fontSize: 12, color: t.onPanelMuted }}>A starting point: no prerequisites.</Text>}
      <Button title={primary.title} kind="accent" onPress={primary.go} />
    </View>
  );
}
