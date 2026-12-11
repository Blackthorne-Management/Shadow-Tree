import { describe, expect, it } from 'vitest';
import { skillProfile } from '../../engine/catalog.ts';
import { chooseSplit, generatePlan, type GeneratorInput } from '../../engine/generator.ts';
import { barbellTotals, hasGear, loadOptions, presetEquipment } from '../../engine/plates.ts';
import type { SkillState } from '../../engine/types.ts';
import { catalog } from './fixtures.ts';

/** A beginner: R0 skills claimed, the rest worked out like the database does. */
function statesFor(held: Record<string, number>): SkillState[] {
  const tiers = new Map(Object.entries(held));
  return catalog.skills.map((s) => {
    if (tiers.has(s.id)) return { skill_id: s.id, status: 'claimed', tier: tiers.get(s.id)! };
    const groups = new Map<string, boolean>();
    for (const e of catalog.edges) {
      if (e.child !== s.id || e.kind === 'support') continue;
      const k = e.or_group ?? e.parent;
      const ok = (tiers.get(e.parent) ?? 0) >= (e.kind === 'mastery' ? 3 : 1);
      groups.set(k, (groups.get(k) ?? false) || ok);
    }
    return { skill_id: s.id, status: [...groups.values()].every(Boolean) ? 'available' : 'locked', tier: null };
  });
}

const beginner = statesFor({ P1: 1, P2: 1, P3: 1, V1: 1, V2: 1, L1: 1, C1: 1, C2: 1, C3: 1, G1: 1, G2: 1, G3: 1, G17: 1, F1: 1, M1: 1, M2: 1, X1: 1, A9: 1, E1: 1 });
const intermediate = statesFor({ P4: 1, P5: 1, P8: 1, P9: 1, P16: 3, H1: 1, H2: 1, H4: 1, V4: 3, V5: 1, V6: 1, L1: 3, L2: 1, L4: 1, C5: 1, C6: 1, C7: 1, G5: 1, G7: 1, G17: 3, G18: 1, X2: 1, X3: 1, X6: 1, X9: 1, X24: 1, A3: 1, A5: 1, A7: 1, F1: 1, F17: 1, M2: 1, E2: 1 });

const base: GeneratorInput = {
  weekStart: '2026-12-14', days: [0, 2, 4], sessionMinutes: 60, sex: 'male', track: 'shinobi', mode: 'hybrid',
  equipment: presetEquipment('kg', 'gym'), bodyweight: 80, goalSkills: [],
};

describe('split by days per week', () => {
  it('uses the spec defaults', () => {
    expect(chooseSplit([0, 3]).id).toBe('full');
    expect(chooseSplit([0, 2, 4]).id).toBe('full');
    expect(chooseSplit([0, 1, 3, 4]).id).toBe('upper_lower');
    expect(chooseSplit([0, 1, 2, 3, 4]).id).toBe('ul_ppl');
    expect(chooseSplit([0, 1, 2, 3, 4, 5]).id).toBe('ppl2');
  });
  it('honours a fixed choice', () => {
    expect(chooseSplit([0, 2, 4], 'ppl').id).toBe('ppl');
  });
  it('keeps 48 hours between the same muscles: 3 days in a row moves full body to Push/Pull/Legs', () => {
    expect(chooseSplit([0, 1, 2]).id).toBe('ppl');
    expect(chooseSplit([0, 1, 2]).conflicts).toBe(0);
  });
});

describe('weekly plan', () => {
  const plan = generatePlan(base, catalog, beginner);

  it('is deterministic', () => {
    expect(generatePlan(base, catalog, beginner)).toEqual(plan);
  });

  it('has one session per training day, in session order', () => {
    expect(plan.sessions.map((s) => s.day)).toEqual([0, 2, 4]);
    const order = ['skill', 'static', 'strength', 'accessory', 'mobility', 'flex', 'cardio'];
    for (const s of plan.sessions) {
      const idx = s.items.map((i) => order.indexOf(i.slot));
      expect(idx).toEqual([...idx].sort((a, b) => a - b));
      expect(s.items.length).toBeGreaterThan(3);
    }
  });

  it('stays inside the session set budget', () => {
    for (const s of plan.sessions) {
      const sets = s.items.filter((i) => i.slot !== 'flex' && i.slot !== 'mobility').reduce((n, i) => n + i.prescription.sets, 0);
      expect(sets).toBeLessThanOrEqual(20);
    }
  });

  it('only uses skills the member holds or can train next', () => {
    const ok = new Set(beginner.filter((s) => s.status !== 'locked').map((s) => s.skill_id));
    for (const s of plan.sessions) for (const i of s.items) expect(ok.has(i.skillId)).toBe(true);
  });

  it('full body A and B differ', () => {
    const a = plan.sessions[0]!.items.map((i) => i.skillId).join();
    const b = plan.sessions[1]!.items.map((i) => i.skillId).join();
    expect(a).not.toBe(b);
  });

  it('sets a cardio target and suggests it on rest days', () => {
    expect(plan.cardio.targetMinutes).toBe(150);
    expect(plan.cardio.suggestions[0]).toMatch(/Tuesday/);
    const withSpin = generatePlan({ ...base, activities: [{ name: 'spin class', minutes: 45, intensity: 'vigorous' }] }, catalog, beginner);
    expect(withSpin.cardio.loggedMinutes).toBe(90);
    expect(withSpin.cardio.remainingMinutes).toBe(60);
  });
});

