// Builds the seed data (skills, edges, standards) from the parsed spec.
import { DOMAINS, ID_RE, expandIds, type Domain, type Spec, type SpecSkillRow } from './spec.ts';
import { parseStandard, scaleLoads, tierTwo, type Parsed } from './tokens.ts';

export type Mode = 'BW' | 'WC' | 'FW';
export type Metric = 'reps' | 'hold' | 'load' | 'time' | 'distance' | 'range';
export type Camera = 'side' | 'front' | 'front_or_side' | 'none';
export type Sex = 'male' | 'female';

export interface Skill {
  id: string;
  name: string;
  domain: Domain;
  domain_name: string;
  ring: number;
  mode: Mode;
  metric: Metric;
  /** higher = more is better (reps, seconds, load); lower = a faster time wins */
  direction: 'higher' | 'lower';
  pass: string;
  mastered: string;
  camera: Camera;
  /** Each entry is one item needed; "a|b" means either works. Empty = no equipment. */
  equipment: string[];
  inferred: ('metric' | 'camera' | 'equipment')[];
}

export interface Edge {
  parent: string;
  child: string;
  kind: 'hard' | 'mastery' | 'support';
  /** Edges that share an or_group are alternatives: any one of them is enough. */
  or_group: string | null;
  cross_domain: boolean;
  why?: string;
}

export interface Standard {
  skill_id: string;
  sex: Sex;
  tier: 1 | 2 | 3;
  text: string | null;
  parsed: Parsed | null;
  source: 'spec' | 'computed' | 'manual' | 'default_tune_later' | 'needs_manual';
  note?: string;
}

export interface InferredFields {
  equipment: Record<string, string[]>;
  camera: Record<string, Camera>;
  metric: Record<string, Metric>;
  tier2?: Record<string, string>;
}

// Women's load defaults (decided Dec 2026, tune with real data).
export const WOMEN_UPPER = 0.625;
export const WOMEN_LOWER = 0.8;
const WOMEN_LOAD_DOMAINS = new Set(['X', 'G', 'A']);
const X_UPPER = new Set(expandIds('X9–X18 X23'));

export function bodyRegion(id: string): 'upper' | 'lower' {
  const d = id[0];
  if (d === 'A') return 'upper';
  if (d === 'X') return X_UPPER.has(id) ? 'upper' : 'lower';
  return 'lower'; // G
}

export function cleanName(name: string): string {
  return name
    .replace(/\s*\(WC\)\s*/, ' ')
    .replace(/,\s*WC\)/, ')')
    .replace(/\s+/g, ' ')
    .trim();
}

export function modeOf(row: SpecSkillRow): Mode {
  if (row.mode) {
    if (row.mode !== 'BW' && row.mode !== 'WC' && row.mode !== 'FW') throw new Error(`Spec line ${row.line}: bad mode ${row.mode}`);
    return row.mode;
  }
  return /\bWC\b/.test(row.name) ? 'WC' : 'BW';
}

export function guessMetric(row: SpecSkillRow): { metric: Metric; direction: 'higher' | 'lower' } {
  const d = row.id[0];
  const both = `${row.pass} ${row.mastered}`;
  if (d === 'E') {
    if (row.pass.includes('/')) return { metric: 'time', direction: 'lower' };
    if (/unbroken/.test(row.pass) && !/min/.test(row.pass)) return { metric: 'reps', direction: 'higher' };
    return { metric: 'time', direction: 'higher' };
  }
  if (/x BW|% BW/.test(both)) return { metric: 'load', direction: 'higher' };
  if (d !== 'F' && d !== 'M' && /\b\d+ m\b|your height|cm box/.test(row.pass)) return { metric: 'distance', direction: 'higher' };
  if (d === 'F') return { metric: 'range', direction: 'higher' };
  if (d === 'M' && /cm|°|grip|width|Thumbs/.test(both)) return { metric: 'range', direction: 'higher' };
  if (/^(\d+x)?\d+s\b|^\d+ min\b/.test(row.mastered)) return { metric: 'hold', direction: 'higher' };
  return { metric: 'reps', direction: 'higher' };
}

export function defaultCamera(row: SpecSkillRow): Camera {
  return row.id[0] === 'E' ? 'none' : 'side';
}

export function buildSkills(spec: Spec, inferred: InferredFields): Skill[] {
  return spec.skills.map((row) => {
    const domain = row.id[0] as Domain;
    const flags: Skill['inferred'] = ['metric'];
    const guessed = guessMetric(row);
    const metric = inferred.metric[row.id] ?? guessed.metric;
    if (row.id[0] !== 'E') flags.push('camera');
    if (inferred.equipment[row.id]) flags.push('equipment');
    return {
      id: row.id,
      name: cleanName(row.name),
      domain,
      domain_name: spec.domainNames[domain] ?? domain,
      ring: row.ring,
      mode: modeOf(row),
      metric,
      direction: guessed.direction,
      pass: row.pass,
      mastered: row.mastered,
      camera: inferred.camera[row.id] ?? defaultCamera(row),
      equipment: inferred.equipment[row.id] ?? [],
      inferred: flags,
    };
  });
}

