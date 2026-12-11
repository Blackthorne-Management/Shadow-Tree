import { describe, expect, it } from 'vitest';
import { answer, claimFor, LINES, linesFor, nextQuestion, startLine } from '../../engine/placement.ts';
import { domainRank, goalPath, requirements } from '../../engine/tree.ts';
import { checkRequirement, requirementMetTs, type CountedSkill } from '../../engine/rank.ts';
import { catalog, rankRules } from './fixtures.ts';

const byId = new Map(catalog.skills.map((s) => [s.id, s]));

describe('placement lines', () => {
  it('use real skills from one domain, easiest first', () => {
    for (const l of LINES) {
      for (const id of l.skills) expect(byId.get(id)?.domain).toBe(l.domain);
      const rings = l.skills.map((id) => byId.get(id)!.ring);
      expect(rings).toEqual([...rings].sort((a, b) => a - b));
    }
  });
  it('cover every domain', () => {
    expect(new Set(LINES.map((l) => l.domain)).size).toBe(11);
  });
  it('start mid-line and find the hardest yes in a few questions', () => {
    const line = LINES.find((l) => l.id === 'pullup')!;
    // Member can do up to V6 (chest-to-bar)
    const can = new Set(['V1', 'V3', 'V4', 'V6']);
    let st = startLine(line);
    const first = nextQuestion(st, catalog.skills)!;
    expect(first.skill).toBe('V6'); // the middle of 7
    let asked = 0;
    for (let q = nextQuestion(st, catalog.skills); q; q = nextQuestion(st, catalog.skills)) {
      st = answer(st, can.has(q.skill));
      asked++;
    }
    expect(asked).toBeLessThanOrEqual(3);
    expect(claimFor(st)).toEqual({ skill: 'V6', tier: 1 });
  });
  it('all no: no claim', () => {
    let st = startLine(LINES[0]!);
    for (let q = nextQuestion(st, catalog.skills); q; q = nextQuestion(st, catalog.skills)) st = answer(st, false);
    expect(claimFor(st)).toBeNull();
  });
  it('calisthenics-only mode skips barbell lines', () => {
    expect(linesFor('calisthenics', catalog.skills).some((l) => l.id === 'deadlift')).toBe(false);
    expect(linesFor('hybrid', catalog.skills).some((l) => l.id === 'deadlift')).toBe(true);
  });
});

describe('tree helpers', () => {
  it('groups either/or prerequisites', () => {
    const req = requirements('P4', catalog.edges);
    expect(req.some((r) => r.options.length === 2)).toBe(true);
  });
  it('goal path lists every unheld skill on the way, across domains', () => {
    const { path } = goalPath('V4', catalog.edges, new Map());
    expect(path).toContain('V4');
    expect(path).toContain('V1');
    const held = goalPath('V4', catalog.edges, new Map([['V3', 1], ['V2', 1], ['V1', 1]]));
    expect(held.path).toEqual(['V4']);
  });
  it('domain rank: highest ring with 3 passes (2 in small domains)', () => {
    expect(domainRank('P', catalog.skills, [{ skill_id: 'P1' }, { skill_id: 'P2' }])).toBe(-1);
    expect(domainRank('P', catalog.skills, [{ skill_id: 'P1' }, { skill_id: 'P4' }, { skill_id: 'P8' }])).toBe(0);
    expect(domainRank('P', catalog.skills, [{ skill_id: 'P4' }, { skill_id: 'P5' }, { skill_id: 'P8' }])).toBe(1);
    expect(domainRank('A', catalog.skills, [{ skill_id: 'A11' }, { skill_id: 'A12' }])).toBe(3); // A has 12 skills
    expect(domainRank('P', catalog.skills, [{ skill_id: 'P4' }, { skill_id: 'P5' }, { skill_id: 'P8', dimmed: true }])).toBe(-1); // a dimmed skill doesn't count
  });
});

describe('rank progress (mirrors the database rules)', () => {
  const c = (ids: string[], tier = 1): CountedSkill[] => ids.map((id) => ({ skill_id: id, domain: byId.get(id)!.domain, ring: byId.get(id)!.ring, tier }));
  const rule = (n: number) => rankRules.find((r) => r.rank === n)!.requirement;

  it('rank 1 needs placement and a first workout with its photo', () => {
    expect(requirementMetTs(rule(1), [], { placementDone: true })).toBe(false);
    expect(requirementMetTs(rule(1), [], { placementDone: true, firstWorkoutWithPhoto: true })).toBe(true);
  });
  it('rank 2: 6 R0 across 3+ domains, no domain over 40%', () => {
    expect(requirementMetTs(rule(2), c(['P1', 'P2', 'P3', 'V1', 'V2', 'C1']))).toBe(false); // P supplies 3 > 40% cap of 2
    expect(requirementMetTs(rule(2), c(['P1', 'P2', 'V1', 'V2', 'C1', 'C2']))).toBe(true);
    const checks = checkRequirement(rule(2), c(['P1', 'P2', 'V1']));
    expect(checks.find((x) => x.label === 'Domains')).toMatchObject({ have: 2, need: 3, met: false });
  });
  it('Engine counts for at most 2', () => {
    expect(requirementMetTs(rule(2), c(['E1', 'E2', 'E4', 'P1', 'V1', 'C1']))).toBe(false);
    expect(requirementMetTs(rule(2), c(['E1', 'E2', 'G1', 'P1', 'V1', 'C1']))).toBe(true);
  });
  it('higher-ring skills fill lower-ring slots', () => {
    expect(requirementMetTs(rule(2), c(['P4', 'P5', 'V4', 'V5', 'C4', 'C5']))).toBe(true);
  });
  it('rank 5 needs Mastered skills', () => {
    const many = c(['P4', 'P5', 'P6', 'P7', 'P14', 'V3', 'V4', 'V5', 'L2', 'C4', 'C5', 'G5', 'G6', 'G7', 'A1', 'F2', 'M3', 'P8', 'P9', 'V6', 'L3', 'G8', 'C6', 'H3']);
    const checks = checkRequirement(rule(5), many);
    expect(checks.find((x) => x.label.startsWith('Mastered'))!.met).toBe(false);
  });
});
