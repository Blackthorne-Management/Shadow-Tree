// Placement as picture ladders: one screen per body area, each placement line shown
// as a ladder of skills (easiest first); the member taps the hardest they can do.
// The tree's prerequisites do the guessing:
//  - "needs first": a skill whose required prerequisites can't be true, given the
//    answers so far, can't be picked (no front lever before any pull-up).
//  - "at least": picking a skill implies its required (non either/or) ancestors on
//    other lines, so those ladders are raised to match (a muscle-up implies pull-ups).
// Decision D28.
import { LINES, type Line } from './placement.ts';
import type { Edge, Skill } from './types.ts';

export interface Area {
  id: string;
  title: string;
  lines: string[];
}

export const AREAS: Area[] = [
  { id: 'push', title: 'Push', lines: ['push', 'planche'] },
  { id: 'pull', title: 'Pull', lines: ['pullup', 'row', 'muscleup', 'front_lever', 'back_lever'] },
  { id: 'legs', title: 'Legs and glutes', lines: ['squat', 'glutes'] },
  { id: 'core', title: 'Core and arms', lines: ['core', 'arms'] },
  { id: 'handstand', title: 'Handstand', lines: ['handstand', 'hspu'] },
  { id: 'flex', title: 'Flexibility and mobility', lines: ['pike', 'front_split', 'middle_split', 'mobility'] },
  { id: 'barbell', title: 'Barbell', lines: ['squat_bb', 'deadlift', 'bench'] },
  { id: 'cardio', title: 'Cardio', lines: ['zone2', 'mile'] },
];

/** Picks: line id -> index of the hardest skill they can do, -1 for none yet. Missing = not answered. */
export type Picks = Record<string, number>;

const lineById = new Map(LINES.map((l) => [l.id, l]));
const lineOf = new Map<string, Line>(LINES.flatMap((l) => l.skills.map((id) => [id, l] as [string, Line])));

/** The areas to show for a training mode (calisthenics-only drops barbell lines). */
export function areasFor(mode: 'hybrid' | 'calisthenics', skills: Skill[]): (Area & { ladder: Line[] })[] {
  const fw = new Set(skills.filter((s) => s.mode === 'FW').map((s) => s.id));
  return AREAS.map((a) => ({
    ...a,
    ladder: a.lines.map((id) => lineById.get(id)!).filter((l) => !(mode === 'calisthenics' && l.skills.some((s) => fw.has(s)))),
  })).filter((a) => a.ladder.length > 0);
}

function requiredGroups(edges: Edge[]): Map<string, string[][]> {
  const out = new Map<string, Map<string, string[]>>();
  for (const e of edges) {
    if (e.kind === 'support') continue;
    const groups = out.get(e.child) ?? new Map<string, string[]>();
    const key = e.or_group ?? `single:${e.parent}`;
    groups.set(key, [...(groups.get(key) ?? []), e.parent]);
    out.set(e.child, groups);
  }
  return new Map([...out].map(([k, g]) => [k, [...g.values()]]));
}

/** Lines raised by picks elsewhere: line id -> lowest index it must be at. Includes the picks themselves. */
export function effectivePicks(picks: Picks, edges: Edge[]): Picks {
  const parents = new Map<string, string[]>();
  for (const e of edges) if (e.kind !== 'support' && !e.or_group) parents.set(e.child, [...(parents.get(e.child) ?? []), e.parent]);
  const eff: Picks = { ...picks };
  for (let changed = true; changed;) {
    changed = false;
    for (const [lineId, idx] of Object.entries(eff)) {
      if (idx < 0) continue;
      const seen = new Set<string>();
      const stack = [...(parents.get(lineById.get(lineId)!.skills[idx]!) ?? [])];
      while (stack.length) {
        const id = stack.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        const l = lineOf.get(id);
        if (l && l.id !== lineId) {
          const i = l.skills.indexOf(id);
          if ((eff[l.id] ?? -1) < i) { eff[l.id] = i; changed = true; }
        }
        stack.push(...(parents.get(id) ?? []));
      }
    }
  }
  return eff;
}

/** Why a ladder skill can't be picked yet: skill id -> the prerequisite that rules it out. */
export function blockedBy(picks: Picks, edges: Edge[]): Map<string, string> {
  const eff = effectivePicks(picks, edges);
  const groups = requiredGroups(edges);
  const memo = new Map<string, string | null>();
  const notAchieved = (id: string): boolean => {
    const l = lineOf.get(id);
    if (l && eff[l.id] !== undefined) return l.skills.indexOf(id) > eff[l.id]!;
    return blocker(id) !== null;
  };
  const blocker = (id: string): string | null => {
    if (memo.has(id)) return memo.get(id)!;
    memo.set(id, null); // the map is acyclic; this only guards against bad data
    let found: string | null = null;
    for (const g of groups.get(id) ?? []) {
      if (g.every((p) => notAchieved(p))) { found = g[0]!; break; }
    }
    memo.set(id, found);
    return found;
  };
  const out = new Map<string, string>();
  for (const l of LINES) {
    for (const id of l.skills) {
      const b = blocker(id);
      if (b) out.set(id, b);
    }
  }
  return out;
}

/** Placement claims (Tier I) from the picks, including lines raised by other answers. */
export function claimsFromPicks(picks: Picks, edges: Edge[]): { skill: string; tier: 1 }[] {
  const eff = effectivePicks(picks, edges);
  return Object.entries(eff)
    .filter(([, i]) => i >= 0)
    .map(([lineId, i]) => ({ skill: lineById.get(lineId)!.skills[i]!, tier: 1 as const }));
}
