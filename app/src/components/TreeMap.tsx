// The skill tree as one map: drag to move, pinch (or the + and − buttons) to zoom,
// tap a skill to open it. Lines connect each skill to what it needs: thin for
// required, thick for "mastered first". Lines across areas are fainter. Optional
// support links stay on each skill's page so the map doesn't turn into a web.
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { DOMAINS } from '../../../engine/tree.ts';
import type { Edge, Skill } from '../../../engine/types.ts';
import { layoutTree } from '../lib/treeLayout';
import { font, statusColors, useTheme } from '../lib/theme';

const NODE = 46;
const MIN = 0.12;
const MAX = 2.2;

export interface TreeMapProps {
  skills: Skill[];
  edges: Edge[];
  status: (id: string) => string;
  onGoalPath: (id: string) => boolean;
  onOpen: (id: string) => void;
}

export function TreeMap({ skills, edges, status, onGoalPath, onOpen }: TreeMapProps) {
  const t = useTheme();
  const colors = statusColors(t, false);
  const lay = useMemo(() => layoutTree(skills, edges, DOMAINS), [skills, edges]);
  const visible = useMemo(() => new Set(skills.map((s) => s.id)), [skills]);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const scale = useSharedValue(0.3);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startScale = useSharedValue(1);

  // Open zoomed in on where the member is: the skills they can train next.
  const focusPoint = useMemo(() => {
    const pick = (f: (st: string) => boolean) => skills.map((s) => s.id).filter((id) => f(status(id)) && lay.nodes.has(id));
    let ids = pick((st) => st === 'available');
    if (!ids.length) ids = pick((st) => st === 'claimed' || st === 'passed');
    if (!ids.length) ids = skills.filter((s) => s.ring === 0).map((s) => s.id);
    const ps = ids.map((id) => lay.nodes.get(id)!).filter(Boolean);
    if (!ps.length) return { x: lay.center, y: lay.center };
    return { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.y, 0) / ps.length };
  }, [skills, lay, status]);
  const home = (s = 0.75) => {
    scale.value = withTiming(s);
    tx.value = withTiming(box.w / 2 - focusPoint.x * s);
    ty.value = withTiming(box.h / 2 - focusPoint.y * s);
  };
  const fit = () => {
    const s = Math.max(MIN, Math.min(box.w, box.h) / lay.size);
    scale.value = withTiming(s);
    tx.value = withTiming(box.w / 2 - lay.center * s);
    ty.value = withTiming(box.h / 2 - lay.center * s);
  };
  const zoomBy = (k: number) => {
    const s = Math.max(MIN, Math.min(MAX, scale.value * k));
    const cx = box.w / 2, cy = box.h / 2;
    tx.value = withTiming(cx - (s / scale.value) * (cx - tx.value));
    ty.value = withTiming(cy - (s / scale.value) * (cy - ty.value));
    scale.value = withTiming(s);
  };
  useEffect(() => { if (box.w) home(); }, [box.w, box.h, lay.size]);

  const pan = Gesture.Pan().minDistance(4).onChange((e) => {
    tx.value += e.changeX;
    ty.value += e.changeY;
  });
  const pinch = Gesture.Pinch()
    .onStart(() => { startScale.value = scale.value; })
    .onChange((e) => {
      const s = Math.max(MIN, Math.min(MAX, scale.value * e.scaleChange));
      const k = s / scale.value;
      tx.value = e.focalX - k * (e.focalX - tx.value);
      ty.value = e.focalY - k * (e.focalY - ty.value);
      scale.value = s;
    });
  const gesture = Gesture.Simultaneous(pan, pinch);
  const mapStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const domainOf = useMemo(() => new Map(skills.map((s) => [s.id, s.domain])), [skills]);
  const shown = edges.filter((e) => e.kind !== 'support' && visible.has(e.parent) && visible.has(e.child) && lay.nodes.has(e.parent) && lay.nodes.has(e.child));

  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: t.paper }} onLayout={onLayout}>
      <GestureDetector gesture={gesture}>
        <View style={{ flex: 1 }}>
          <Animated.View style={[{ width: lay.size, height: lay.size, transformOrigin: '0 0' }, mapStyle]}>
            <Svg width={lay.size} height={lay.size} style={{ position: 'absolute' }}>
              {lay.ringRadii.map((r, i) => (
                <Circle key={i} cx={lay.center} cy={lay.center} r={r} stroke={t.inkLine} strokeWidth={1.5} strokeDasharray="2 10" fill="none" />
              ))}
              {lay.ringRadii.map((r, i) => (
                <SvgText key={`l${i}`} x={lay.center} y={lay.center - r + 6} fill={t.inkMuted} fontSize={22} textAnchor="middle" opacity={0.6}>{`R${i}`}</SvgText>
              ))}
              {lay.areas.map((a) => {
                const p = (r: number) => ({ x: lay.center + r * Math.sin(a.from), y: lay.center - r * Math.cos(a.from) });
                const i = p(lay.ringRadii[0]! - 80), o = p(lay.ringRadii[5]! + 140);
                return <Line key={a.domain} x1={i.x} y1={i.y} x2={o.x} y2={o.y} stroke={t.inkLine} strokeWidth={1.5} />;
              })}
              {shown.map((e) => {
                const a = lay.nodes.get(e.parent)!, b = lay.nodes.get(e.child)!;
                const lit = status(e.parent) === 'passed' || status(e.parent) === 'claimed';
                const across = domainOf.get(e.parent) !== domainOf.get(e.child);
                return (
                  <Line key={`${e.parent}-${e.child}-${e.kind}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                    stroke={lit ? t.ink : t.inkMuted}
                    strokeOpacity={(lit ? 0.8 : 0.4) * (across ? 0.35 : 1)}
                    strokeWidth={e.kind === 'mastery' ? 4 : 2}
                    strokeDasharray={across ? '6 8' : undefined} />
                );
              })}
            </Svg>
            {lay.areas.map((a) => (
              <Text key={a.domain} style={{ position: 'absolute', left: a.x - 150, top: a.y - 22, width: 300, textAlign: 'center',
                fontFamily: font.medium, fontSize: 34, letterSpacing: 6, textTransform: 'uppercase', color: t.inkMuted }}>{a.name}</Text>
            ))}
            <Text style={{ position: 'absolute', left: lay.center - 160, top: lay.center - 30, width: 320, textAlign: 'center',
              fontFamily: font.light, fontSize: 44, color: t.ink }}>Shadow Tree</Text>
            {skills.map((s) => {
              const p = lay.nodes.get(s.id);
              if (!p) return null;
              const st = status(s.id);
              const c = colors[st] ?? t.inkMuted;
              const solid = st === 'passed' || st === 'claimed';
              const goal = onGoalPath(s.id);
              return (
                <Pressable key={s.id} onPress={() => onOpen(s.id)} hitSlop={8}
                  style={{ position: 'absolute', left: p.x - 50, top: p.y - NODE / 2, width: 100, alignItems: 'center', opacity: st === 'locked' ? 0.5 : 1 }}>
                  <View style={{ width: NODE, height: NODE, borderRadius: NODE / 2, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: solid ? c : t.paper, borderWidth: goal ? 4 : 2.5, borderColor: goal ? t.accent : c }}>
                    <Text style={{ fontFamily: font.semibold, fontSize: 13, color: solid ? t.paper : c }}>{s.id}</Text>
                  </View>
                  <Text numberOfLines={2} style={{ marginTop: 4, fontFamily: font.regular, fontSize: 11.5, lineHeight: 14, color: t.ink, textAlign: 'center' }}>{s.name}</Text>
                </Pressable>
              );
            })}
          </Animated.View>
        </View>
      </GestureDetector>
      <View style={{ position: 'absolute', right: 12, bottom: 110, gap: 8 }}>
        {([['+', () => zoomBy(1.4)], ['−', () => zoomBy(1 / 1.4)], ['◎', () => home()], ['⤢', fit]] as [string, () => void][]).map(([l, f]) => (
          <Pressable key={l} onPress={f} accessibilityLabel={{ '+': 'Zoom in', '−': 'Zoom out', '◎': 'Back to the middle', '⤢': 'Show the whole map' }[l]}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.panel, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: t.onPanel, fontSize: 20, fontFamily: font.medium }}>{l}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