/** "P8(III), P11, M14" / "P2 or P3" / "none" → edges. Throws on anything it can't read. */
export function parseRequires(child: string, requires: string, line = 0): Edge[] {
  if (requires.trim().toLowerCase() === 'none') return [];
  const edges: Edge[] = [];
  let group = 0;
  for (const part of requires.split(',').map((s) => s.trim())) {
    const alts = part.split(/\s+or\s+/).map((s) => s.trim());
    const orGroup = alts.length > 1 ? `${child}:or${++group}` : null;
    for (const alt of alts) {
      const m = alt.match(/^([A-Z]\d+)(\(III\))?$/);
      if (!m) throw new Error(`Spec line ${line}: can't read prerequisite "${alt}" for ${child}`);
      edges.push({
        parent: m[1]!,
        child,
        kind: m[2] ? 'mastery' : 'hard',
        or_group: orGroup,
        cross_domain: m[1]![0] !== child[0],
      });
    }
  }
  return edges;
}

export function buildEdges(spec: Spec): Edge[] {
  const edges = spec.skills.flatMap((s) => parseRequires(s.id, s.requires, s.line));
  for (const s of spec.support) {
    edges.push({ parent: s.from, child: s.to, kind: 'support', or_group: null, cross_domain: s.from[0] !== s.to[0], why: s.why });
  }
  return edges;
}

function standardsFor(skill: Skill, sex: Sex, pass: string, mastered: string, source: Standard['source'], note?: string, manualT2?: string): Standard[] {
  const t2 = tierTwo(pass, mastered);
  const row = (tier: 1 | 2 | 3, text: string | null, src: Standard['source'], n?: string): Standard => ({
    skill_id: skill.id,
    sex,
    tier,
    text,
    parsed: text === null ? null : parseStandard(text),
    source: src,
    ...(n ? { note: n } : {}),
  });
  return [
    row(1, pass, source, note),
    manualT2 !== undefined
      ? row(2, manualT2, 'manual', 'Filled by hand in seed/source/inferred-fields.json')
      : t2.text === null
        ? row(2, null, 'needs_manual', t2.reason)
        : row(2, t2.text, 'computed', 'Midpoint between Pass and Mastered'),
    row(3, mastered, source, note),
  ];
}

export function buildStandards(skills: Skill[], manual: Record<string, string> = {}): Standard[] {
  const out: Standard[] = [];
  for (const s of skills) {
    const m = manual[s.id];
    if (s.domain === 'E' && s.pass.includes('/')) {
      const [mp, wp] = s.pass.split('/').map((x) => x.trim()) as [string, string];
      const [mm, wm] = s.mastered.split('/').map((x) => x.trim()) as [string, string];
      const [m1, m2] = m?.split('/').map((x) => x.trim()) ?? [];
      out.push(...standardsFor(s, 'male', mp, mm, 'spec', undefined, m1), ...standardsFor(s, 'female', wp, wm, 'spec', undefined, m2 ?? m1));
      continue;
    }
    out.push(...standardsFor(s, 'male', s.pass, s.mastered, 'spec', undefined, m));
    const hasLoad = /x BW|% BW/.test(`${s.pass} ${s.mastered}`);
    if (hasLoad && WOMEN_LOAD_DOMAINS.has(s.domain)) {
      const region = bodyRegion(s.id);
      const f = region === 'upper' ? WOMEN_UPPER : WOMEN_LOWER;
      const note = `Default, tune later: ${f * 100}% of men's load (${region} body), rounded to 2.5% BW`;
      out.push(...standardsFor(s, 'female', scaleLoads(s.pass, f), scaleLoads(s.mastered, f), 'default_tune_later', note, m === undefined ? undefined : scaleLoads(m, f)));
    } else if (hasLoad) {
      const note = `Same as men's: load skill outside X/G/A, so the women's default rule doesn't cover it. Confirm.`;
      out.push(...standardsFor(s, 'female', s.pass, s.mastered, 'spec', note, m));
    } else {
      out.push(...standardsFor(s, 'female', s.pass, s.mastered, 'spec', undefined, m));
    }
  }
  return out;
}

export function domainOrder(id: string): number {
  return DOMAINS.indexOf(id[0] as Domain) * 1000 + +id.slice(1);
}

export const isId = (s: string) => ID_RE.test(s);

export interface RankRule {
  rank: number;
  name_male: string;
  kanji_male: string;
  meaning_male: string;
  name_female: string;
  kanji_female: string;
  meaning_female: string;
  requirement: Record<string, unknown>;
  requirement_text: string;
}

export interface RankSource {
  ranks: Record<string, { text: string; requirement: Record<string, unknown> }>;
}

/** Names from the spec's ladder, requirements from seed/source/rank-requirements.json. */
export function buildRankRules(spec: Spec, source: RankSource): RankRule[] {
  return spec.ranks.map((r) => {
    const src = source.ranks[String(r.rank)];
    if (!src) throw new Error(`Rank ${r.rank} is in the spec but not in seed/source/rank-requirements.json`);
    if (src.text !== r.requirement) {
      throw new Error(`Rank ${r.rank}: the spec says "${r.requirement}" but rank-requirements.json encodes "${src.text}". Update the JSON to match.`);
    }
    return {
      rank: r.rank,
      name_male: r.male.name, kanji_male: r.male.kanji, meaning_male: r.male.meaning,
      name_female: r.female.name, kanji_female: r.female.kanji, meaning_female: r.female.meaning,
      requirement: src.requirement,
      requirement_text: r.requirement,
    };
  });
}
