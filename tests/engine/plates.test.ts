import { describe, expect, it } from 'vitest';
import {
  barbellTotals, describeLoad, formatPlates, hasGear, loadBarbell, loadOptions, nextLoad, presetEquipment, prevLoad,
  roundDown, smallestBarbellJump, type Equipment,
} from '../../engine/plates.ts';

const gymLb = presetEquipment('lb', 'gym');
const gymKg = presetEquipment('kg', 'gym');

describe('barbell plate math', () => {
  it('loads an exact weight with the fewest plates, heaviest first', () => {
    const r = loadBarbell(170, gymLb)!;
    expect(r.total).toBe(170);
    expect(r.exact).toBe(true);
    expect(r.perSide).toEqual([35, 25, 2.5]); // fewest plates
    expect(formatPlates(r.perSide)).toBe('35 + 25 + 2.5 each side');
  });

  it('rounds down to the nearest loadable weight, never up', () => {
    const r = loadBarbell(172, gymLb)!;
    expect(r.total).toBe(170);
    expect(r.exact).toBe(false);
    const k = loadBarbell(63.3, gymKg)!;
    expect(k.total).toBe(62.5);
    expect(k.perSide).toEqual([20, 1.25]);
  });

  it('never prescribes a weight the plates cannot make', () => {
    for (const eq of [gymLb, gymKg]) {
      const totals = new Set(barbellTotals(eq));
      for (let t = 0; t <= 400; t += 0.7) {
        const r = loadBarbell(t, eq)!;
        expect(totals.has(r.total)).toBe(true);
        if (!r.aboveTarget) expect(r.total).toBeLessThanOrEqual(t + 1e-9);
      }
    }
  });

  it('respects a limited plate inventory', () => {
    const home: Equipment = { units: 'kg', has: [], barbell: { bar: 20, plates: [{ size: 10, pairs: 1 }, { size: 5, pairs: 1 }] } };
    expect(barbellTotals(home)).toEqual([20, 30, 40, 50]);
    expect(loadBarbell(100, home)!.total).toBe(50);
  });

  it('uses the bar alone when the target is under it, and says so', () => {
    const r = loadBarbell(15, gymKg)!;
    expect(r.total).toBe(20);
    expect(r.aboveTarget).toBe(true);
    expect(formatPlates(r.perSide)).toBe('empty bar');
  });

  it('works out the smallest jump as two of the smallest plates', () => {
    expect(smallestBarbellJump(gymLb)).toBe(5);
    expect(smallestBarbellJump(gymKg)).toBe(2.5);
    const micro: Equipment = { ...gymKg, barbell: { bar: 20, plates: [...gymKg.barbell!.plates, { size: 0.5, pairs: 1 }] } };
    expect(smallestBarbellJump(micro)).toBe(1);
  });
});

describe('jumps per session', () => {
  it('upper body goes up by the smallest jump', () => {
    expect(nextLoad(60, 'barbell', gymKg, 'upper')!.total).toBe(62.5);
    expect(nextLoad(135, 'barbell', gymLb, 'upper')!.total).toBe(140);
  });
  it('lower body goes up to 5 kg / 10 lb', () => {
    expect(nextLoad(100, 'barbell', gymKg, 'lower')!.total).toBe(105);
    expect(nextLoad(225, 'barbell', gymLb, 'lower')!.total).toBe(235);
  });
  it('a two-step jump moves two increments', () => {
    expect(nextLoad(60, 'barbell', gymKg, 'upper', 2)!.total).toBe(65);
  });
  it('flags dumbbell jumps over 10% so reps go up first', () => {
    const db: Equipment = { units: 'kg', has: [], dumbbells: [10, 12.5, 15] };
    expect(nextLoad(10, 'dumbbell', db, 'upper')).toEqual({ total: 12.5, bigJump: true });
    const fine: Equipment = { units: 'kg', has: [], dumbbells: [30, 32] };
    expect(nextLoad(30, 'dumbbell', fine, 'upper')).toEqual({ total: 32, bigJump: false });
  });
  it('returns null at the heaviest weight owned and steps down for a drop', () => {
    const db: Equipment = { units: 'lb', has: [], dumbbells: [20, 25, 30] };
    expect(nextLoad(30, 'dumbbell', db, 'upper')).toBeNull();
    expect(prevLoad(25, 'dumbbell', db)).toBe(20);
    expect(prevLoad(20, 'dumbbell', db)).toBeNull();
  });
});

describe('dumbbells, kettlebells and belts', () => {
  it('rounds down to a size you own', () => {
    expect(roundDown(13, 'kettlebell', gymKg)!.total).toBe(12);
    expect(roundDown(23, 'dumbbell', gymLb)!.total).toBe(20);
  });
  it('a dip belt adds single plates or a dumbbell; a vest its settings', () => {
    const belt: Equipment = { units: 'kg', has: [], dipBelt: true, barbell: { bar: 20, plates: [{ size: 10, pairs: 1 }, { size: 5, pairs: 1 }] } };
    expect(loadOptions('added', belt)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    const vest: Equipment = { units: 'lb', has: [], vest: [10, 20] };
    expect(loadOptions('added', vest)).toEqual([0, 10, 20]);
    expect(describeLoad(20, 'added', vest)).toBe('+20 lb');
  });
  it('checks gear, including either/or items', () => {
    expect(hasGear(presetEquipment('kg', 'bodyweight'), ['bar|rings'])).toBe(false);
    expect(hasGear(presetEquipment('kg', 'home'), ['bar|rings', 'dumbbell|kettlebell'])).toBe(true);
    expect(hasGear(presetEquipment('kg', 'home'), ['barbell'])).toBe(false);
  });
  it('describes a barbell load with its plates', () => {
    expect(describeLoad(60, 'barbell', gymKg)).toBe('60 kg (20 each side)');
  });
});
