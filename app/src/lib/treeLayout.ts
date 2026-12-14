// Where each skill sits on the tree map. Rings are circles: R0 (starting points) in
// the middle, R5 on the outside. Each body area is a slice of the circle, sized by
// how many skills it has. Inside a slice, skills sit under their prerequisites so
// the connecting lines stay short. Pure maths, no React (tested in tests/engine).
import type { Domain, Edge, Skill } from '../../../engine/types.ts';

export interface NodePos { x: number; y: number; angle: number; ring: number }
export interface TreeLayout {
  size: number;
  center: number;
  nodes: Map<string, NodePos>;
  ringRadii: number[];
  areas: { domain: Domain; name: string; x: number; y: number; angle: number; from: number; to: number }[];
}

const NODE_ARC = 96; // room each skill needs along its ring
const R0 = 430;
const RING_GAP = 175;
const STAGGER = 70; // crowded rings alternate between two radii
const MARGIN = 230;

export function layoutTree(skills: Skill[], edges: Edge[], domains: { id: Domain; name: string }[]): TreeLayout {
  const used = domains.filter((d) => skills.some((s) => s.domain === d.id));
  const count = (d: Domain, r: number) => skills.filter((s) => s.domain === d && s.ring === r).length;
  const weight = new Map(used.map((d) => [d.id, Math.max(1, ...[0, 1, 2, 3, 4, 5].map((r) => count(d.id, r)))]));
  const total = [...weight.values()].reduce((a, b) => a + b, 0);
  const ringRadii = [0, 1, 2, 3, 4, 5].map((r) => R0 + r * RING_GAP);
  const outer = ringRadii[5]! + STAGGER;
  const size = 2 * (outer + MARGIN);
  const center = size / 2;
  const at = (angle: number, r: number) => ({ x: center + r * Math.sin(angle), y: center - r * Math.cos(angle) });

  const parents = new Map<string, string[]>();
  for (const e of edges) if (e.kind !== 'support') parents.set(e.child, [...(parents.get(e.child) ?? []), e.parent]);
  const nodes = new Map<string, NodePos>();
  const areas: TreeLayout['areas'] = [];
  const num = (id: string) => parseInt(id.slice(1), 10);

  let start = 0;
  for (const d of used) {
    const width = (2 * Math.PI * weight.get(d.id)!) / total;
    const pad = 0.035;
    const from = start + pad;
    const to = start + width - pad;
    const mid = (from + to) / 2;
    for (let r = 0; r <= 5; r++) {
      const list = skills.filter((s) => s.domain === d.id && s.ring === r);
      if (!list.length) continue;
      // Sort by the average angle of each skill's already-placed prerequisites.
      const bary = (s: Skill) => {
        const ps = (parents.get(s.id) ?? []).map((p) => nodes.get(p)).filter((p): p is NodePos => !!p && p.angle >= from - 0.2 && p.angle <= to + 0.2);
        return ps.length ? ps.reduce((a, p) => a + p.angle, 0) / ps.length : mid;
      };
      const sorted = [...list].sort((a, b) => bary(a) - bary(b) || num(a.id) - num(b.id));
      const radius = ringRadii[r]!;
      const crowded = sorted.length * NODE_ARC > radius * (to - from);
      sorted.forEach((s, i) => {
        const angle = from + ((i + 0.5) / sorted.length) * (to - from);
        const rr = crowded && i % 2 === 1 ? radius + STAGGER : radius;
        nodes.set(s.id, { ...at(angle, rr), angle, ring: r });
      });
    }
    areas.push({ domain: d.id, name: d.name, angle: mid, from: start, to: start + width, ...at(mid, outer + 120) });
    start += width;
  }
  return { size, center, nodes, ringRadii, areas };
}
