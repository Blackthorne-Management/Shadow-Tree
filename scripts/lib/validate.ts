// Checks the seed for mistakes. Errors fail the build; warnings go in the report.
import type { Edge, Skill, Standard } from './build.ts';
import { expandIds, type SpecMapSize } from './spec.ts';

export interface ValidationInput {
  skills: Skill[];
  edges: Edge[];
  standards: Standard[];
  mapSize: SpecMapSize;
  fwRanges: string[];
  goalPaths: { goal: string; path: string[] }[];
  muscleCoverageIds: { muscle: string; ids: string[] }[];
}

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

const gating = (e: Edge) => e.kind === 'hard' || e.kind === 'mastery';

/** Prerequisite groups for a skill: every group must be met; a group is met by any one member. */
export function requirementGroups(id: string, edges: Edge[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const e of edges) {
    if (e.child !== id || !gating(e)) continue;
    const key = e.or_group ?? `${e.parent}:solo`;
    groups.set(key, [...(groups.get(key) ?? []), e.parent]);
  }
  return [...groups.values()];
}

/** Skills that can be unlocked starting from the given roots. */
export function unlockable(ids: string[], edges: Edge[], roots: Set<string>): Set<string> {
  const groups = new Map(ids.map((id) => [id, requirementGroups(id, edges)]));
  const done = new Set(roots);
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of ids) {
      if (done.has(id)) continue;
      const g = groups.get(id)!;
      if (g.length && g.every((alts) => alts.some((a) => done.has(a)))) {
        done.add(id);
        changed = true;
      }
    }
  }
  return done;
}

export function findCycle(ids: string[], edges: Edge[]): string[] | null {
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of edges) out.get(e.parent)?.push(e.child);
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (n: string): string[] | null => {
    state.set(n, 1);
    stack.push(n);
    for (const c of out.get(n) ?? []) {
      if (state.get(c) === 1) return [...stack.slice(stack.indexOf(c)), c];
      if (!state.has(c)) {
        const r = visit(c);
        if (r) return r;
      }
    }
    stack.pop();
    state.set(n, 2);
    return null;
  };
  for (const id of ids) if (!state.has(id)) {
    const r = visit(id);
    if (r) return r;
  }
  return null;
}

/** Every gating ancestor of a skill (taking both sides of an either/or). */
export function ancestors(id: string, edges: Edge[]): Set<string> {
  const seen = new Set<string>();
  const walk = (n: string) => {
    for (const e of edges) if (e.child === n && gating(e) && !seen.has(e.parent)) {
      seen.add(e.parent);
      walk(e.parent);
    }
  };
  walk(id);
  return seen;
}

