// Domain view: one area at a time, growing upward (R0 at the bottom, R5 at the top),
// rings as labelled rows. Only links inside the area are drawn; a prerequisite from
// another area shows as a "needs …" chip that jumps to it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { DOMAINS } from '../../../../engine/tree.ts';
import type { Domain } from '../../../../engine/types.ts';
import { font, useTheme } from '../../lib/theme';
import { crossDomainNeeds, domainLayout } from '../../lib/treeGraph';
import { Edges } from './Edges';
import { HexNode } from './Hex';
import { owned, type TreeModel } from './types';

const SIZE = 52;
const PAD = 10;

export function DomainView({ m, domain, selected, onSelect, onJump }: {
  m: TreeModel; domain: Domain; selected: string | null; onSelect: (id: string) => void; onJump: (id: string) => void;
}) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const vRef = useRef<ScrollViewInstance>(null);
  const hRef = useRef<ScrollViewInstance>(null);
  const visible = useMemo(() => m.skills.filter((s) => m.status(s.id) !== 'hidden'), [m]);
  const lay = useMemo(() => domainLayout(domain, visible, m.edges, { minWidth: width, col: 104, row: 150, pad: 36 }), [domain, visible, m.edges, width]);
  const h = SIZE * 1.1547;
  const w = 104;
  const [viewH, setViewH] = useState(0);
  // Keep the selected skill in view (the start of the area's tree when nothing is selected).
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
          {lay.bands.map((r) => (
            <View key={r.ring} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: r.top, height: r.bottom - r.top,
              borderTopWidth: 1, borderColor: t.panelLine, backgroundColor: r.ring % 2 ? 'rgba(255,255,255,0.025)' : 'transparent' }}>
              <Text style={{ position: 'absolute', left: 10, top: 6, fontFamily: font.medium, fontSize: 11, letterSpacing: 1.4, color: t.onPanelMuted }}>
                RING {r.ring}
              </Text>
            </View>
          ))}
          <Edges width={lay.width} height={lay.height} edges={lay.edges} pos={(id) => lay.nodes.get(id)} lit={(p) => owned(m.status(p))} reach={{ up: h / 2 + 2, down: h / 2 + 40 }} />
          {[...lay.nodes].map(([id, p]) => {
            const s = m.byId.get(id)!;
            const needs = crossDomainNeeds(id, m.edges, m.byId).map((n) => ({ id: n, label: `${n} ${m.byId.get(n)?.name ?? ''}` }));
            return (
              <View key={id} style={{ position: 'absolute', left: p.x - w / 2, top: p.y - (PAD + h / 2) }}>
                <HexNode id={id} name={s.name} status={m.status(id)} tier={m.tier(id)} best={m.best(id)} goal={m.goal(id)} sex={m.sex}
                  size={SIZE} selected={id === selected} needs={needs} onNeed={onJump} onPress={() => onSelect(id)} />
              </View>
            );
          })}
        </View>
      </ScrollView>
    </ScrollView>
  );
}

export const domainName = (d: Domain) => DOMAINS.find((x) => x.id === d)?.name ?? d;
