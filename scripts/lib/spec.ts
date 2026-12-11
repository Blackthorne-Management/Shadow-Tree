// Reads docs/shadow-tree-spec.md and pulls out the tables the seed is built from.
// The spec stays the one editable source: change a cell there, rerun `npm run seed`.

export const DOMAINS = ['P', 'H', 'V', 'L', 'C', 'G', 'A', 'F', 'M', 'X', 'E'] as const;
export type Domain = (typeof DOMAINS)[number];
export const ID_RE = /^[PHVLCGAFMXE]\d+$/;
export const ID_IN_TEXT = /\b([PHVLCGAFMXE]\d+)(\(III\))?/g;

export interface SpecSkillRow {
  id: string;
  name: string; // as written in the spec, including "(WC)"
  ring: number;
  mode: string | null; // only the X table has a Mode column
  requires: string; // e.g. "P8(III), P11, M14" or "P2 or P3" or "none"
  pass: string;
  mastered: string;
  line: number; // line number in the spec, for error messages
}

export interface SpecSupportRow {
  from: string;
  to: string;
  why: string;
  line: number;
}

export interface SpecMapSize {
  nodes: number;
  perDomain: Record<string, number>;
  supportLinks: number;
}

export interface Spec {
  skills: SpecSkillRow[];
  support: SpecSupportRow[];
  mapSize: SpecMapSize;
  domainNames: Record<string, string>;
  fwRanges: string[]; // "X3–X14", "X24–X28"
  goalPaths: { goal: string; path: string[]; line: number }[];
  muscleCoverageIds: { muscle: string; ids: string[] }[];
  ranks: SpecRankRow[];
}

export interface SpecRankRow {
  rank: number;
  male: { name: string; kanji: string; meaning: string };
  female: { name: string; kanji: string; meaning: string };
  requirement: string;
  line: number;
}

/** "Naegi 苗木 (sapling)" → parts */
export function splitRankName(cell: string, line: number) {
  const m = cell.match(/^(.+?) (\S+) \((.+)\)$/);
  if (!m) throw new Error(`Spec line ${line}: can't read rank name "${cell}"`);
  return { name: m[1]!, kanji: m[2]!, meaning: m[3]! };
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

const isTableRow = (line: string) => line.trim().startsWith('|');

/** Expand "L5–L9" style ranges into IDs. */
export function expandIds(text: string): string[] {
  const out: string[] = [];
  const re = /\b([PHVLCGAFMXE])(\d+)(?:\s*[–-]\s*\1?(\d+))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const a = +m[2]!;
    const b = m[3] ? +m[3] : a;
    for (let i = a; i <= b; i++) out.push(`${m[1]}${i}`);
  }
  return out;
}

export function parseSpec(markdown: string): Spec {
  const lines = markdown.split(/\r?\n/);
  const skills: SpecSkillRow[] = [];
  const support: SpecSupportRow[] = [];
  const goalPaths: Spec['goalPaths'] = [];
  const muscleCoverageIds: Spec['muscleCoverageIds'] = [];
  const domainNames: Record<string, string> = {};
  const ranks: SpecRankRow[] = [];
  let section = '';

  lines.forEach((raw, i) => {
    const lineNo = i + 1;
    if (raw.startsWith('#')) {
      section = raw.replace(/^#+\s*/, '');
      return;
    }
    if (!isTableRow(raw)) return;
    const c = cells(raw);
    if (c.every((x) => /^-*$/.test(x.replace(/\s/g, '')))) return; // separator row

    if (section === 'Domains (branches)' && c.length === 3 && c[0] !== 'Code') {
      domainNames[c[0]!] = c[1]!;
      return;
    }
    if (section === 'Support links (non-blocking)' && c[0] !== 'From') {
      const from = c[0]!.match(/^([A-Z]\d+)/)?.[1];
      const to = c[1]!.match(/^([A-Z]\d+)/)?.[1];
      if (from && to) support.push({ from, to, why: c[2] ?? '', line: lineNo });
      return;
    }
    if (section === 'The ladder' && /^\d+$/.test(c[0] ?? '')) {
      ranks.push({ rank: +c[0]!, male: splitRankName(c[1]!, lineNo), female: splitRankName(c[2]!, lineNo), requirement: c[3]!, line: lineNo });
      return;
    }
    if (section === 'Goal paths' && c[0] !== 'Goal') {
      goalPaths.push({ goal: c[0]!, path: [...(c[1] ?? '').matchAll(ID_IN_TEXT)].map((m) => m[1]!), line: lineNo });
      return;
    }
    if (section === 'Muscle coverage at every level' && c[0] !== 'Muscle group') {
      muscleCoverageIds.push({ muscle: c[0]!, ids: expandIds(`${c[1]} ${c[2]}`) });
      return;
    }
    if (!ID_RE.test(c[0] ?? '')) return;
    if (c.length === 6) {
      const [id, name, ring, requires, pass, mastered] = c as [string, string, string, string, string, string];
      skills.push({ id, name, ring: ringNum(ring, lineNo), mode: null, requires, pass, mastered, line: lineNo });
    } else if (c.length === 7) {
      const [id, name, mode, ring, requires, pass, mastered] = c as [string, string, string, string, string, string, string];
      skills.push({ id, name, ring: ringNum(ring, lineNo), mode, requires, pass, mastered, line: lineNo });
    } else {
      throw new Error(`Spec line ${lineNo}: skill row ${c[0]} has ${c.length} columns, expected 6 or 7`);
    }
  });

  const sizeLine = lines.find((l) => l.startsWith('Map size:'));
  if (!sizeLine) throw new Error('Spec has no "Map size:" line');
  const nodes = +(sizeLine.match(/(\d+) nodes/)?.[1] ?? NaN);
  const supportLinks = +(sizeLine.match(/(\d+) support links/)?.[1] ?? NaN);
  const perDomain: Record<string, number> = {};
  for (const m of (sizeLine.match(/\(([^)]*)\)/)?.[1] ?? '').matchAll(/([A-Z]) (\d+)/g)) perDomain[m[1]!] = +m[2]!;

  const fwLine = lines.find((l) => l.includes('hides barbell lifts (FW:')) ?? '';
  const fwRanges = (fwLine.match(/\(FW: ([^)]*)\)/)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);

  return { skills, support, mapSize: { nodes, perDomain, supportLinks }, domainNames, fwRanges, goalPaths, muscleCoverageIds, ranks };
}

function ringNum(ring: string, line: number): number {
  const m = ring.match(/^R([0-5])$/);
  if (!m) throw new Error(`Spec line ${line}: bad ring "${ring}"`);
  return +m[1]!;
}