export function validate(input: ValidationInput): ValidationResult {
  const { skills, edges, standards, mapSize } = input;
  const errors: string[] = [];
  const warnings: string[] = [];
  const byId = new Map<string, Skill>();
  for (const s of skills) {
    if (byId.has(s.id)) errors.push(`Duplicate skill ID ${s.id}`);
    byId.set(s.id, s);
  }
  const ids = [...byId.keys()];

  // Unknown IDs
  for (const e of edges) {
    for (const end of [e.parent, e.child]) if (!byId.has(end)) errors.push(`Unknown skill ${end} in ${e.kind} edge ${e.parent} → ${e.child}`);
  }
  const known = edges.filter((e) => byId.has(e.parent) && byId.has(e.child));

  // Cycles
  const cycle = findCycle(ids, known);
  if (cycle) errors.push(`Cycle: ${cycle.join(' → ')}`);

  // Rings never go down along a gating edge
  for (const e of known.filter(gating)) {
    const p = byId.get(e.parent)!;
    const c = byId.get(e.child)!;
    if (p.ring > c.ring) errors.push(`Ring goes down: ${p.id} (R${p.ring}) → ${c.id} (R${c.ring})`);
  }

  // Either/or groups need at least two options
  const orSizes = new Map<string, number>();
  for (const e of known) if (e.or_group) orSizes.set(e.or_group, (orSizes.get(e.or_group) ?? 0) + 1);
  for (const [g, n] of orSizes) if (n < 2) errors.push(`Either/or group ${g} has only ${n} option`);

  // Starting points and reachability
  const noPrereq = ids.filter((id) => requirementGroups(id, known).length === 0);
  for (const id of noPrereq) {
    const s = byId.get(id)!;
    if (s.ring === 1) warnings.push(`${id} ${s.name} is a starting point at R1 (no prerequisites). Allowed by decision; listed for review.`);
    else if (s.ring > 1) errors.push(`${id} ${s.name} has no prerequisites but is at R${s.ring}. Only R0 and R1 skills may be starting points.`);
  }
  if (!cycle) {
    const all = unlockable(ids, known, new Set(noPrereq.filter((id) => byId.get(id)!.ring <= 1)));
    for (const id of ids) if (!all.has(id)) errors.push(`${id} ${byId.get(id)!.name} can never be unlocked: no path from a starting skill`);
    const r0 = new Set(ids.filter((id) => byId.get(id)!.ring === 0));
    const noR0 = ids.filter((id) => !r0.has(id) && requirementGroups(id, known).length > 0 && ![...ancestors(id, known)].some((a) => r0.has(a)));
    if (noR0.length) warnings.push(`No path from any R0 skill (they hang only off an R1 starting point): ${noR0.join(', ')}`);
    const fromR0 = unlockable(ids, known, new Set(noPrereq.filter((id) => byId.get(id)!.ring === 0)));
    const alsoNeedR1 = ids.filter((id) => all.has(id) && !fromR0.has(id) && requirementGroups(id, known).length > 0 && !noR0.includes(id));
    if (alsoNeedR1.length) warnings.push(`For information: ${alsoNeedR1.length} skills trace back to R0 but also need one of the R1 starting points above as a cross-link (e.g. pistol needs M3 ankle mobility): ${alsoNeedR1.join(', ')}`);
  }

  // Counts match the spec's map size line
  if (skills.length !== mapSize.nodes) errors.push(`Spec says ${mapSize.nodes} skills, found ${skills.length}`);
  const perDomain: Record<string, number> = {};
  for (const s of skills) perDomain[s.domain] = (perDomain[s.domain] ?? 0) + 1;
  for (const d of new Set([...Object.keys(perDomain), ...Object.keys(mapSize.perDomain)])) {
    if (perDomain[d] !== mapSize.perDomain[d]) errors.push(`Domain ${d}: spec says ${mapSize.perDomain[d] ?? 0} skills, found ${perDomain[d] ?? 0}`);
  }
  const support = edges.filter((e) => e.kind === 'support').length;
  if (support !== mapSize.supportLinks) errors.push(`Spec says ${mapSize.supportLinks} support links, found ${support}`);

  // Calisthenics-only mode: FW skills match the spec's list
  const fwSpec = new Set(input.fwRanges.flatMap(expandIds));
  const fwSeed = new Set(skills.filter((s) => s.mode === 'FW').map((s) => s.id));
  for (const id of fwSpec) if (!fwSeed.has(id)) errors.push(`Spec lists ${id} as a barbell (FW) lift but its Mode isn't FW`);
  for (const id of fwSeed) if (!fwSpec.has(id)) errors.push(`${id} is FW but missing from the spec's calisthenics-only list`);

  // Support links shouldn't duplicate a gating edge
  for (const e of known.filter((x) => x.kind === 'support')) {
    if (known.some((g) => gating(g) && g.parent === e.parent && g.child === e.child)) warnings.push(`Support link ${e.parent} → ${e.child} duplicates a prerequisite`);
  }

  // Goal paths and muscle coverage refer to real skills
  for (const g of input.goalPaths) {
    const goalId = g.goal.match(/\(([A-Z]\d+)\)/)?.[1];
    for (const id of g.path) if (!byId.has(id)) errors.push(`Goal path "${g.goal}" mentions unknown skill ${id}`);
    if (goalId && byId.has(goalId)) {
      // An either/or prerequisite is covered when any one of its options is in the path
      const orMates = (a: string) => known.filter((e) => e.or_group && e.parent === a).flatMap((e) => known.filter((x) => x.or_group === e.or_group).map((x) => x.parent));
      const missing = [...ancestors(goalId, known)].filter((a) => !g.path.includes(a) && !orMates(a).some((m) => g.path.includes(m)));
      if (missing.length) warnings.push(`Goal path "${g.goal}" leaves out prerequisites ${missing.join(', ')} (the app computes paths from the edges, so this only affects the spec text)`);
    }
  }
  for (const m of input.muscleCoverageIds) for (const id of m.ids) if (!byId.has(id)) errors.push(`Muscle coverage "${m.muscle}" mentions unknown skill ${id}`);

  // Standards: 2 sexes × 3 tiers per skill
  for (const s of skills) {
    const rows = standards.filter((r) => r.skill_id === s.id);
    if (rows.length !== 6) errors.push(`${s.id} has ${rows.length} standard rows, expected 6`);
  }
  for (const s of skills) {
    if (s.metric === 'load' && !standards.some((r) => r.skill_id === s.id && r.parsed?.load_bw)) {
      warnings.push(`${s.id} ${s.name} is a load skill but its standards name no load (it may be only in the name), so the women's default can't scale it`);
    }
  }
  for (const r of standards.filter((x) => x.source === 'needs_manual' && x.sex === 'male')) {
    warnings.push(`${r.skill_id} Tier II needs a manual value: ${r.note}`);
  }

  return { errors, warnings };
}
