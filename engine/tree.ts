// Tree helpers the app and the generator share: prerequisites, goal paths,
// domain ranks and standards for a member.
import type { Domain, Edge, Sex, Skill, SkillState, Standard } from './types.ts';

export const DOMAINS: { id: Domain; name: string }[] = [
  { id: 'P', name: 'Push' }, { id: 'H', name: 'Handstand' }, { id: 'V', name: 'Pull' }, { id: 'L', name: 'Levers' },
  { id: 'C', name: 'Core' }, { id: 'G', name: 'Legs' }, { id: 'A', name: 'Arms' }, { id: 'F', name: 'Flexibility' },
  { id: 'M', name: 'Mobility' }, { id: 'X', name: 'Compound' }, { id: 'E', name: 'Engine' },
];

export interface Requirement {
  /** Any one of these is enough (an either/or group has 2+). */
  options: { skill: string; mastery: boolean }[];
}

/** A skill's hard and mastery prerequisites, grouped so either/or options sit together. */
export function requirements(skillId: string, edges: Edge[]): Requirement[] {
  const groups = new Map<string, Requirement>();
  for (const e of edges) {
    if (e.child !== skillId || e.kind === 'support') continue;
    const key = e.or_group ?? e.parent;
    if (!groups.has(key)) groups.set(key, { options: [] });
    groups.get(key)!.options.push({ skill: e.parent, mastery: e.kind === 'mastery' });
  }
  return [...groups.values()];
}

export const unlocks = (skillId: string, edges: Edge[]) =>
  edges.filter((e) => e.parent === skillId && e.kind !== 'support').map((e) => e.child);

/** Support links in both directions: skills that help this one, and skills this one helps. */
export function supportLinks(skillId: string, edges: Edge[]) {
  return {
    helpedBy: edges.filter((e) => e.child === skillId && e.kind === 'support').map((e) => ({ skill: e.parent, why: e.why ?? null })),
    helps: edges.filter((e) => e.parent === skillId && e.kind === 'support').map((e) => ({ skill: e.child, why: e.why ?? null })),
  };
}

/** Is the requirement met by these held skills (claimed or passed, tier by id)? */
export function requirementMet(req: Requirement, tiers: Map<string, number>): boolean {
  return req.options.some((o) => (tiers.get(o.skill) ?? 0) >= (o.mastery ? 3 : 1));
}

/**
 * Every skill on the way to a goal that isn't held yet, across domains, plus the
 * support links that feed them. For either/or groups the path follows the option
 * the member is closest to (one already held, else the first listed).
 */
export function goalPath(goal: string, edges: Edge[], tiers: Map<string, number>): { path: string[]; support: string[] } {
  const path = new Set<string>();
  const visit = (id: string, needTier: number) => {
    if ((tiers.get(id) ?? 0) >= needTier || path.has(id)) return;
    path.add(id);
    for (const req of requirements(id, edges)) {
      if (requirementMet(req, tiers)) continue;
      const pick = req.options.find((o) => tiers.has(o.skill)) ?? req.options[0]!;
      visit(pick.skill, pick.mastery ? 3 : 1);
    }
  };
  visit(goal, 1);
  const support = new Set<string>();
  for (const id of path) {
    for (const e of edges) if (e.child === id && e.kind === 'support' && !tiers.has(e.parent)) support.add(e.parent);
  }
  return { path: [...path], support: [...support].filter((s) => !path.has(s)) };
}

/**
 * Domain rank: the highest ring where the member has passed 3 skills
 * (2 in domains with fewer than 15 skills). Rings count upward: a higher-ring
 * pass also counts toward lower rings. -1 when no ring qualifies yet.
 */
export function domainRank(domain: Domain, skills: Skill[], passed: { skill_id: string; dimmed?: boolean }[]): number {
  const inDomain = skills.filter((s) => s.domain === domain);
  const need = inDomain.length < 15 ? 2 : 3;
  const ringOf = new Map(inDomain.map((s) => [s.id, s.ring]));
  const rings = passed.filter((p) => !p.dimmed && ringOf.has(p.skill_id)).map((p) => ringOf.get(p.skill_id)!);
  let best = -1;
  for (let r = 0; r <= 5; r++) if (rings.filter((x) => x >= r).length >= need) best = r;
  return best;
}

/** The standards a member sees for a skill: their sex, tiers I-III. */
export function standardsFor(skillId: string, sex: Sex, standards: Standard[]) {
  return ([1, 2, 3] as const).map((tier) => standards.find((s) => s.skill_id === skillId && s.sex === sex && s.tier === tier) ?? null);
}

/** Tier held per skill (claimed or passed). */
export function heldTiers(states: SkillState[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of states) if (s.tier && (s.status === 'claimed' || s.status === 'passed' || s.status === 'dimmed')) m.set(s.skill_id, s.tier);
  return m;
}
