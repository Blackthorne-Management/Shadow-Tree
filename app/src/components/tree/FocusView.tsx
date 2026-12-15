// Focus view (the default): one skill in the middle, what it needs below, what it
// opens above. Tap any skill to move the focus to it; the back arrow and the trail
// return. Only links within one area are drawn.
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { font, useTheme } from '../../lib/theme';
import { crossDomainNeeds, focusGraph } from '../../lib/treeGraph';
import { Edges } from './Edges';
import { HexNode } from './Hex';
import { owned, type TreeModel } from './types';

const PAD = 10;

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

export function FocusView({ m, center, trail, onFocus, onBack, pulseId }: {
  m: TreeModel; center: string; trail: string[]; onFocus: (id: string) => void; onBack: () => void; pulseId: string | null;
}) {
  const t = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const fit = box.h >= 4 * 116 + 30 ? 4 : 3;
  const g = useMemo(() => focusGraph(center, m.edges, m.byId, (id) => m.status(id) !== 'hidden', fit), [center, m, fit]);
  const edgeOp = useSharedValue(0);
  useEffect(() => { edgeOp.value = 0; edgeOp.value = withTiming(1, { duration: 450 }); }, [center]);
  const edgeStyle = useAnimatedStyle(() => ({ opacity: edgeOp.value }));

  const pos = useMemo(() => {
    const p = new Map<string, { x: number; y: number }>();
    if (!box.w) return p;
    const rows: string[][] = [];
    if (g.grandchildren.length) rows.push(g.grandchildren);
    if (g.children.length) rows.push(g.children);
    rows.push([center]);
    if (g.parents.length) rows.push(g.parents);
    const top = trail.length ? 92 : 62, bottom = box.h - 82;
    rows.forEach((row, ri) => {
      const y = rows.length === 1 ? box.h / 2 : top + ((bottom - top) * ri) / (rows.length - 1);
      row.forEach((id, i) => p.set(id, { x: (box.w * (i + 1)) / (row.length + 1), y }));
    });
    return p;
  }, [g, box, center, trail.length]);

  const ids = [...pos.keys()];
  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }, edgeStyle]} pointerEvents="none">
        <Edges width={box.w} height={box.h} edges={g.edges} pos={(id) => pos.get(id)} lit={(p) => owned(m.status(p))}
          reach={{ up: 34, down: 62 }} />
      </Animated.View>
      {ids.map((id) => {
        const p = pos.get(id)!;
        const size = id === center ? 66 : 50;
        const h = size * 1.1547;
        const w = Math.max(size + 2 * PAD, 96);
        const s = m.byId.get(id)!;
        const needs = id === center ? crossDomainNeeds(id, m.edges, m.byId).map((n) => ({ id: n, label: `${n} ${m.byId.get(n)?.name ?? ''}` })) : undefined;
        return (
          <Mover key={id} x={p.x} y={p.y} w={w} top={PAD + h / 2}>
            <HexNode id={id} name={s.name} status={m.status(id)} tier={m.tier(id)} best={m.best(id)} goal={m.goal(id)} sex={m.sex}
              size={size} selected={id === center} pulse={id === pulseId && id === center} needs={needs}
              onNeed={onFocus} onPress={() => onFocus(id)} />
          </Mover>
        );
      })}
      {pulseId === center && pos.get(center) ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: pos.get(center)!.x + 44, top: pos.get(center)!.y - 12,
          paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: t.accent }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 11, color: t.accentInk }}>Start here</Text>
        </View>
      ) : null}
      {g.moreChildren > 0 && pos.get(g.children[g.children.length - 1]!) ? (
        <View pointerEvents="none" style={{ position: 'absolute', right: 10, top: pos.get(g.children[0]!)!.y - 10 }}>
          <Text style={{ fontFamily: font.regular, fontSize: 11, color: t.onPanelMuted }}>+{g.moreChildren} more</Text>
        </View>
      ) : null}
      {trail.length ? (
        <View style={{ position: 'absolute', left: 10, top: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable onPress={onBack} hitSlop={8} accessibilityLabel="Back"
            style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.panel2, borderWidth: 1, borderColor: t.panelLine, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: t.onPanel, fontSize: 18, marginTop: -2 }}>‹</Text>
          </Pressable>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.regular, fontSize: 12, color: t.onPanelMuted }}>
            {trail.slice(-3).map((id) => m.byId.get(id)?.name ?? id).join('  ›  ')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
