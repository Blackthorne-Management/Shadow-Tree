// Rank progress for the app: the same rules as tree.rank_requirement_met() in
// the database, broken down so the app can show what's still missing.
// The database decides ranks; this only explains them.
import type { Domain } from './types.ts';

export interface RankRequirement {
  special?: 'placement_and_first_workout';
  rings?: Record<string, number>;
  min_domains?: number;
  mastered?: number;
  flex_mob?: number;
  any_of?: string[];
}

export interface RankRule {
  rank: number;
  name_male: string;
  name_female: string;
  kanji_male: string;
  kanji_female: string;
  meaning_male: string;
  meaning_female: string;
  requirement: RankRequirement;
  requirement_text: string;
}

/** A skill that counts toward rank: passed (not claimed), not dimmed, not hidden by the mode. */
export interface CountedSkill {
  skill_id: string;
  domain: Domain;
  ring: number;
  tier: number;
}

export interface RankCheck {
  label: string;
  have: number;
  need: number;
  met: boolean;
}

export function checkRequirement(
  req: RankRequirement,
  counted: CountedSkill[],
  extra: { placementDone?: boolean; firstWorkoutWithPhoto?: boolean } = {},
): RankCheck[] {
  if (req.special === 'placement_and_first_workout') {
    return [
      { label: 'Placement done', have: extra.placementDone ? 1 : 0, need: 1, met: !!extra.placementDone },
      { label: 'First workout with its photo', have: extra.firstWorkoutWithPhoto ? 1 : 0, need: 1, met: !!extra.firstWorkoutWithPhoto },
    ];
  }
  const checks: RankCheck[] = [];
  const rings = Object.entries(req.rings ?? {}).map(([k, v]) => [Number(k), v] as const);
  const total = rings.reduce((n, [, v]) => n + v, 0);
  const cap = Math.floor(0.4 * total);
  const ecap = Math.min(cap, 2);
  const minRing = rings.length ? Math.min(...rings.map(([r]) => r)) : 0;

  for (const [ring] of [...rings].sort((a, b) => b[0] - a[0])) {
    const need = rings.filter(([r]) => r >= ring).reduce((n, [, v]) => n + v, 0);
    const perDomain = new Map<Domain, number>();
    for (const c of counted) if (c.ring >= ring) perDomain.set(c.domain, (perDomain.get(c.domain) ?? 0) + 1);
    let have = 0;
    for (const [d, n] of perDomain) have += Math.min(d === 'E' ? ecap : cap, n);
    checks.push({ label: ring === minRing && rings.length > 1 ? `R${ring}+ skills (all rings together)` : `R${ring}+ skills`, have, need, met: have >= need });
  }
  if (req.min_domains !== undefined) {
    const have = new Set(counted.filter((c) => c.ring >= minRing).map((c) => c.domain)).size;
    checks.push({ label: 'Domains', have, need: req.min_domains, met: have >= req.min_domains });
  }
  if (req.mastered !== undefined) {
    const m = counted.filter((c) => c.tier === 3);
    const have = m.filter((c) => c.domain !== 'E').length + Math.min(2, m.filter((c) => c.domain === 'E').length);
    checks.push({ label: 'Mastered (Tier III)', have, need: req.mastered, met: have >= req.mastered });
  }
  if (req.flex_mob !== undefined) {
    const have = counted.filter((c) => c.domain === 'F' || c.domain === 'M').length;
    checks.push({ label: 'Flexibility or Mobility skills', have, need: req.flex_mob, met: have >= req.flex_mob });
  }
  if (req.any_of) {
    const have = counted.some((c) => req.any_of!.includes(c.skill_id)) ? 1 : 0;
    checks.push({ label: `One of ${req.any_of.join(' or ')}`, have, need: 1, met: have === 1 });
  }
  return checks;
}

export const requirementMetTs = (req: RankRequirement, counted: CountedSkill[], extra = {}) =>
  checkRequirement(req, counted, extra).every((c) => c.met);
