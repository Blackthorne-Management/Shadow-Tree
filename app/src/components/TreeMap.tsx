// Atlas: every skill on one map. Drag to move, pinch (or the + and − pill) to zoom,
// tap a skill to select it. Names appear once zoomed in; lines to other areas show
// only for the selected skill. Lines connect each skill to what it needs: thin for
// required, thick for "mastered first". Lines across areas are fainter. Optional
// support links stay on each skill's page so the map doesn't turn into a web.
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { DOMAINS } from '../../../engine/tree.ts';
import type { Edge, Skill } from '../../../engine/types.ts';
import { layoutTree } from '../lib/treeLayout';
import { font, useTheme } from '../lib/theme';
import type { Status } from '../lib/treeGraph';
import { HexNode } from './tree/Hex';

const NODE = 46;
const MIN = 0.12;
const MAX = 2.2;

export interface TreeMapProps {
  skills: Skill[];
  edges: Edge[];
  status: (id: string) => string;
  onGoalPath: (id: string) => boolean;
  onOpen: (id: string) => void;
  selected?: string | null;
}

export function TreeMap({ skills, edges, status, onGoalPath, onOpen, selected }: TreeMapProps) {
  const t = useTheme();
  const lay = useMemo(() => layoutTree(skills, edges, DOMAINS), [skills, edges]);
  const visible = useMemo(() => new Set(skills.map((s) => s.id)), [skills]);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const scale = useSharedValue(0.3);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startScale = useSharedValue(1);
  const [labels, setLabels] = useState(false);
  useAnimatedReaction(() => scale.value > 0.55, (on, prev) => { if (on !== prev) runOnJS(setLabels)(on); });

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
  const shown = edges.filter((e) => e.kind !== 'support' && (domainOf.get(e.parent) === domainOf.get(e.child) || e.parent === selected || e.child === selected) && visible.has(e.parent) && visible.has(e.child) && lay.nodes.has(e.parent) && lay.nodes.has(e.child));

  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: t.panel }} onLayout={onLayout}>
      <GestureDetector gesture={gesture}>
        <View style={{ flex: 1 }}>
          <Animated.View style={[{ width: lay.size, height: lay.size, transformOrigin: '0 0' }, mapStyle]}>
            <Svg width={lay.size} height={lay.size} style={{ position: 'absolute' }}>
              {lay.ringRadii.map((r, i) => (
                <Circle key={i} cx={lay.center} cy={lay.center} r={r} stroke={t.panelLine} strokeWidth={1.5} strokeDasharray="2 10" fill="none" />
              ))}
              {lay.ringRadii.map((r, i) => (
                <SvgText key={`l${i}`} x={lay.center} y={lay.center - r + 6} fill={t.onPanelMuted} fontSize={22} textAnchor="middle" opacity={0.6}>{`R${i}`}</SvgText>
              ))}
              {lay.areas.map((a) => {
                const p = (r: number) => ({ x: lay.center + r * Math.sin(a.from), y: lay.center - r * Math.cos(a.from) });
                const i = p(lay.ringRadii[0]! - 80), o = p(lay.ringRadii[5]! + 140);
                return <Line key={a.domain} x1={i.x} y1={i.y} x2={o.x} y2={o.y} stroke={t.panelLine} strokeWidth={1.5} />;
              })}
              {shown.map((e) => {
                const a = lay.nodes.get(e.parent)!, b = lay.nodes.get(e.child)!;
                const lit = status(e.parent) === 'passed' || status(e.parent) === 'claimed';
                const across = domainOf.get(e.parent) !== domainOf.get(e.child);
                return (
                  <Line key={`${e.parent}-${e.child}-${e.kind}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                    stroke={lit ? t.onPanel : t.onPanelMuted}
                    strokeOpacity={(lit ? 0.8 : 0.4) * (across ? 0.35 : 1)}
                    strokeWidth={e.kind === 'mastery' ? 4 : 2}
                    strokeDasharray={across ? '6 8' : undefined} />
                );
              })}
            </Svg>
            {lay.areas.map((a) => (
              <Text key={a.domain} style={{ position: 'absolute', left: a.x - 150, top: a.y - 22, width: 300, textAlign: 'center',
                fontFamily: font.medium, fontSize: 34, letterSpacing: 6, textTransform: 'uppercase', color: t.onPanelMuted }}>{a.name}</Text>
            ))}
            {skills.map((s) => {
              const p = lay.nodes.get(s.id);
              if (!p) return null;
              return (
                <View key={s.id} style={{ position: 'absolute', left: p.x - 48, top: p.y - (10 + NODE * 0.577) }}>
                  <HexNode id={s.id} name={s.name} status={status(s.id) as Status} tier={null} sex="male" size={NODE}
                    goal={onGoalPath(s.id)} selected={s.id === selected} hideName={!labels} onPress={() => onOpen(s.id)} />
                </View>
              );
            })}
          </Animated.View>
        </View>
      </GestureDetector>
      <View style={{ position: 'absolute', right: 10, top: 10, flexDirection: 'row', gap: 2, padding: 3, borderRadius: 999, backgroundColor: t.panel2, borderWidth: 1, borderColor: t.panelLine }}>
        {([['+', () => zoomBy(1.4)], ['−', () => zoomBy(1 / 1.4)], ['◎', () => home()], ['⤢', fit]] as [string, () => void][]).map(([l, f]) => (
          <Pressable key={l} onPress={f} accessibilityLabel={{ '+': 'Zoom in', '−': 'Zoom out', '◎': 'Back to the middle', '⤢': 'Show the whole map' }[l]}
            style={{ width: 38, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: t.onPanel, fontSize: 17, fontFamily: font.medium }}>{l}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
