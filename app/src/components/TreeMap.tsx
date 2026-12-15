// Seiza (星座, constellation): the whole sky. Each of the 11 areas is a constellation,
// rings are faint altitude circles (R0 in the middle). Drag to move, pinch (or the pill)
// to zoom, tap a star to select it. Names appear once zoomed in. Lines never cross
// between areas (those needs are chips on the skill); support links show, dotted, only
// for the selected star.
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { type SharedValue, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { DOMAINS } from '../../../engine/tree.ts';
import type { Edge, Skill } from '../../../engine/types.ts';
import { layoutTree } from '../lib/treeLayout';
import { SKY, font } from '../lib/theme';
import type { Status } from '../lib/treeGraph';
import { Edges, type EdgeIn } from './tree/Edges';
import { BOX, NODE_W, StarNode } from './tree/Star';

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
  sex?: 'male' | 'female';
  tier?: (id: string) => number | null;
  /** Shown over the sky when the member has no stars yet. */
  empty?: boolean;
}

/** A constellation's name, drawn at screen size (small spaced caps) so it reads at any zoom. */
function AreaLabel({ name, x, y, tx, ty, scale, near }: { name: string; x: number; y: number; tx: SharedValue<number>; ty: SharedValue<number>; scale: SharedValue<number>; near: boolean }) {
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value + x * scale.value - 90 }, { translateY: ty.value + y * scale.value - 8 }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: 180, alignItems: 'center' }, st]}>
      <Text style={{ fontFamily: font.medium, fontSize: 9.5, letterSpacing: 2.6, textTransform: 'uppercase', color: SKY.text, opacity: near ? 0.8 : 0.45, textAlign: 'center' }}>{name}</Text>
    </Animated.View>
  );
}

export function TreeMap({ skills, edges, status, onGoalPath, onOpen, selected, sex = 'male', tier, empty }: TreeMapProps) {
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
  useEffect(() => { if (box.w) fit(); }, [box.w, box.h, lay.size]);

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
  const shown: EdgeIn[] = useMemo(() => edges.filter((e) => domainOf.get(e.parent) === domainOf.get(e.child) && visible.has(e.parent) && visible.has(e.child)
      && (e.kind !== 'support' || e.parent === selected || e.child === selected))
    .map((e) => ({ parent: e.parent, child: e.child, mastery: e.kind === 'mastery', support: e.kind === 'support' })), [edges, domainOf, visible, selected]);
  const lit = (p: string) => ['passed', 'claimed', 'dimmed'].includes(status(p));

  return (
    <View style={{ flex: 1, overflow: 'hidden' }} onLayout={onLayout}>
      <GestureDetector gesture={gesture}>
        <View style={{ flex: 1 }}>
          <Animated.View style={[{ width: lay.size, height: lay.size, transformOrigin: '0 0' }, mapStyle]}>
            <Svg width={lay.size} height={lay.size} style={{ position: 'absolute' }}>
              {lay.ringRadii.map((r, i) => (
                <Circle key={i} cx={lay.center} cy={lay.center} r={r - 60} stroke={SKY.link} strokeOpacity={0.1} strokeWidth={1.5} fill="none" />
              ))}
              {lay.ringRadii.map((r, i) => (
                <SvgText key={`l${i}`} x={lay.center + 8} y={lay.center - r + 54} fill={SKY.dim} fontSize={18} letterSpacing={3} opacity={0.7}>{`R${i}`}</SvgText>
              ))}
            </Svg>
            <Edges width={lay.size} height={lay.size} edges={shown} pos={(id) => lay.nodes.get(id)} lit={lit}
              goal={(a, b) => onGoalPath(a) && onGoalPath(b)} reach={{ up: 10, down: 10 }} drawFrom={selected} drawKey={0} />
            {skills.map((s) => {
              const p = lay.nodes.get(s.id);
              if (!p) return null;
              return (
                <View key={s.id} style={{ position: 'absolute', left: p.x - NODE_W / 2, top: p.y - BOX / 2 }}>
                  <StarNode id={s.id} name={s.name} ring={s.ring} status={status(s.id) as Status} tier={tier?.(s.id) ?? null} sex={sex}
                    goal={onGoalPath(s.id)} selected={s.id === selected} showName={labels || s.id === selected} onPress={() => onOpen(s.id)} />
                </View>
              );
            })}
          </Animated.View>
        </View>
      </GestureDetector>
      {lay.areas.map((a) => <AreaLabel key={a.domain} name={a.name} x={a.x} y={a.y} tx={tx} ty={ty} scale={scale} near={labels} />)}
      <View pointerEvents="none" style={{ position: 'absolute', left: 14, top: 14 }}>
        <Text style={{ fontFamily: font.regular, fontSize: 15, color: SKY.text, opacity: 0.85 }}>星座</Text>
        <Text style={{ fontFamily: font.medium, fontSize: 9.5, letterSpacing: 2.4, color: SKY.dim }}>SEIZA</Text>
      </View>
      {empty ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, bottom: 18, alignItems: 'center' }}>
          <Text style={{ fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: SKY.text, textAlign: 'center', opacity: 0.9 }}>
            Every skill is a star. Your rank is the tree that grows beneath them.
          </Text>
        </View>
      ) : null}
      <View style={{ position: 'absolute', right: 10, top: 10, flexDirection: 'row', gap: 2, padding: 3, borderRadius: 999, backgroundColor: SKY.pill, borderWidth: 1, borderColor: SKY.pillLine }}>
        {([['+', () => zoomBy(1.4)], ['−', () => zoomBy(1 / 1.4)], ['◎', () => home()], ['⤢', fit]] as [string, () => void][]).map(([l, f]) => (
          <Pressable key={l} onPress={f} accessibilityLabel={{ '+': 'Zoom in', '−': 'Zoom out', '◎': 'Back to the middle', '⤢': 'Show the whole map' }[l]}
            style={{ width: 38, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: SKY.text, fontSize: 17, fontFamily: font.medium }}>{l}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
