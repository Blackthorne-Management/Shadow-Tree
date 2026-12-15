// The night sky the tree sits in: a fixed layer of faint star dust (one SVG, drawn once)
// and a few background stars that twinkle very slowly. No twinkle with Reduce Motion on.
import { useMemo, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useEffect } from 'react';
import { SKY, ThemeContext, skyTheme, useTheme } from '../../lib/theme';

/** Same seed, same sky: a tiny deterministic random generator. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function StarDust({ width, height, density = 1, seed = 7, style }: { width: number; height: number; density?: number; seed?: number; style?: ViewStyle }) {
  const dots = useMemo(() => {
    const r = rng(seed);
    const n = Math.round(((width * height) / 2600) * density);
    return Array.from({ length: n }, () => ({ x: r() * width, y: r() * height, r: r() < 0.9 ? 0.5 + r() * 0.5 : 1 + r() * 0.6, o: 0.12 + r() * 0.35 }));
  }, [width, height, density, seed]);
  if (!width || !height) return null;
  return (
    <Svg width={width} height={height} style={[{ position: 'absolute', left: 0, top: 0 }, style]} pointerEvents="none">
      {dots.map((d, i) => <Circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#dfe6ff" opacity={d.o} />)}
    </Svg>
  );
}

function Twinkle({ x, y, size, delay, period }: { x: number; y: number; size: number; delay: number; period: number }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(0.35);
  useEffect(() => {
    if (reduce) { v.value = 0.5; return; }
    v.value = withDelay(delay, withRepeat(withTiming(0.95, { duration: period }), -1, true));
  }, [reduce]);
  const st = useAnimatedStyle(() => ({ opacity: v.value }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: SKY.star }, st]} />
  );
}

/** The full sky behind a view: navy, star dust, and five slow twinklers. */
export function SkyBackdrop({ width, height }: { width: number; height: number }) {
  const tw = useMemo(() => {
    const r = rng(42);
    return Array.from({ length: 5 }, () => ({ x: r() * width, y: r() * height, size: 1.6 + r() * 1.2, delay: r() * 3000, period: 2600 + r() * 2400 }));
  }, [width, height]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, backgroundColor: SKY.bg }}>
      <StarDust width={width} height={height} />
      {tw.map((s, i) => <Twinkle key={i} {...s} />)}
    </View>
  );
}

/** Everything inside uses the night-sky version of the member's theme. */
export function SkyProvider({ children }: { children: ReactNode }) {
  const base = useTheme();
  const t = useMemo(() => skyTheme(base), [base]);
  return <ThemeContext.Provider value={t}>{children}</ThemeContext.Provider>;
}