describe('modes, gear, goals and flags', () => {
  it('calisthenics-only mode never prescribes barbell (FW) lifts', () => {
    const p = generatePlan({ ...base, mode: 'calisthenics', days: [0, 1, 3, 4] }, catalog, intermediate);
    const fw = new Set(catalog.skills.filter((s) => s.mode === 'FW').map((s) => s.id));
    for (const s of p.sessions) for (const i of s.items) expect(fw.has(i.skillId)).toBe(false);
  });

  it('only prescribes skills the equipment allows, and loads it can make', () => {
    const eq = presetEquipment('kg', 'home');
    const p = generatePlan({ ...base, equipment: eq }, catalog, intermediate);
    const byId = new Map(catalog.skills.map((s) => [s.id, s]));
    for (const s of p.sessions) for (const i of s.items) {
      expect(hasGear(eq, byId.get(i.skillId)!.equipment)).toBe(true);
      if (i.prescription.load !== undefined) {
        const opts = loadOptions(i.prescription.implement!, eq);
        expect(opts).toContain(i.prescription.load);
      }
    }
  });

  it('barbell loads in a gym plan are loadable', () => {
    const eq = presetEquipment('lb', 'gym');
    const p = generatePlan({ ...base, equipment: eq, bodyweight: 180 }, catalog, intermediate);
    const totals = barbellTotals(eq);
    let n = 0;
    for (const s of p.sessions) for (const i of s.items) if (i.prescription.implement === 'barbell') { n++; expect(totals).toContain(i.prescription.load); }
    expect(n).toBeGreaterThan(0);
  });

  it('puts goal-path skills first', () => {
    const p = generatePlan({ ...base, goalSkills: ['L9'] }, catalog, intermediate);
    const all = p.sessions.flatMap((s) => s.items);
    expect(all.some((i) => i.onGoalPath)).toBe(true);
    expect(all.some((i) => i.skillId === 'L4' || i.skillId === 'L5')).toBe(true);
  });

  it('a wrist pain flag swaps out wrist-loading skills', () => {
    const p = generatePlan({ ...base, painFlags: ['wrist'] }, catalog, intermediate);
    for (const s of p.sessions) for (const i of s.items) {
      expect(skillProfile(catalog.skills.find((x) => x.id === i.skillId)!).joints).not.toContain('wrist');
    }
  });

  it('every 5th week is a deload: half the sets', () => {
    const normal = generatePlan({ ...base, weekNumber: 4 }, catalog, intermediate);
    const light = generatePlan({ ...base, weekNumber: 5 }, catalog, intermediate);
    expect(light.deload).toBe(true);
    const sets = (pl: typeof normal) => pl.sessions.flatMap((s) => s.items).reduce((n, i) => n + i.prescription.sets, 0);
    expect(sets(light)).toBeLessThan(sets(normal) * 0.7);
  });

  it('track changes the weekly volume: Momo leans on glutes and legs, Tsubasa on the upper body', () => {
    const momo = generatePlan({ ...base, sex: 'female', track: 'momo', days: [0, 1, 3, 4] }, catalog, intermediate);
    const tsu = generatePlan({ ...base, track: 'tsubasa', days: [0, 1, 3, 4] }, catalog, intermediate);
    const sum = (v: typeof momo.volume, ms: (keyof typeof v)[]) => ms.reduce((n, m) => n + v[m], 0);
    expect(momo.volume.glutes).toBeGreaterThan(tsu.volume.glutes);
    expect(sum(momo.volume, ['glutes', 'quads', 'hamstrings'])).toBeGreaterThan(sum(tsu.volume, ['glutes', 'quads', 'hamstrings']));
    expect(sum(tsu.volume, ['chest', 'side_delts', 'biceps', 'triceps'])).toBeGreaterThan(sum(momo.volume, ['chest', 'side_delts', 'biceps', 'triceps']));
  });

  it('uses the progression engine prescription when there is one', () => {
    const p = generatePlan({ ...base, prescriptions: { P4: { kind: 'reps', sets: 3, target: 12, low: 10 } } }, catalog, intermediate);
    const item = p.sessions.flatMap((s) => s.items).find((i) => i.skillId === 'P4');
    if (item) expect(item.prescription.target).toBe(12);
  });

  it('adds a micro-session for handstand goals and flexibility focus', () => {
    const p = generatePlan({ ...base, goalSkills: ['H9'], flexFocus: ['F5'] }, catalog, intermediate);
    expect(p.micro.map((i) => i.skillId)).toContain('F5');
    expect(p.micro.some((i) => i.skillId.startsWith('H'))).toBe(true);
  });
});
