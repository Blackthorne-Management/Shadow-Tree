// Pure helpers for the Focus and Domain views of the tree (no React; tested in
// tests/engine/treeGraph.test.ts). Only same-domain links are drawn; links to other
// areas show as "needs …" chips instead.
import { goalPath } from '../../../engine/tree.ts';
import type { Domain, Edge, Skill } from '../../../engine/types.ts';

export type Status = 'passed' | 'claimed' | 'available' | 'dimmed' | 'locked' | 'hidden';
const DOMAIN_ORDER: Domain[] = ['P', 'V', 'G', 'C', 'H', 'L', 'F', 'M', 'A', 'X', 'E'];

const required = (e: Edge) => e.kind !== 'support';

export function sameDomainParents(id: string, edges: Edge[], byId: Map<string, Skill>): Edge[] {
  const d = byId.get(id)?.domain;
  return edges.filter((e) => e.child === id && required(e) && byId.get(e.parent)?.domain === d);
}
export function sameDomainChildren(id: string, edges: Edge[], byId: Map<string, Skill>): string[] {
  const d = byId.get(id)?.domain;
  return [...new Set(edges.filter((e) => e.parent === id && required(e) && byId.get(e.child)?.domain === d).map((e) => e.child))];
}
/** Required prerequisites in other areas (shown as "needs …" chips). */
export function crossDomainNeeds(id: string, edges: Edge[], byId: Map<string, Skill>): string[] {
  const d = byId.get(id)?.domain;
  return [...new Set(edges.filter((e) => e.child === id && required(e) && byId.get(e.parent)?.domain !== d).map((e) => e.parent))];
}

export interface FocusGraph {
  center: string;
  parents: string[];
  children: string[];
  grandchildren: string[];
  moreChildren: number;
  edges: { parent: string; child: string; mastery: boolean }[];
}

/** The center skill, what it needs (1 step back) and what it opens (1–2 steps forward), at most ~8 nodes.
 * `rows` is how many rows fit on screen: with 3, the second step forward is left out. */
export function focusGraph(center: string, edges: Edge[], byId: Map<string, Skill>, visible: (id: string) => boolean, rows = 4): FocusGraph {
  const parents = [...new Set(sameDomainParents(center, edges, byId).map((e) => e.parent))].filter(visible).slice(0, 4);
  const allKids = sameDomainChildren(center, edges, byId).filter(visible);
  const children = allKids.slice(0, 4);
  const room = Math.max(0, 8 - 1 - parents.length - children.length);
  const grand: string[] = [];
  for (const c of children) for (const g of sameDomainChildren(c, edges, byId)) if (visible(g) && !grand.includes(g) && !children.includes(g) && g !== center) grand.push(g);
  const grandchildren = rows >= 4 ? grand.slice(0, Math.min(room, 4)) : [];
  const shown = new Set([center, ...parents, ...children, ...grandchildren]);
  const out = edges
    .filter((e) => required(e) && shown.has(e.parent) && shown.has(e.child) && byId.get(e.parent)?.domain === byId.get(e.child)?.domain)
    .map((e) => ({ parent: e.parent, child: e.child, mastery: e.kind === 'mastery' }));
  return { center, parents, children, grandchildren, moreChildren: allKids.length - children.length, edges: out };
}

/** Where the member is: the next skill on a goal path, else the easiest open skill next to what they have. */
export function startSkill(skills: Skill[], edges: Edge[], status: (id: string) => Status, goals: string[], tiers: Map<string, number>): string | null {
  const open = (id: string) => status(id) === 'available' || status(id) === 'claimed';
  for (const g of goals) {
    const path = goalPath(g, edges, tiers).path;
    const next = path.find((id) => status(id) === 'available');
    if (next) return next;
  }
  const have = (id: string) => ['passed', 'claimed', 'dimmed'].includes(status(id));
  const order = (s: Skill) => s.ring * 100 + DOMAIN_ORDER.indexOf(s.domain) * 5;
  const avail = skills.filter((s) => status(s.id) === 'available').sort((a, b) => order(a) - order(b));
  // The frontier: open skills right after something the member has; ones that continue a
  // chain in their own area first (so Focus shows where you came from), then the hardest.
  const byId = new Map(skills.map((s) => [s.id, s]));
  const inChain = (s: Skill) => edges.some((e) => e.child === s.id && e.kind !== 'support' && have(e.parent) && byId.get(e.parent)?.domain === s.domain);
  const frontier = avail.filter((s) => edges.some((e) => e.child === s.id && have(e.parent)))
    .sort((a, b) => Number(inChain(b)) - Number(inChain(a)) || b.ring - a.ring || DOMAIN_ORDER.indexOf(a.domain) - DOMAIN_ORDER.indexOf(b.domain))[0];
  return frontier?.id ?? avail[0]?.id ?? skills.find((s) => open(s.id))?.id ?? skills[0]?.id ?? null;
}

export interface DomainLayout {
  width: number;
  height: number;
  /** One band per ring (it may hold several rows when skills in a ring build on each other). */
  bands: { ring: number; top: number; bottom: number }[];
  nodes: Map<string, { x: number; y: number }>;
  edges: { parent: string; child: string; mastery: boolean }[];
}

/** One area as a tree growing upward: R0 at the bottom, R5 at the top. Inside a ring,
 * a skill that needs another skill of the same ring sits a row higher, so every line
 * points upward. */
