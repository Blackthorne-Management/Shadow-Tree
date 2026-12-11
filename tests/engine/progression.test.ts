import { describe, expect, it } from 'vitest';
import { presetEquipment, type Equipment } from '../../engine/plates.ts';
import {
  adjust, deload, epley1RM, holdPrescription, isDeloadWeek, loadPrescription, meetsStandard, repsPrescription, RULES,
  stalled, type LoggedSet, type Prescription, type SessionLog,
} from '../../engine/progression.ts';

const gymKg = presetEquipment('kg', 'gym');
const reps8: Prescription = { kind: 'reps', sets: 3, target: 8, low: 6 };
const hold20: Prescription = { kind: 'hold', sets: 3, target: 20, low: 16 };
const squat: Prescription = { kind: 'load', sets: 3, target: 5, low: 5, high: 8, load: 100, implement: 'barbell', body: 'lower' };
const bench: Prescription = { kind: 'load', sets: 3, target: 5, low: 5, high: 8, load: 60, implement: 'barbell', body: 'upper' };

const log = (prescribed: Prescription, sets: LoggedSet[]): SessionLog => ({ prescribed, sets });
const r = (n: number, effort: LoggedSet['effort'] = 'right'): LoggedSet => ({ reps: n, effort });
const h = (n: number, effort: LoggedSet['effort'] = 'right'): LoggedSet => ({ seconds: n, effort });
const l = (load: number, n: number, effort: LoggedSet['effort'] = 'right'): LoggedSet => ({ load, reps: n, effort });

describe('starting targets', () => {
  it('reps: about 70% of the tested max (max 10 -> 3x7)', () => {
    expect(repsPrescription(10)).toEqual({ kind: 'reps', sets: 3, target: 7, low: 5 });
  });
  it('holds: about 60% of the max hold, 30-60 s in total', () => {
    const p = holdPrescription(20);
    expect(p.target).toBe(12);
    expect(p.sets * p.target).toBeGreaterThanOrEqual(30);
    expect(p.sets * p.target).toBeLessThanOrEqual(60);
  });
  it('loads: Epley 1RM, working weight in 70-85%, rounded down to the plates', () => {
    expect(epley1RM(100, 5)).toBeCloseTo(116.67, 1);
    const p = loadPrescription({ weight: 100, reps: 5 }, [5, 8], 'barbell', gymKg, 'lower');
    const share = p.load! / epley1RM(100, 5);
    expect(share).toBeGreaterThanOrEqual(0.7);
    expect(share).toBeLessThanOrEqual(0.85);
    expect(p.load! % 1.25).toBe(0);
  });
});

