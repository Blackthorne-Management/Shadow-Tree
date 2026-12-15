// Skills drawn as stars on the night sky.
//  - locked: small dim star; available: brighter star with a slow pulsing halo;
//  - claimed: hollow star outline + "verify" dot; passed: bright star in a hexagon frame
//    holding the tier emblem; mastered (Tier III): plus a 4-point flare; rusty: amber;
//  - goal path: accent ring. Stars grow a little with the ring, so harder skills shine more.
// Halos are a pre-rendered glow sprite (assets/sky/glow.png), never a live blur.
// The emblems are simple placeholders until the emblem art is chosen (open decision).
import { useEffect } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path, Polygon } from 'react-native-svg';
import { SKY, font, useTheme } from '../../lib/theme';
import type { Status } from '../../lib/treeGraph';

export const GLOW = require('../../../assets/sky/glow.png');
export const BOX = 56; // the star's square; its center is the skill's point on the map
export const NODE_W = 104;

export const hexPoints = (w: number, cx: number, cy: number) => {
  const r = (w * 1.1547) / 2;
  return [0, 1, 2, 3, 4, 5].map((i) => { const a = (Math.PI / 3) * i - Math.PI / 2; return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`; }).join(' ');
};
const starPoints = (cx: number, cy: number, R: number, r: number, n = 5) =>
  Array.from({ length: n * 2 }, (_, i) => { const a = (Math.PI / n) * i - Math.PI / 2; const k = i % 2 ? r : R; return `${cx + k * Math.cos(a)},${cy + k * Math.sin(a)}`; }).join(' ');
const flare = (cx: number, cy: number, L: number, w: number) =>
  `M${cx} ${cy - L} L${cx + w} ${cy} L${cx} ${cy + L} L${cx - w} ${cy}Z M${cx - L} ${cy} L${cx} ${cy - w} L${cx + L} ${cy} L${cx} ${cy + w}Z`;

/** Tier emblem in a 24×24 box. Grayscale plus one accent, like Shadow's emblems. */
export function Emblem({ sex, tier, color, accent }: { sex: 'male' | 'female'; tier: number; color: string; accent: string }) {
  if (sex === 'female') {
    const petals = (r: number, d: number) => [0, 1, 2, 3, 4].map((i) => {
      const a = (2 * Math.PI * i) / 5 - Math.PI / 2;
      return <Circle key={`${r}${i}`} cx={12 + d * Math.cos(a)} cy={12 + d * Math.sin(a)} r={r} fill={color} />;
    });
    if (tier <= 1) return <G><Path d="M12 5 C15.5 9 15.5 13.5 12 17 C8.5 13.5 8.5 9 12 5Z" fill={color} /><Path d="M12 17 V21" stroke={color} strokeWidth={1.6} /><Circle cx={12} cy={11} r={1.3} fill={accent} /></G>;
    if (tier === 2) return <G>{petals(3.2, 4.6)}<Circle cx={12} cy={12} r={2} fill={accent} /></G>;
    return <G>{petals(3.9, 6)}{petals(2.2, 3)}<Circle cx={12} cy={12} r={2.2} fill={accent} /></G>;
  }
  if (tier <= 1) return <G><Path d="M12 21 V12" stroke={color} strokeWidth={1.8} /><Path d="M12 13 C8 13 6 10.5 6 8 C9.5 8 12 10 12 13Z" fill={color} /><Path d="M12 12.5 C16 12.5 18 10 18 7.5 C14.5 7.5 12 9.5 12 12.5Z" fill={color} /><Circle cx={12} cy={21} r={1.2} fill={accent} /></G>;
  if (tier === 2) return <G><Path d="M12 21.5 V5" stroke={color} strokeWidth={1.8} /><Path d="M12 16 C8.5 16 6.5 13.5 6.5 11.5 C9.5 11.5 12 13 12 16Z M12 15 C15.5 15 17.5 12.5 17.5 10.5 C14.5 10.5 12 12 12 15Z M12 10 C9 10 7.5 7.8 7.5 6 C10 6 12 7.5 12 10Z M12 9 C15 9 16.5 6.8 16.5 5 C14 5 12 6.5 12 9Z" fill={color} /><Circle cx={12} cy={5} r={1.3} fill={accent} /></G>;
  return <G><Path d="M11 21.5 H13 V14 H11Z" fill={color} /><Circle cx={12} cy={9.5} r={5.2} fill={color} /><Circle cx={7.6} cy={12} r={3.6} fill={color} /><Circle cx={16.4} cy={12} r={3.6} fill={color} /><Circle cx={14.2} cy={8} r={1.3} fill={accent} /></G>;
}

export interface StarProps {
  id: string;
  name: string;
  ring: number;
  status: Status;
  tier: number | null;
  best?: string | null;
  goal?: boolean;
  sex: 'male' | 'female';
  /** 1 = normal; the focused star is drawn a little larger. */
  scale?: number;
  selected?: boolean;
  pulse?: boolean;
  ignite?: boolean;
  showName?: boolean;
  needs?: { id: string; label: string }[];
  onPress?: () => void;
  onNeed?: (id: string) => void;
}

function Halo({ size, color, opacity, breathe }: { size: number; color: string; opacity: number; breathe?: boolean }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => { v.value = breathe && !reduce ? withRepeat(withTiming(1, { duration: 2400 }), -1, true) : 0; }, [breathe, reduce]);
  const st = useAnimatedStyle(() => ({ opacity: opacity * (0.65 + 0.35 * v.value), transform: [{ scale: 0.9 + 0.2 * v.value }] }));
  return <Animated.Image source={GLOW} tintColor={color} style={[{ position: 'absolute', width: size, height: size }, st]} />;
}

/** The unlock moment: a bright flare that swells and fades. */
function Ignite({ size }: { size: number }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => { v.value = 0; v.value = withSequence(withTiming(1, { duration: reduce ? 1 : 420 }), withTiming(2, { duration: reduce ? 1 : 900 })); }, []);
  const st = useAnimatedStyle(() => ({ opacity: v.value <= 1 ? v.value : Math.max(0, 2 - v.value), transform: [{ scale: 0.4 + v.value * 1.1 }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, alignItems: 'center', justifyContent: 'center' }, st]}>
      <Image source={GLOW} tintColor="#fffbe8" style={{ position: 'absolute', width: size, height: size }} />
      <Svg width={size} height={size}><Path d={flare(size / 2, size / 2, size / 2, size * 0.05)} fill="#fffbe8" /></Svg>
    </Animated.View>
  );
}

export function StarNode({ id, name, ring, status, tier, best, goal, sex, scale = 1, selected, pulse, ignite, showName = true, needs, onPress, onNeed }: StarProps) {
  const t = useTheme();
  const box = BOX * scale;
  const c = box / 2;
  const grow = 1 + ring * 0.09; // harder rings: bigger, brighter stars
  const have = status === 'passed' || status === 'claimed' || status === 'dimmed';
  const mastered = (status === 'passed' || status === 'dimmed') && (tier ?? 0) >= 3;
  const starCol = status === 'dimmed' ? t.amber : SKY.star;
  const core = (status === 'locked' ? 2.2 : 3.2) * grow * scale;
  const hexW = (26 + ring * 1.6) * scale;
  const outer = status === 'passed' || status === 'dimmed' ? hexW * 0.58 : status === 'claimed' ? core * 3 : core * 2.2;
  const p = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => { p.value = pulse && !reduce ? withRepeat(withTiming(1, { duration: 1600 }), -1, false) : 0; }, [pulse, reduce]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse ? 0.8 * (1 - p.value) : 0, transform: [{ scale: 1 + p.value * 0.8 }] }));
  const label = status === 'locked' ? 'locked' : status;
  return (
    <Pressable onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${name}, ${label}`}
      style={{ alignItems: 'center', width: Math.max(NODE_W, box) }}>
      <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
        {status === 'available' ? <Halo size={core * 11} color="#cfe0ff" opacity={0.55} breathe /> : null}
        {status === 'passed' || status === 'dimmed' ? <Halo size={hexW * 2.3} color={starCol} opacity={mastered ? 0.5 : 0.32} /> : null}
        {status === 'claimed' ? <Halo size={core * 8} color="#cfe0ff" opacity={0.18} /> : null}
        {status === 'locked' && ring <= 1 ? <Halo size={core * 6} color="#9aa6d6" opacity={0.12} /> : null}
        {mastered ? (
          <Svg width={box * 1.7} height={box * 1.7} style={{ position: 'absolute' }} pointerEvents="none">
            <Path d={flare(box * 0.85, box * 0.85, box * 0.85, box * 0.04)} fill={starCol} opacity={0.8} />
          </Svg>
        ) : null}
        {pulse ? (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: outer * 2 + 8, height: outer * 2 + 8, borderRadius: outer + 4, borderWidth: 2, borderColor: t.accent }, pulseStyle]} />
        ) : null}
        <Svg width={box} height={box}>
          {goal ? <Circle cx={c} cy={c} r={outer + 5} fill="none" stroke={t.accent} strokeWidth={1.8} /> : null}
          {selected ? <Circle cx={c} cy={c} r={outer + (goal ? 10 : 6)} fill="none" stroke={SKY.text} strokeOpacity={0.7} strokeWidth={1} strokeDasharray="2 4" /> : null}
          {status === 'locked' ? <Circle cx={c} cy={c} r={core} fill={SKY.starDim} /> : null}
          {status === 'available' ? (
            <G>
              <Circle cx={c} cy={c} r={core * 1.9} fill="#cfe0ff" opacity={0.22} />
              <Circle cx={c} cy={c} r={core} fill={SKY.star} />
            </G>
          ) : null}
          {status === 'claimed' ? <Polygon points={starPoints(c, c, core * 3, core * 1.25)} fill="none" stroke={SKY.star} strokeWidth={1.3} strokeLinejoin="round" /> : null}
          {status === 'passed' || status === 'dimmed' ? (
            <G>
              <Polygon points={hexPoints(hexW, c, c)} fill={SKY.bg} stroke={starCol} strokeWidth={1.4} />
              <G x={c - hexW * 0.34} y={c - hexW * 0.34} scale={(hexW * 0.68) / 24}>
                <Emblem sex={sex} tier={tier ?? 1} color={starCol} accent={t.accent} />
              </G>
            </G>
          ) : null}
        </Svg>
        {status === 'claimed' ? (
          <View style={{ position: 'absolute', top: c - core * 3 - 2, left: c + core * 2, width: 9, height: 9, borderRadius: 5, backgroundColor: t.amber, borderWidth: 1.5, borderColor: SKY.bg }} />
        ) : null}
        {best && (status === 'passed' || status === 'dimmed') ? (
          <View style={{ position: 'absolute', bottom: Math.max(0, c - hexW * 0.58 - 9), left: c + hexW * 0.32, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, backgroundColor: SKY.star }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 9.5, color: SKY.bg }}>{best}</Text>
          </View>
        ) : null}
        {ignite ? <Ignite size={box * 2.4} /> : null}
      </View>
      {showName ? (
        <View style={{ marginTop: -2, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 999, backgroundColor: SKY.pill, borderWidth: 1, borderColor: SKY.pillLine, maxWidth: NODE_W }}>
          <Text numberOfLines={2} style={{ fontFamily: font.medium, fontSize: 10.5, lineHeight: 13, color: status === 'locked' ? '#b9bfd8' : SKY.text, textAlign: 'center' }}>{name}</Text>
        </View>
      ) : null}
      {needs?.length ? (
        <Pressable onPress={() => onNeed?.(needs[0]!.id)} hitSlop={4}
          style={{ marginTop: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: t.amber, backgroundColor: SKY.bg }}>
          <Text numberOfLines={1} style={{ fontFamily: font.regular, fontSize: 10, color: t.amber, maxWidth: 96 }}>
            needs {needs[0]!.label}{needs.length > 1 ? ` +${needs.length - 1}` : ''}
          </Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

/** A link line with a chevron halfway, pointing from prerequisite to the skill it opens. */
export function edgePaths(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const s = 4;
  const chevron = `M${mx - ux * s + -uy * s} ${my - uy * s + ux * s} L${mx + ux * s * 0.6} ${my + uy * s * 0.6} L${mx - ux * s - -uy * s} ${my - uy * s - ux * s}`;
  return { ux, uy, chevron, nx: -uy, ny: ux };
}
