// Hexagon skill badges for the tree. Drawn on the tree's dark canvas in every theme.
//  - locked: dark hexagon with "?"; available: outlined with a glow;
//  - passed: tier emblem (growing tree for men, cherry blossom for women) + best result;
//  - claimed: faded emblem + a "verify" dot; rusty: emblem in amber; goal path: accent ring.
// The emblems are simple placeholders until the emblem art is chosen (open decision).
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path, Polygon } from 'react-native-svg';
import { font, useTheme } from '../../lib/theme';
import type { Status } from '../../lib/treeGraph';

const hexPoints = (w: number, inset = 0) => {
  const h = w * 1.1547;
  const cx = w / 2, cy = h / 2;
  const r = h / 2 - inset;
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  }).join(' ');
};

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

export interface HexProps {
  id: string;
  name: string;
  status: Status;
  tier: number | null;
  best?: string | null;
  goal?: boolean;
  sex: 'male' | 'female';
  size?: number;
  selected?: boolean;
  pulse?: boolean;
  needs?: { id: string; label: string }[];
  onPress?: () => void;
  onNeed?: (id: string) => void;
  hideName?: boolean;
}

export function HexNode({ id, name, status, tier, best, goal, sex, size = 58, selected, pulse, needs, onPress, onNeed, hideName }: HexProps) {
  const t = useTheme();
  const h = size * 1.1547;
  const have = status === 'passed' || status === 'claimed' || status === 'dimmed';
  const tone = status === 'available' ? t.jade : status === 'dimmed' ? t.amber : status === 'claimed' ? t.gold : status === 'passed' ? t.onPanel : t.panelLine;
  const glow = useSharedValue(0);
  useEffect(() => { glow.value = pulse ? withRepeat(withTiming(1, { duration: 1100 }), -1, false) : 0; }, [pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse ? 0.7 * (1 - glow.value) : 0, transform: [{ scale: 1 + glow.value * 0.45 }] }));
  const pad = 10;
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${name}, ${status}`}
      style={{ alignItems: 'center', width: Math.max(size + 2 * pad, 96) }}>
      <View style={{ width: size + 2 * pad, height: h + 2 * pad, alignItems: 'center', justifyContent: 'center' }}>
        {pulse ? (
          <Animated.View style={[{ position: 'absolute', width: size, height: h }, pulseStyle]}>
            <Svg width={size} height={h}><Polygon points={hexPoints(size, 1)} fill="none" stroke={t.accent} strokeWidth={3} /></Svg>
          </Animated.View>
        ) : null}
        <Svg width={size + 2 * pad} height={h + 2 * pad}>
          <G x={pad} y={pad}>
            {status === 'available' ? (
              <>
                <Polygon points={hexPoints(size, -8)} fill={t.jade} opacity={0.08} />
                <Polygon points={hexPoints(size, -4)} fill={t.jade} opacity={0.14} />
              </>
            ) : null}
            {goal ? <Polygon points={hexPoints(size, -5)} fill="none" stroke={t.accent} strokeWidth={2.5} /> : null}
            {selected ? <Polygon points={hexPoints(size, -9)} fill="none" stroke={t.onPanel} strokeWidth={1.5} strokeDasharray="3 4" /> : null}
            <Polygon points={hexPoints(size, 1.5)} fill={status === 'locked' ? t.panel2 : t.panel} stroke={tone}
              strokeWidth={status === 'locked' ? 1.5 : 2.5} strokeDasharray={status === 'claimed' ? '5 4' : undefined} />
            {have ? (
              <G x={size * 0.2} y={h / 2 - size * 0.3} scale={(size * 0.6) / 24} opacity={status === 'claimed' ? 0.45 : 1}>
                <Emblem sex={sex} tier={tier ?? 1} color={status === 'dimmed' ? t.amber : t.onPanel} accent={t.accent} />
              </G>
            ) : null}
          </G>
        </Svg>
        {!have ? (
          <Text style={{ position: 'absolute', fontFamily: font.semibold, fontSize: status === 'locked' ? size * 0.36 : size * 0.24,
            color: status === 'locked' ? t.onPanelMuted : t.onPanel }}>{status === 'locked' ? '?' : id}</Text>
        ) : null}
        {status === 'claimed' ? (
          <View style={{ position: 'absolute', top: pad + 2, right: pad + 2, width: 12, height: 12, borderRadius: 6, backgroundColor: t.amber, borderWidth: 2, borderColor: t.panel }} />
        ) : null}
        {best && have ? (
          <View style={{ position: 'absolute', bottom: pad - 6, paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 999, backgroundColor: t.onPanel }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 10.5, color: t.panel }}>{best}</Text>
          </View>
        ) : null}
      </View>
      {!hideName ? (
        <View style={{ marginTop: 2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: t.panel2, borderWidth: 1, borderColor: t.panelLine, maxWidth: 104 }}>
          <Text numberOfLines={2} style={{ fontFamily: font.medium, fontSize: 11, lineHeight: 13.5, color: t.onPanel, textAlign: 'center' }}>{name}</Text>
        </View>
      ) : null}
      {needs?.length ? (
        <Pressable onPress={() => onNeed?.(needs[0]!.id)} hitSlop={4}
          style={{ marginTop: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: t.amber, backgroundColor: t.panel }}>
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
  const s = 6;
  const chevron = `M${mx - ux * s + -uy * s} ${my - uy * s + ux * s} L${mx + ux * s * 0.6} ${my + uy * s * 0.6} L${mx - ux * s - -uy * s} ${my - uy * s - ux * s}`;
  return { ux, uy, chevron, nx: -uy, ny: ux };
}