export function domainLayout(domain: Domain, skills: Skill[], edges: Edge[], opts: { minWidth: number; col: number; row: number; pad: number }): DomainLayout {
  const list = skills.filter((s) => s.domain === domain);
  const ids = new Set(list.map((s) => s.id));
  const ringOf = new Map(list.map((s) => [s.id, s.ring]));
  const parentsOf = (id: string) => edges.filter((e) => e.child === id && required(e) && ids.has(e.parent)).map((e) => e.parent);
  const level = new Map<string, number>();
  const lvl = (id: string, seen = new Set<string>()): number => {
    if (level.has(id)) return level.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const same = parentsOf(id).filter((p) => ringOf.get(p) === ringOf.get(id));
    const v = same.length ? 1 + Math.max(...same.map((p) => lvl(p, seen))) : 0;
    level.set(id, v);
    return v;
  };
  list.forEach((s) => lvl(s.id));
  const rowKeys: [number, number][] = [];
  for (const r of [0, 1, 2, 3, 4, 5]) {
    const inRing = list.filter((s) => s.ring === r);
    if (!inRing.length) continue;
    const maxL = Math.max(...inRing.map((s) => level.get(s.id)!));
    for (let l = 0; l <= maxL; l++) rowKeys.push([r, l]);
  }
  const counts = rowKeys.map(([r, l]) => list.filter((s) => s.ring === r && level.get(s.id) === l).length);
  const width = Math.max(opts.minWidth, Math.max(1, ...counts) * opts.col + 2 * opts.pad);
  const height = rowKeys.length * opts.row + opts.pad;
  const nodes = new Map<string, { x: number; y: number }>();
  const num = (id: string) => parseInt(id.slice(1), 10);
  const bands = new Map<number, { ring: number; top: number; bottom: number }>();
  const childrenOf = (id: string) => edges.filter((e) => e.parent === id && required(e) && ids.has(e.child)).map((e) => e.child);
  // Rows bottom-up, each an ordered list of skill IDs.
  const rows = rowKeys.map(([r, l]) => list.filter((s) => s.ring === r && level.get(s.id) === l).map((s) => s.id).sort((a, b) => num(a) - num(b)));
  const slot = new Map<string, number>();
  const index = () => rows.forEach((row) => row.forEach((id, i) => slot.set(id, (i + 0.5) / row.length)));
  const mean = (xs: number[], d: number) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : d);
  index();
  // A few up and down passes: order each row by where its neighbours sit (fewer crossings).
  for (let pass = 0; pass < 6; pass++) {
    const upward = pass % 2 === 0;
    const order = upward ? rows.map((_, i) => i) : rows.map((_, i) => rows.length - 1 - i);
    for (const i of order) {
      const row = rows[i]!;
      const key = (id: string) => mean((upward ? parentsOf(id) : childrenOf(id)).map((n) => slot.get(n)!).filter((v) => v !== undefined), slot.get(id)!);
      row.sort((a, b) => key(a) - key(b));
      row.forEach((id, k) => slot.set(id, (k + 0.5) / row.length));
    }
  }
  // Positions: each skill as close as it can get to its prerequisites (else what it opens), kept a column apart.
  const lo = opts.pad + opts.col / 2, hi = width - opts.pad - opts.col / 2;
  const xs = new Map<string, number>();
  const place = (row: string[], want: (id: string) => number) => {
    const x = row.map(want);
    for (let k = 1; k < x.length; k++) x[k] = Math.max(x[k]!, x[k - 1]! + opts.col);
    const over = x.length ? x[x.length - 1]! - hi : 0;
    if (over > 0) for (let k = 0; k < x.length; k++) x[k] = x[k]! - over;
    for (let k = 0; k < x.length; k++) x[k] = Math.max(x[k]!, lo + k * opts.col);
    row.forEach((id, k) => xs.set(id, x[k]!));
  };
  rows.forEach((row) => place(row, (id) => lo + slot.get(id)! * (hi - lo)));
  for (let pass = 0; pass < 4; pass++) {
    const upward = pass % 2 === 0;
    const order = upward ? rows.map((_, i) => i) : rows.map((_, i) => rows.length - 1 - i);
    for (const i of order) {
      const row = rows[i]!;
      place(row, (id) => {
        const near = [...parentsOf(id), ...childrenOf(id)].map((n) => xs.get(n)!).filter((v) => v !== undefined);
        return mean(near, xs.get(id)!);
      });
    }
  }
  rowKeys.forEach(([r], i) => {
    const y = height - opts.pad / 2 - (i + 0.5) * opts.row;
    const b = bands.get(r) ?? { ring: r, top: y - opts.row / 2, bottom: y + opts.row / 2 };
    b.top = Math.min(b.top, y - opts.row / 2);
    bands.set(r, b);
    for (const id of rows[i]!) nodes.set(id, { x: xs.get(id)!, y });
  });
  const out = edges.filter((e) => required(e) && ids.has(e.parent) && ids.has(e.child)).map((e) => ({ parent: e.parent, child: e.child, mastery: e.kind === 'mastery' }));
  return { width, height, bands: [...bands.values()], nodes, edges: out };
}

/** A best result as a short chip: "12", "30s", "60 kg". */
export const formatBest = (metric: string, v: number | null | undefined) =>
  v === null || v === undefined ? null : metric === 'hold' || metric === 'time' ? `${v}s` : metric === 'load' ? `${v} kg` : metric === 'distance' ? `${v} m` : metric === 'range' ? `${v} cm` : `${v}`;
