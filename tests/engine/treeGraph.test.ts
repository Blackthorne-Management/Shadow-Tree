import { describe, expect, it } from 'vitest';
import { crossDomainNeeds, domainLayout, focusGraph, startSkill, type Status } from '../../app/src/lib/treeGraph.ts';
import { catalog } from './fixtures.ts';

const byId = new Map(catalog.skills.map((s) => [s.id, s]));
const all = () => true;

describe('focus view', () => {
  it('shows a skill with 1 step back and 1-2 forward, at most 8 nodes, same area only', () => {
    for (const s of catalog.skills) {
      const g = focusGraph(s.id, catalog.edges, byId, all);
      const ids = [g.center, ...g.parents, ...g.children, ...g.grandchildren];
      expect(ids.length).toBeLessThanOrEqual(9);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(byId.get(id)!.domain).toBe(s.domain);
      for (const e of g.edges) expect(byId.get(e.parent)!.domain).toBe(byId.get(e.child)!.domain);
    }
  });
  it('lists the push-up with its easier push-ups behind it and harder ones ahead', () => {
    const g = focusGraph('P4', catalog.edges, byId, all);
    expect(g.parents.length).toBeGreaterThan(0);
    expect(g.children.length).toBeGreaterThan(0);
  });
  it('flags prerequisites from other areas as chips', () => {
    expect(crossDomainNeeds('L4', catalog.edges, byId).sort()).toEqual(['C1', 'V4']);
  });
});

describe('where to start', () => {
  const status = (m: Record<string, Status>) => (id: string): Status => m[id] ?? (byId.get(id)!.ring === 0 ? 'available' : 'locked');
  it('picks the next open skill beside what the member has', () => {
    const st = status({ P1: 'passed', P2: 'available', P3: 'available', P4: 'locked' });
    const s = startSkill(catalog.skills, catalog.edges, st, [], new Map());
    expect(catalog.edges.some((e) => e.child === s && e.parent === 'P1')).toBe(true);
  });
  it('picks an easy starting skill for a new member', () => {
    const s = startSkill(catalog.skills, catalog.edges, status({}), [], new Map());
    expect(byId.get(s!)!.ring).toBe(0);
  });
});

describe('domain view', () => {
  it('grows upward: higher rings sit higher, every skill placed', () => {
    const lay = domainLayout('P', catalog.skills, catalog.edges, { minWidth: 390, col: 96, row: 150, pad: 40 });
    const push = catalog.skills.filter((s) => s.domain === 'P');
    expect(lay.nodes.size).toBe(push.length);
    for (const s of push) for (const t of push) if (s.ring < t.ring) expect(lay.nodes.get(s.id)!.y).toBeGreaterThan(lay.nodes.get(t.id)!.y);
    for (const e of lay.edges) expect(byId.get(e.parent)!.domain).toBe('P');
  });
});
