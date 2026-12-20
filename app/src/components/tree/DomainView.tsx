// Domain view: one area as one constellation, growing upward (R0 at the bottom, R5 at
// the top). Rings are faint curved altitude lines. Only links inside the area are
// drawn; a prerequisite from another area shows as a "needs …" chip that jumps to it.
// Locked stars show their name only when selected or next to the selected star.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { DOMAINS } from '../../../../engine/tree.ts';
import type { Domain } from '../../../../engine/types.ts';
import { SKY, font } from '../../lib/theme';
import { crossDomainNeeds, domainLayout, sameDomainChildren, sameDomainParents } from '../../lib/treeGraph';
import { Edges, type EdgeIn } from './Edges';
import { BOX, NODE_W, StarNode } from './Star';
import { owned, type TreeModel } from './types';

const ROW = 118;

export function DomainView({ m, domain, selected, onSelect, onJump }: {
  m: TreeModel; domain: Domain; selected: string | null; onSelect: (id: string) => void; onJump: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const vRef = useRef<ScrollViewInstance>(null);
  const hRef = useRef<ScrollViewInstance>(null);
  const visible = useMemo(() => m.skills.filter((s) => m.status(s.id) !== 'hidden'), [m]);
  const lay = useMemo(() => domainLayout(domain, visible, m.edges, { minWidth: width, col: 104, row: ROW, pad: 36 }), [domain, visible, m.edges, width]);
  const [viewH, setViewH] = useState(0);
  const near = useMemo(() => {
    const s = new Set<string>();
    if (!selected) return s;
    s.add(selected);
    for (const e of sameDomainParents(selected, m.edges, m.byId)) s.add(e.parent);
    for (const c of sameDomainChildren(selected, m.edges, m.byId)) s.add(c);
    return s;
  }, [selected, m]);
  const edges: EdgeIn[] = useMemo(() => {
    const support = selected ? m.edges.filter((e) => e.kind === 'support' && (e.parent === selected || e.child === selected) && lay.nodes.has(e.parent) && lay.nodes.has(e.child))
      .map((e) => ({ parent: e.parent, child: e.child, mastery: false, support: true })) : [];
    // A link that climbs three or more rows (a skill that skips a ring) is drawn faint
    // unless it touches the selected star, so long lines don't crowd the sky.
    const long = (e: { parent: string; child: string }) => Math.abs(lay.nodes.get(e.parent)!.y - lay.nodes.get(e.child)!.y) >= 3 * ROW - 1;
    const main = lay.edges.map((e) => ({ ...e, faint: long(e) && e.parent !== selected && e.child !== selected && !(m.goal(e.parent) && m.goal(e.child)) }));
    return [...main, ...support];
  }, [lay, selected, m.edges]);
  // Keep the selected star in view (the bottom of the area when nothing is selected).
  useEffect(() => {
    if (!viewH) return;
    const p = (selected && lay.nodes.get(selected)) || null;
    const y = p ? p.y - viewH * 0.55 : lay.height;
    vRef.current?.scrollTo({ y: Math.max(0, Math.min(y, lay.height - viewH)), animated: false });
    if (p) hRef.current?.scrollTo({ x: Math.max(0, p.x - width / 2), animated: false });
  }, [selected, lay, viewH]);
  return (
    <ScrollView ref={vRef} style={{ flex: 1 }} onLayout={(e) => setViewH(e.nativeEvent.layout.height)}>
      <ScrollView ref={hRef} horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ width: lay.width, height: lay.height }}>
          <Svg width={lay.width} height={lay.height} style={{ position: 'absolute' }} pointerEvents="none">
            {lay.bands.map((r) => (
              <Path key={r.ring} d={`M0 ${r.top} Q${lay.width / 2} ${r.top + 26} ${lay.width} ${r.top}`} stroke={SKY.link} strokeOpacity={0.13} strokeWidth={1} fill="none" />
            ))}
          </Svg>
          {lay.bands.map((r) => (
            <Text key={r.ring} pointerEvents="none" style={{ position: 'absolute', left: 12, top: r.top + 6, fontFamily: font.medium, fontSize: 10, letterSpacing: 1.6, color: SKY.dim }}>
              R{r.ring}
            </Text>
          ))}
          <Edges width={lay.width} height={lay.height} edges={edges} pos={(id) => lay.nodes.get(id)} lit={(p) => owned(m.status(p))}
            goal={(a, b) => m.goal(a) && m.goal(b)} reach={{ up: 16, down: 50 }} drawFrom={selected} drawKey={0} />
          {[...lay.nodes].map(([id, p]) => {
            const s = m.byId.get(id)!;
            const st = m.status(id);
            const needs = crossDomainNeeds(id, m.edges, m.byId).map((n) => ({ id: n, label: `${n} ${m.byId.get(n)?.name ?? ''}` }));
            return (
              <View key={id} style={{ position: 'absolute', left: p.x - NODE_W / 2, top: p.y - BOX / 2 }}>
                <StarNode id={id} name={s.name} ring={s.ring} status={st} tier={m.tier(id)} best={m.best(id)} goal={m.goal(id)} sex={m.sex}
                  selected={id === selected} showName={st !== 'locked' || near.has(id)} needs={st !== 'locked' || near.has(id) ? needs : undefined}
                  onNeed={onJump} onPress={() => onSelect(id)} />
              </View>
            );
          })}
        </View>
      </ScrollView>
    </ScrollView>
  );
}

export const domainName = (d: Domain) => DOMAINS.find((x) => x.id === d)?.name ?? d;
