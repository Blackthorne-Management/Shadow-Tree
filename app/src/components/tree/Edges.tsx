// Constellation lines between stars: about 1px of soft white. Lit (brighter) once the
// earlier star is yours; goal-path lines glow in the accent; "mastered first" is a
// double line; a small chevron halfway shows the direction. Support links appear only
// for the selected star, dotted. Lines in `draw` are drawn out over ~400 ms.
import { memo, useEffect } from 'react';
import Animated, { useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { G, Line, Path } from 'react-native-svg';
import { SKY, useTheme } from '../../lib/theme';
import { edgePaths } from './Star';

const ALine = Animated.createAnimatedComponent(Line);

export interface EdgeIn { parent: string; child: string; mastery: boolean; support?: boolean; faint?: boolean }
type P = { x: number; y: number };

function Seg({ a, b, color, opacity, width, dash, draw, delay }: { a: P; b: P; color: string; opacity: number; width: number; dash?: string; draw?: number; delay?: number }) {
  const reduce = useReducedMotion();
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const v = useSharedValue(draw && !reduce ? 0 : 1);
  useEffect(() => {
    if (!draw || reduce) { v.value = 1; return; }
    v.value = 0;
    v.value = withDelay(delay ?? 0, withTiming(1, { duration: 400 }));
  }, [draw, reduce]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - v.value) }));
  if (!draw || dash) return <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeOpacity={opacity} strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" />;
  return <ALine x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeOpacity={opacity} strokeWidth={width} strokeDasharray={`${len} ${len}`} animatedProps={props} strokeLinecap="round" />;
}

export const Edges = memo(function Edges({ width, height, edges, pos, lit, goal, reach = { up: 14, down: 40 }, drawFrom, drawKey, drawDelay = 0 }: {
  width: number; height: number;
  edges: EdgeIn[];
  pos: (id: string) => P | undefined;
  lit: (parent: string) => boolean;
  goal?: (parent: string, child: string) => boolean;
  /** How far a line stops short of a star's center: above it, and below it (star + name). */
  reach?: { up: number; down: number };
  /** Lines leaving this star are drawn out; drawKey restarts the drawing. */
  drawFrom?: string | null; drawKey?: number; drawDelay?: number;
}) {
  const t = useTheme();
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      {edges.map((e, i) => {
        const pa = pos(e.parent), pb = pos(e.child);
        if (!pa || !pb) return null;
        const key = `${e.parent}-${e.child}-${drawKey ?? 0}`;
        const on = lit(e.parent);
        const g = goal?.(e.parent, e.child) ?? false;
        const color = g ? t.accent : SKY.link;
        // Faint: long links that don't touch the selected star stay in the background.
        const op = g ? 0.95 : e.support ? 0.5 : e.faint ? (on ? 0.3 : 0.16) : on ? 0.85 : 0.38;
        const w = on || g ? 1.3 : 1;
        const draw = drawFrom && e.parent === drawFrom ? 1 : 0;
        if (Math.abs(pa.y - pb.y) < 12) {
          // Same row: a shallow arc over the top so it doesn't run through the stars between.
          const lift = Math.min(60, 20 + Math.abs(pb.x - pa.x) * 0.22);
          const ay = pa.y - reach.up, by = pb.y - reach.up;
          const cx = (pa.x + pb.x) / 2, cy = Math.min(ay, by) - lift * 2;
          const mid = { x: cx, y: Math.min(ay, by) - lift };
          const dir = pb.x > pa.x ? 1 : -1;
          const chev = `M${mid.x - dir * 3.5} ${mid.y - 4} L${mid.x + dir * 2.5} ${mid.y} L${mid.x - dir * 3.5} ${mid.y + 4}`;
          const d = `M${pa.x} ${ay} Q${cx} ${cy} ${pb.x} ${by}`;
          return (
            <G key={key}>
              {g ? <Path d={d} stroke={t.accent} strokeOpacity={0.2} strokeWidth={6} fill="none" /> : null}
              <Path d={d} stroke={color} strokeOpacity={op} strokeWidth={e.mastery ? 2.4 : w} fill="none" strokeDasharray={e.support ? '1 5' : undefined} strokeLinecap="round" />
              {!e.support ? <Path d={chev} stroke={color} strokeOpacity={op} strokeWidth={1.3} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
            </G>
          );
        }
        const up = pb.y < pa.y;
        const a = { x: pa.x, y: pa.y + (up ? -reach.up : reach.down) };
        const b = { x: pb.x, y: pb.y + (up ? reach.down : -reach.up) };
        const { chevron, nx, ny } = edgePaths(a, b);
        const dash = e.support ? '1 5' : undefined;
        return (
          <G key={key}>
            {g ? <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={t.accent} strokeOpacity={0.2} strokeWidth={6} strokeLinecap="round" /> : null}
            {on && !g && !e.faint ? <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={SKY.link} strokeOpacity={0.08} strokeWidth={5} strokeLinecap="round" /> : null}
            {e.mastery ? (
              <>
                <Seg a={{ x: a.x + nx * 1.8, y: a.y + ny * 1.8 }} b={{ x: b.x + nx * 1.8, y: b.y + ny * 1.8 }} color={color} opacity={op} width={w} draw={draw} delay={drawDelay + i * 30} />
                <Seg a={{ x: a.x - nx * 1.8, y: a.y - ny * 1.8 }} b={{ x: b.x - nx * 1.8, y: b.y - ny * 1.8 }} color={color} opacity={op} width={w} draw={draw} delay={drawDelay + i * 30} />
              </>
            ) : <Seg a={a} b={b} color={color} opacity={op} width={w} dash={dash} draw={draw} delay={drawDelay + i * 30} />}
            {!e.support && !e.faint ? <Path d={chevron} stroke={color} strokeOpacity={op} strokeWidth={1.3} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
          </G>
        );
      })}
    </Svg>
  );
});
