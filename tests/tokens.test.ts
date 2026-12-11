import { describe, expect, it } from 'vitest';
import { parseStandard, scaleLoads, tierTwo } from '../scripts/lib/tokens.ts';

describe('parseStandard', () => {
  it('reads sets, reps, side and load', () => {
    expect(parseStandard('3x12 per side at 25% BW')).toMatchObject({ sets: 3, reps: 12, per_side: true, load_bw: 0.25 });
  });
  it('reads added load, multiples and clock times', () => {
    expect(parseStandard('5 reps at +25% BW')).toMatchObject({ reps: 5, load_bw: 0.25, load_added: true });
    expect(parseStandard('1 rep at 1.5x BW')).toMatchObject({ reps: 1, load_bw: 1.5 });
    expect(parseStandard('8:00')).toMatchObject({ time_s: 480 });
  });
  it('reads holds, distances and ranges', () => {
    expect(parseStandard('3x30s')).toMatchObject({ sets: 3, seconds: 30 });
    expect(parseStandard('5 m')).toMatchObject({ meters: 5 });
    expect(parseStandard('Leg to 90°, no hands, 5s per side')).toMatchObject({ deg: 90, seconds: 5 });
  });
});

describe('tierTwo midpoint', () => {
  it('keeps Mastered sets and takes the middle of the numbers', () => {
    expect(tierTwo('5 reps, chest to fist height', '3x15').text).toBe('3x10');
    expect(tierTwo('10s', '3x20s').text).toBe('3x15s');
    expect(tierTwo('15s, shoulders 10 cm past hands', '3x30s, shoulders 20 cm past hands').text).toBe('3x20s, shoulders 15 cm past hands');
  });
  it('handles clock times, loads and units', () => {
    expect(tierTwo('10:00', '9:00').text).toBe('9:30');
    expect(tierTwo('1 rep at 1.5x BW', '3 reps at 1.5x BW').text).toBe('2 reps at 1.5x BW');
    expect(tierTwo('30s', '2 min').text).toBe('75s');
    expect(tierTwo('60 cm box', '90 cm box').text).toBe('75 cm box');
  });
  it('steps sets when only the set count differs', () => {
    expect(tierTwo('8 reps at 1.25x BW', '3x8 at 1.25x BW').text).toBe('2x8 at 1.25x BW');
  });
  it('flags standards with no clean midpoint', () => {
    expect(tierTwo('Fingertips to floor, legs straight, 5s', 'Knuckles flat, 30s').text).toBeNull();
    expect(tierTwo('30 min continuous', '30 min, 3 times in one week').text).toBeNull();
  });
});

describe('scaleLoads', () => {
  it('scales bodyweight loads and rounds to 2.5% BW', () => {
    expect(scaleLoads('1 rep at 1.0x BW', 0.8)).toBe('1 rep at 0.8x BW');
    expect(scaleLoads('5 reps at +25% BW', 0.625)).toBe('5 reps at +15% BW');
    expect(scaleLoads('0.75x BW total, 30 m', 0.8)).toBe('0.6x BW total, 30 m');
    expect(scaleLoads('8 per side at bodyweight', 0.8)).toBe('8 per side at bodyweight');
  });
});
