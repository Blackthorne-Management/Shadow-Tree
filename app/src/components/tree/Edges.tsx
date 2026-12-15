// Lines between skills: thin = required, double = mastered first, glow = lit path
// (the prerequisite is already yours). A chevron halfway shows the direction.
import Svg, { G, Line, Path } from 'react-native-svg';
import { useTheme } from '../../lib/theme';
import { edgePaths } from './Hex';

export function Edges({ width, height, edges, pos, lit, reach = { up: 30, down: 64 } }: {
  width: number; height: number;
  edges: { parent: string; child: string; mastery: boolean }[];
  pos: (id: string) => { x: number; y: number } | undefined;
  lit: (parent: string) => boolean;
  /** How far the line stops short of a skill's center: above it (the hexagon) and below it (hexagon + name). */
  reach?: { up: number; down: number };
}) {
  const t = useTheme();
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      {edges.map((e) => {
        const pa = pos(e.parent), pb = pos(e.child);
        if (!pa || !pb) return null;
        // Lines run from the top of the prerequisite to just under the name of the skill above it.
        const up = pb.y < pa.y;
        const a = { x: pa.x, y: pa.y + (up ? -reach.up : reach.down) };
        const b = { x: pb.x, y: pb.y + (up ? reach.down : -reach.up) };
        const on = lit(e.parent);
        if (Math.abs(pa.y - pb.y) < 12) {
          // Same row: an arc over the top so the line doesn't run through the skills between.
          const lift = Math.min(70, 24 + Math.abs(b.x - a.x) * 0.25);
          const cx = (pa.x + pb.x) / 2, cy = pa.y - reach.up - lift * 2;
          const mid = { x: cx, y: pa.y - reach.up - lift };
          const dir = pb.x > pa.x ? 1 : -1;
          const chev = `M${mid.x - dir * 5} ${mid.y - 6} L${mid.x + dir * 3} ${mid.y} L${mid.x - dir * 5} ${mid.y + 6}`;
          const d = `M${pa.x} ${pa.y - reach.up} Q${cx} ${cy} ${pb.x} ${pb.y - reach.up}`;
          const color = on ? t.onPanel : t.onPanelMuted;
          return (
            <G key={`${e.parent}-${e.child}`}>
              {on ? <Path d={d} stroke={t.onPanel} strokeOpacity={0.16} strokeWidth={8} fill="none" /> : null}
              <Path d={d} stroke={color} strokeOpacity={on ? 0.9 : 0.5} strokeWidth={e.mastery ? 3.2 : 1.6} fill="none" />
              <Path d={chev} stroke={color} strokeOpacity={on ? 0.9 : 0.5} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </G>
          );
        }
        const { chevron, nx, ny } = edgePaths(a, b);
        const color = on ? t.onPanel : t.onPanelMuted;
        const op = on ? 0.95 : 0.55;
        return (
          <G key={`${e.parent}-${e.child}`}>
            {on ? <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={t.onPanel} strokeOpacity={0.16} strokeWidth={9} strokeLinecap="round" /> : null}
            {e.mastery ? (
              <>
                <Line x1={a.x + nx * 2.5} y1={a.y + ny * 2.5} x2={b.x + nx * 2.5} y2={b.y + ny * 2.5} stroke={color} strokeOpacity={op} strokeWidth={1.6} />
                <Line x1={a.x - nx * 2.5} y1={a.y - ny * 2.5} x2={b.x - nx * 2.5} y2={b.y - ny * 2.5} stroke={color} strokeOpacity={op} strokeWidth={1.6} />
              </>
            ) : <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeOpacity={op} strokeWidth={1.6} />}
            <Path d={chevron} stroke={color} strokeOpacity={op} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </G>
        );
      })}
    </Svg>
  );
}
