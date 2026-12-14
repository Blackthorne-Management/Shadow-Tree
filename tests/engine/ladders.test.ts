import { describe, expect, it } from 'vitest';
import { AREAS, areasFor, blockedBy, claimsFromPicks, effectivePicks } from '../../engine/ladders.ts';
import { LINES } from '../../engine/placement.ts';
import { catalog } from './fixtures.ts';

const { skills, edges } = catalog;
const idx = (line: string, id: string) => LINES.find((l) => l.id === line)!.skills.indexOf(id);

describe('placement ladders', () => {
  it('put every placement line in exactly one area', () => {
    const all = AREAS.flatMap((a) => a.lines).sort();
    expect(all).toEqual(LINES.map((l) => l.id).sort());
  });
  it('drop the barbell area in calisthenics-only mode', () => {
    expect(areasFor('hybrid', skills).map((a) => a.id)).toContain('barbell');
    expect(areasFor('calisthenics', skills).map((a) => a.id)).not.toContain('barbell');
  });
  it('rule out levers and muscle-ups when there is no pull-up yet', () => {
    const b = blockedBy({ pullup: idx('pullup', 'V3') }, edges); // negatives only
    expect(b.get('L4')).toBe('V4'); // tuck front lever needs a pull-up
    expect(b.has('L10')).toBe(true); // tuck back lever too
    expect(b.has('V13')).toBe(true); // explosive pull-up needs chest-to-bar
    expect(b.has('V4')).toBe(false); // the pull-up line itself stays open
  });
  it('rule out the tuck planche when dips are not there yet', () => {
    expect(blockedBy({ push: idx('push', 'P4') }, edges).has('P18')).toBe(true);
    expect(blockedBy({ push: idx('push', 'P8') }, edges).has('P18')).toBe(false);
  });
  it('leave skills open while their prerequisites are unanswered', () => {
    expect(blockedBy({}, edges).size).toBe(0);
  });
  it('raise other lines to match a harder pick', () => {
    const eff = effectivePicks({ muscleup: idx('muscleup', 'V15'), pullup: idx('pullup', 'V4') }, edges);
    expect(eff.pullup).toBe(idx('pullup', 'V6')); // a muscle-up implies chest-to-bar
    expect(eff.push).toBe(idx('push', 'P8')); // and dips
  });
  it('never lower a pick', () => {
    const eff = effectivePicks({ muscleup: idx('muscleup', 'V15'), pullup: idx('pullup', 'V11') }, edges);
    expect(eff.pullup).toBe(idx('pullup', 'V11'));
  });
  it('claim the picks and the raised lines', () => {
    const claims = claimsFromPicks({ muscleup: idx('muscleup', 'V15'), core: -1 }, edges).map((c) => c.skill).sort();
    expect(claims).toEqual(['P8', 'V15', 'V6'].sort());
  });
});
