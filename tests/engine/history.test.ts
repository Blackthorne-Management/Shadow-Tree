import { describe, expect, it } from 'vitest';
import { generatePlan } from '../../engine/generator.ts';
import { benchmarkUnit, equipmentFor, generatorInput, mondayOf, progressionState, type ProfileRow, type SetRow } from '../../engine/history.ts';
import { presetEquipment } from '../../engine/plates.ts';
import { catalog } from './fixtures.ts';

const row = (session: string, date: string, skill: string, set_no: number, v: Partial<SetRow>): SetRow => ({
  session_id: session, local_date: date, skill_id: skill, set_no, reps: null, seconds: null, load_kg: null, effort: null, prescribed: null, ...v,
});
const eqKg = presetEquipment('kg', 'gym');

describe('progression state from logs', () => {
  it('adds a rep after a session at the top of the range', () => {
    const p = { kind: 'reps' as const, sets: 3, target: 8, low: 6 };
    const rows = [1, 2, 3].map((n) => row('s1', '2026-12-07', 'P4', n, { reps: 8, effort: 'right', prescribed: p }));
    const st = progressionState(rows, catalog.skills, catalog.standards, 'male', 'kg', eqKg, '2026-12-09');
    expect(st.prescriptions.P4).toMatchObject({ target: 9 });
    expect(st.readyToTest).toContain('P4'); // pass standard is 5 reps
  });

  it('converts stored kg to pounds before plate math', () => {
    const eqLb = presetEquipment('lb', 'gym');
    const p = { kind: 'load' as const, sets: 3, target: 5, low: 5, high: 8, load: 135, implement: 'barbell' as const, body: 'upper' as const };
    const rows = [1, 2, 3].map((n) => row('s1', '2026-12-07', 'X9', n, { reps: 5, load_kg: 61.235, effort: 'right', prescribed: p }));
    const st = progressionState(rows, catalog.skills, catalog.standards, 'male', 'lb', eqLb, '2026-12-09');
    expect(st.prescriptions.X9!.load).toBe(140);
  });

  it('ignores planned sets that were never logged', () => {
    const p = { kind: 'reps' as const, sets: 3, target: 8, low: 6 };
    const st = progressionState([row('s1', '2026-12-07', 'P4', 1, { prescribed: p })], catalog.skills, catalog.standards, 'male', 'kg', eqKg, '2026-12-09');
    expect(st.prescriptions.P4).toBeUndefined();
  });

  it('resumes at 90% after a week off', () => {
    const p = { kind: 'reps' as const, sets: 3, target: 10, low: 8 };
    const rows = [1, 2, 3].map((n) => row('s1', '2026-11-20', 'P4', n, { reps: 10, effort: 'right', prescribed: p }));
    const st = progressionState(rows, catalog.skills, catalog.standards, 'male', 'kg', eqKg, '2026-12-01');
    expect(st.adjustments.P4!.action).toBe('resume');
    expect(st.prescriptions.P4!.target).toBe(9);
  });
});

describe('generator input from the profile', () => {
  const profile: ProfileRow = {
    sex: 'female', track: 'momo', mode: 'calisthenics', units: 'lb', equipment: { preset: 'home' } as never,
    goal_skills: ['G8'], plan_settings: { days: [1, 3, 5], sessionMinutes: 45, startedOn: '2026-11-09' },
  };
  it('fills defaults and converts bodyweight', () => {
    const input = generatorInput({ profile, weekStart: '2026-12-07', today: '2026-12-07', bodyweightKg: 60 });
    expect(input).toMatchObject({ sex: 'female', track: 'momo', mode: 'calisthenics', days: [1, 3, 5], sessionMinutes: 45, weekNumber: 5, cardioTarget: 150 });
    expect(input.bodyweight).toBeCloseTo(132.3, 1);
    expect(input.equipment.units).toBe('lb');
    expect(equipmentFor(profile).dumbbells?.length).toBeGreaterThan(3);
    const plan = generatePlan(input, catalog, catalog.skills.map((s) => ({ skill_id: s.id, status: s.ring === 0 ? 'available' : 'locked', tier: null })));
    expect(plan.deload).toBe(true); // week 5
    expect(plan.sessions).toHaveLength(3);
  });
  it('finds Monday', () => {
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
  });
  it('benchmark units', () => {
    expect(benchmarkUnit('E8', catalog.standards)).toBe('seconds');
    expect(benchmarkUnit('E1', catalog.standards)).toBe('minutes');
    expect(benchmarkUnit('E5', catalog.standards)).toBe('reps');
    expect(benchmarkUnit('E6', catalog.standards)).toBe('done');
  });
});
