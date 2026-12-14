import { describe, expect, it } from 'vitest';
import { layoutTree } from '../../app/src/lib/treeLayout.ts';
import { DOMAINS } from '../../engine/tree.ts';
import { catalog } from './fixtures.ts';

describe('tree map layout', () => {
  const lay = layoutTree(catalog.skills, catalog.edges, DOMAINS);
  it('places every skill once, inside the map', () => {
    expect(lay.nodes.size).toBe(catalog.skills.length);
    for (const p of lay.nodes.values()) {
      expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(lay.size);
      expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(lay.size);
    }
  });
  it('puts harder rings further out', () => {
    const dist = (id: string) => { const p = lay.nodes.get(id)!; return Math.hypot(p.x - lay.center, p.y - lay.center); };
    for (const s of catalog.skills) {
      if (s.ring > 0) expect(dist(s.id)).toBeGreaterThan(lay.ringRadii[s.ring - 1]! + 50);
    }
  });
  it('keeps skills apart', () => {
    const ps = [...lay.nodes.values()];
    let min = Infinity;
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) min = Math.min(min, Math.hypot(ps[i]!.x - ps[j]!.x, ps[i]!.y - ps[j]!.y));
    expect(min).toBeGreaterThan(60);
  });
  it('drops empty areas (calisthenics-only hides barbell)', () => {
    const cal = layoutTree(catalog.skills.filter((s) => s.mode !== 'FW'), catalog.edges, DOMAINS);
    expect(cal.areas.length).toBeLessThanOrEqual(lay.areas.length);
  });
});
