// Focus view (the default): one star in the middle, what it needs below, what it
// opens above. Tap a star to re-center on it; its lines to the next stars draw out.
// The back arrow and the trail return. Only links within one area are drawn.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SKY, font, useTheme } from '../../lib/theme';
import { crossDomainNeeds, focusGraph } from '../../lib/treeGraph';
import { Edges } from './Edges';
import { BOX, NODE_W, StarNode } from './Star';
import { owned, type TreeModel } from './types';

function Mover({ x, y, w, top, children }: { x: number; y: number; w: number; top: number; children: React.ReactNode }) {
  const ax = useSharedValue(x - w / 2);
  const ay = useSharedValue(y - top);
  const op = useSharedValue(0);
  useEffect(() => {
    ax.value = withTiming(x - w / 2, { duration: 380 });
    ay.value = withTiming(y - top, { duration: 380 });
    op.value = withTiming(1, { duration: 380 });
  }, [x, y]);
  const style = useAnimatedStyle(() => ({ position: 'absolute', left: ax.value, top: ay.value, opacity: op.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function FocusView({ m, center, trail, onFocus, onBack, pulseId, igniteId }: {
  m: TreeModel; center: string; trail: string[]; onFocus: (id: string) => void; onBack: () => void;
  pulseId: string | null; igniteId?: string | null;
}) {
  const t = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const fit = box.h >= 4 * 112 + 30 ? 4 : 3;
  const g = useMemo(() => focusGraph(center, m.edges, m.byId, (id) => m.status(id) !== 'hidden', fit), [center, m, fit]);
  const draws = useRef(0);
  const drawKey = useMemo(() => ++draws.current, [center, igniteId]);

  const { pos, rows } = useMemo(() => {
    const p = new Map<string, { x: number; y: number }>();
    const rows: string[][] = [];
    if (!box.w) return { pos: p, rows };
    // As many stars per row as fit with readable names (3 on a phone).
    const per = Math.max(2, Math.floor(box.w / (NODE_W + 6)));
    if (g.grandchildren.length) rows.push(g.grandchildren.slice(0, per));
    if (g.children.length) rows.push(g.children.slice(0, per));
    rows.push([center]);
    if (g.parents.length) rows.push(g.parents.slice(0, per));
    const top = trail.length ? 96 : 64, bottom = box.h - 78;
    rows.forEach((row, ri) => {
      const y = rows.length === 1 ? box.h / 2 : top + ((bottom - top) * ri) / (rows.length - 1);
      row.forEach((id, i) => p.set(id, { x: (box.w * (i + 1)) / (row.length + 1), y }));
    });
    return { pos: p, rows };
  }, [g, box, center, trail.length]);

  const ids = [...pos.keys()];
  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const goalEdge = (a: string, b: string) => m.goal(a) && m.goal(b);
  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      {rows.map((row) => {
        const rings = new Set(row.map((id) => m.byId.get(id)!.ring));
        const y = pos.get(row[0]!)?.y;
        if (rings.size !== 1 || y === undefined) return null;
        return (
          <Text key={row.join()} pointerEvents="none" style={{ position: 'absolute', left: 12, top: y - 7, fontFamily: font.medium, fontSize: 10, letterSpacing: 1.6, color: SKY.dim, opacity: 0.8 }}>
            R{[...rings][0]}
          </Text>
        );
      })}
      <Edges width={box.w} height={box.h} edges={g.edges} pos={(id) => pos.get(id)} lit={(p) => owned(m.status(p))} goal={goalEdge}
        reach={{ up: 16, down: 56 }} drawFrom={center} drawKey={drawKey} drawDelay={igniteId === center ? 650 : 0} />
      {ids.map((id) => {
        const p = pos.get(id)!;
        const scale = id === center ? 1.3 : 1;
        const w = Math.max(NODE_W, BOX * scale);
        const s = m.byId.get(id)!;
        const needs = id === center ? crossDomainNeeds(id, m.edges, m.byId).map((n) => ({ id: n, label: `${n} ${m.byId.get(n)?.name ?? ''}` })) : undefined;
        return (
          <Mover key={id} x={p.x} y={p.y} w={w} top={(BOX * scale) / 2}>
            <StarNode id={id} name={s.name} ring={s.ring} status={m.status(id)} tier={m.tier(id)} best={m.best(id)} goal={m.goal(id)} sex={m.sex}
              scale={scale} selected={id === center} pulse={id === pulseId && id === center} ignite={id === igniteId && id === center}
              needs={needs} onNeed={onFocus} onPress={() => onFocus(id)} />
          </Mover>
        );
      })}
      {pulseId === center && pos.get(center) ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: pos.get(center)!.x + 40, top: pos.get(center)!.y - 12,
          paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: t.accent }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 11, color: t.accentInk }}>Start here</Text>
        </View>
      ) : null}
      {g.moreChildren > 0 && g.children.length && pos.get(g.children[0]!) ? (
        <View pointerEvents="none" style={{ position: 'absolute', right: 10, top: pos.get(g.children[0]!)!.y - 8 }}>
          <Text style={{ fontFamily: font.regular, fontSize: 11, color: SKY.dim }}>+{g.moreChildren} more</Text>
        </View>
      ) : null}
      {trail.length ? (
        <View style={{ position: 'absolute', left: 10, top: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable onPress={onBack} hitSlop={8} accessibilityLabel="Back"
            style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: SKY.pill, borderWidth: 1, borderColor: SKY.pillLine, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: SKY.text, fontSize: 18, marginTop: -2 }}>‹</Text>
          </Pressable>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.regular, fontSize: 12, color: SKY.dim }}>
            {trail.slice(-3).map((id) => m.byId.get(id)?.name ?? id).join('  ›  ')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