describe('adjustment rules table', () => {
  it('lists the spec rows in order', () => {
    expect(RULES.map((x) => x.action)).toEqual(['retest', 'resume', 'jump', 'increase', 'decrease', 'repeat', 'repeat']);
  });

  it('top of range on all sets, Easy or Right: +1 rep', () => {
    const a = adjust({ history: [log(reps8, [r(8), r(8, 'easy'), r(8)])] });
    expect(a.action).toBe('increase');
    expect(a.next.target).toBe(9);
    expect(a.next.low).toBe(7);
  });
  it('top of range: +2 s on a hold', () => {
    const a = adjust({ history: [log(hold20, [h(20), h(21), h(20)])] });
    expect(a.action).toBe('increase');
    expect(a.next.target).toBe(22);
  });
  it('top of range: one load increment (upper body = smallest jump)', () => {
    const a = adjust({ history: [log(bench, [l(60, 5), l(60, 5), l(60, 5)])], equipment: gymKg });
    expect(a.action).toBe('increase');
    expect(a.next.load).toBe(62.5);
  });
  it('top of range: lower body jumps up to 5 kg', () => {
    const a = adjust({ history: [log(squat, [l(100, 5), l(100, 5), l(100, 6)])], equipment: gymKg });
    expect(a.next.load).toBe(105);
  });
  it('in range but Hard: repeat the same target', () => {
    const a = adjust({ history: [log(reps8, [r(8, 'hard'), r(7, 'hard'), r(7, 'hard')])] });
    expect(a.action).toBe('repeat');
    expect(a.next).toEqual(reps8);
  });
  it('top of range but Hard: repeat', () => {
    expect(adjust({ history: [log(reps8, [r(8, 'hard'), r(8, 'hard'), r(8, 'hard')])] }).action).toBe('repeat');
  });
  it('missed the bottom once: repeat', () => {
    const a = adjust({ history: [log(reps8, [r(8), r(6), r(5)])] });
    expect(a.action).toBe('repeat');
    expect(a.next).toEqual(reps8);
  });
  it('a Failed set counts as a miss', () => {
    expect(adjust({ history: [log(reps8, [r(8), r(8), r(8, 'failed')])] }).action).toBe('repeat');
  });
  it('missed twice in a row: drop one increment', () => {
    const a = adjust({ history: [log(reps8, [r(5), r(5), r(5)]), log(reps8, [r(6), r(5), r(4)])] });
    expect(a.action).toBe('decrease');
    expect(a.next.target).toBe(7);
  });
  it('missed twice on a load: one load step down', () => {
    const a = adjust({ history: [log(bench, [l(60, 3), l(60, 3), l(60, 2)]), log(bench, [l(60, 4), l(60, 3), l(60, 3)])], equipment: gymKg });
    expect(a.action).toBe('decrease');
    expect(a.next.load).toBe(57.5);
  });
  it('missed twice at the easiest setting: regress the variation', () => {
    const one: Prescription = { kind: 'reps', sets: 3, target: 1, low: 1 };
    const a = adjust({ history: [log(one, [r(0), r(0), r(0)]), log(one, [r(0), r(0), r(0)])] });
    expect(a.action).toBe('regress');
    expect(a.suggestSwap).toBe(true);
  });
  it('did clearly more: re-estimate and jump up to 2 increments', () => {
    const a = adjust({ history: [log(reps8, [r(12, 'easy'), r(11), r(10)])] });
    expect(a.action).toBe('jump');
    expect(a.next.target).toBe(10);
    const b = adjust({ history: [log(bench, [l(65, 5), l(65, 5), l(65, 5)])], equipment: gymKg });
    expect(b.action).toBe('jump');
    expect(b.next.load).toBe(65);
  });
  it('a logged set short of prescribed sets is a miss, extra sets are fine', () => {
    expect(adjust({ history: [log(reps8, [r(8), r(8)])] }).action).toBe('repeat');
    expect(adjust({ history: [log(reps8, [r(8), r(8), r(8), r(8)])] }).action).toBe('increase');
  });
  it('7+ days off: resume at 90%', () => {
    const a = adjust({ history: [log(squat, [l(100, 5), l(100, 5), l(100, 5)])], equipment: gymKg, daysOff: 8 });
    expect(a.action).toBe('resume');
    expect(a.next.load).toBe(90);
    const b = adjust({ history: [log(reps8, [r(8), r(8), r(8)])], daysOff: 10 });
    expect(b.next.target).toBe(7);
  });
  it('21+ days off: retest', () => {
    expect(adjust({ history: [log(reps8, [r(8), r(8), r(8)])], daysOff: 21 }).action).toBe('retest');
  });
  it('no progress for 3 sessions: suggest a support skill or easier variation', () => {
    const same = log(reps8, [r(7, 'hard'), r(7, 'hard'), r(6, 'hard')]);
    expect(stalled([same, same, same])).toBe(false);
    expect(stalled([same, same, same, same])).toBe(true);
    expect(adjust({ history: [same, same, same, same] }).suggestSwap).toBe(true);
    const better = log(reps8, [r(8, 'hard'), r(7, 'hard'), r(7, 'hard')]);
    expect(stalled([same, same, same, better])).toBe(false);
  });
  it('big dumbbell jumps: add reps to the top of the range first, then jump', () => {
    const db: Equipment = { units: 'kg', has: [], dumbbells: [10, 12.5, 15] };
    const curl: Prescription = { kind: 'load', sets: 3, target: 8, low: 8, high: 12, load: 10, implement: 'dumbbell', body: 'upper' };
    let p = curl;
    const seen: [number, number][] = [];
    for (let k = 0; k < 6; k++) {
      p = adjust({ history: [log(p, [l(p.load!, p.target), l(p.load!, p.target), l(p.load!, p.target)])], equipment: db }).next;
      seen.push([p.load!, p.target]);
    }
    expect(seen).toEqual([[10, 9], [10, 10], [10, 11], [10, 12], [12.5, 8], [12.5, 9]]);
  });
  it('ready to test once training numbers reach the pass standard', () => {
    const a = adjust({ history: [log(reps8, [r(8), r(8), r(8)])], passStandard: { reps: 8 } });
    expect(a.readyToTest).toBe(true);
    expect(adjust({ history: [log(reps8, [r(8), r(8), r(8)])], passStandard: { sets: 3, reps: 10 } }).readyToTest).toBe(false);
  });
});

describe('standards and deloads', () => {
  it('checks bodyweight-ratio standards against the weigh-in', () => {
    expect(meetsStandard([l(80, 1)], { reps: 1, load_bw: 1.0 }, 80)).toBe(true);
    expect(meetsStandard([l(77.5, 1)], { reps: 1, load_bw: 1.0 }, 80)).toBe(false);
    expect(meetsStandard([l(80, 1)], { reps: 1, load_bw: 1.0 })).toBe(false); // no weigh-in
    expect(meetsStandard([h(30)], { seconds: 30 })).toBe(true);
    expect(meetsStandard([r(15), r(15), r(14)], { sets: 3, reps: 15 })).toBe(false);
  });
  it('a deload halves the sets and keeps the targets', () => {
    expect(deload(reps8)).toEqual({ ...reps8, sets: 2 });
    expect(isDeloadWeek(5, 0)).toBe(true);
    expect(isDeloadWeek(4, 0)).toBe(false);
    expect(isDeloadWeek(3, 2)).toBe(true);
  });
});
