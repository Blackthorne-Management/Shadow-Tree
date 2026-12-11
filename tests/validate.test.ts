import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseRequires, type Edge, type Skill, type Standard } from '../scripts/lib/build.ts';
import { validate, type ValidationInput } from '../scripts/lib/validate.ts';

const skill = (id: string, ring: number, mode: Skill['mode'] = 'BW'): Skill => ({
  id, name: id, domain: id[0] as Skill['domain'], domain_name: '', ring, mode, metric: 'reps', direction: 'higher',
  pass: '1 rep', mastered: '3x5', camera: 'side', equipment: [], inferred: [],
});
const sixRows = (id: string): Standard[] =>
  (['male', 'female'] as const).flatMap((sex) => ([1, 2, 3] as const).map((tier) => ({ skill_id: id, sex, tier, text: 'x', parsed: {}, source: 'spec' as const })));

function input(skills: Skill[], edges: Edge[], over: Partial<ValidationInput> = {}): ValidationInput {
  const perDomain: Record<string, number> = {};
  for (const s of skills) perDomain[s.domain] = (perDomain[s.domain] ?? 0) + 1;
  return {
    skills, edges, standards: skills.flatMap((s) => sixRows(s.id)),
    mapSize: { nodes: skills.length, perDomain, supportLinks: edges.filter((e) => e.kind === 'support').length },
    fwRanges: [], goalPaths: [], muscleCoverageIds: [], ...over,
  };
}
const hard = (parent: string, child: string): Edge => ({ parent, child, kind: 'hard', or_group: null, cross_domain: parent[0] !== child[0] });

describe('parseRequires', () => {
  it('reads hard, mastery and either/or prerequisites', () => {
    expect(parseRequires('P12', 'P8(III), P11, M14').map((e) => [e.parent, e.kind, e.cross_domain])).toEqual([
      ['P8', 'mastery', false], ['P11', 'hard', false], ['M14', 'hard', true],
    ]);
    const or = parseRequires('P4', 'P2 or P3');
    expect(or.map((e) => e.or_group)).toEqual(['P4:or1', 'P4:or1']);
    expect(parseRequires('P1', 'none')).toEqual([]);
    expect(() => parseRequires('P1', 'P2 and stuff')).toThrow();
  });
});

describe('validate', () => {
  const base = [skill('P1', 0), skill('P2', 1), skill('P3', 2)];
  it('passes a clean graph', () => {
    expect(validate(input(base, [hard('P1', 'P2'), hard('P2', 'P3')])).errors).toEqual([]);
  });
  it('fails on unknown IDs', () => {
    expect(validate(input(base, [hard('P1', 'P2'), hard('P9', 'P3')])).errors.join()).toMatch(/Unknown skill P9/);
  });
  it('fails on cycles', () => {
    expect(validate(input(base, [hard('P1', 'P2'), hard('P2', 'P3'), hard('P3', 'P2')])).errors.join()).toMatch(/Cycle/);
  });
  it('fails when the ring goes down along a hard edge', () => {
    expect(validate(input(base, [hard('P1', 'P2'), hard('P3', 'P2'), hard('P1', 'P3')])).errors.join()).toMatch(/Ring goes down: P3/);
  });
  it('fails on a skill that can never be unlocked, or an R2+ skill with no prerequisites', () => {
    expect(validate(input(base, [hard('P1', 'P2')])).errors.join()).toMatch(/P3 has no prerequisites but is at R2/);
  });
  it('warns, not fails, on an R1 starting point and skills that only hang off it', () => {
    const r = validate(input([skill('M1', 1), skill('M2', 2)], [hard('M1', 'M2')]));
    expect(r.errors).toEqual([]);
    expect(r.warnings.join()).toMatch(/M1 is a starting point at R1/);
    expect(r.warnings.join()).toMatch(/No path from any R0 skill.*M2/);
  });
  it('fails when counts do not match the map size line', () => {
    const i = input(base, [hard('P1', 'P2'), hard('P2', 'P3')]);
    i.mapSize = { nodes: 4, perDomain: { P: 4 }, supportLinks: 1 };
    const errs = validate(i).errors.join('\n');
    expect(errs).toMatch(/Spec says 4 skills, found 3/);
    expect(errs).toMatch(/Domain P: spec says 4/);
    expect(errs).toMatch(/1 support links, found 0/);
  });
  it('fails when FW skills do not match the calisthenics-only list', () => {
    const i = input([skill('X1', 0), skill('X2', 1, 'FW')], [hard('X1', 'X2')], { fwRanges: ['X1–X1'] });
    expect(validate(i).errors.join()).toMatch(/X1 as a barbell/);
  });
});

describe('the real seed', () => {
  const read = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../seed/${f}`, import.meta.url), 'utf8')) as T;
  it('has no validation errors and matches the spec counts', () => {
    const skills = read<Skill[]>('skills.json');
    const r = validate({ skills, edges: read('edges.json'), standards: read('standards.json'), ...read<object>('spec-meta.json') } as ValidationInput);
    expect(r.errors).toEqual([]);
    expect(skills).toHaveLength(207);
  });
});
