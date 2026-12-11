// What each skill trains, for the workout generator: session slot, muscles,
// joints (for pain flags), body half (for load jump caps) and the implement.
import type { Implement } from './plates.ts';
import type { Skill } from './types.ts';

/** Session order from the spec: warm-up, skill, straight-arm statics, strength, accessories, flexibility. */
export type Slot = 'skill' | 'static' | 'strength' | 'accessory' | 'flex' | 'mobility' | 'cardio';
export const SLOT_ORDER: Slot[] = ['skill', 'static', 'strength', 'accessory', 'mobility', 'flex', 'cardio'];

export type Muscle =
  | 'chest' | 'back' | 'shoulders' | 'side_delts' | 'rear_delts' | 'biceps' | 'triceps'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'core';
export const MUSCLES: Muscle[] = ['chest', 'back', 'shoulders', 'side_delts', 'rear_delts', 'biceps', 'triceps',
  'quads', 'hamstrings', 'glutes', 'calves', 'core'];

export type Joint = 'wrist' | 'elbow' | 'shoulder' | 'lower_back' | 'hip' | 'knee' | 'ankle';
export const JOINTS: Joint[] = ['wrist', 'elbow', 'shoulder', 'lower_back', 'hip', 'knee', 'ankle'];

export interface SkillProfile {
  slot: Slot;
  /** First is the muscle the sets count toward. Empty for flexibility, mobility and cardio. */
  muscles: Muscle[];
  joints: Joint[];
  body: 'upper' | 'lower';
  implement: Implement;
}

const ids = (s: string) => s.split(' ');
const inSet = (list: string) => new Set(ids(list));

const BALANCE = inSet('H2 H4 H5 H9 H10 H11 H12 H13 P16 P17 X20 X21');
const STATICS = inSet('P7 P11 P14 P18 P19 P20 P21 P22 L4 L5 L6 L7 L8 L9 L10 L11 L12 L13 L14 L15 L16 C15 C16');
const ACCESSORY = inSet('A1 A2 A3 A4 A5 A6 A7 A8 A9 A10 G4 G14 G26 G27 X1 X19 X22 X23 C1 C2 C3 C4 C5 C6 C7 C8 C9 C10 C11 C12 C13 C14 C17 C18');

const MUSCLE_OVERRIDES: Record<string, Muscle[]> = {
  // Push domain: chest and triceps; supports and planche work the shoulders too
  P7: ['triceps', 'chest'], P11: ['triceps', 'chest'], P8: ['triceps', 'chest'], P12: ['triceps', 'chest'],
  P5: ['triceps', 'chest'], P14: ['shoulders', 'chest'], P15: ['shoulders', 'chest'], P16: ['shoulders'],
  P17: ['shoulders'], P18: ['shoulders', 'chest'], P19: ['shoulders', 'chest'], P20: ['shoulders', 'chest'],
  P21: ['shoulders', 'chest'], P22: ['shoulders', 'chest'],
  V12: ['triceps', 'chest'], V5: ['back', 'biceps'],
  // Legs
  G4: ['calves'], G12: ['hamstrings'], G13: ['hamstrings'], G14: ['glutes', 'core'],
  G17: ['glutes'], G18: ['glutes'], G19: ['glutes'], G26: ['glutes'], G27: ['glutes', 'hamstrings'],
  G28: ['glutes'], G23: ['hamstrings', 'glutes'], G24: ['hamstrings', 'glutes'], G30: ['hamstrings', 'glutes'],
  G25: ['quads', 'glutes'], G29: ['quads', 'glutes'], G20: ['quads', 'glutes'], G21: ['quads', 'glutes'], G22: ['quads', 'glutes'],
  // Arms and shoulders
  A1: ['triceps'], A2: ['triceps'], A10: ['triceps'], A3: ['biceps'], A4: ['biceps'], A5: ['biceps'], A6: ['biceps'],
  A7: ['side_delts'], A8: ['side_delts'], A9: ['rear_delts'], A11: ['back', 'biceps'], A12: ['back', 'biceps'],
  // Compound
  X1: ['hamstrings'], X2: ['quads', 'glutes'], X3: ['quads', 'glutes'], X4: ['quads', 'glutes'], X5: ['quads', 'glutes'],
  X6: ['hamstrings', 'back', 'glutes'], X7: ['hamstrings', 'back', 'glutes'], X8: ['hamstrings', 'back', 'glutes'],
  X9: ['chest', 'triceps'], X10: ['chest', 'triceps'], X11: ['chest', 'triceps'],
  X12: ['shoulders', 'triceps'], X13: ['shoulders', 'triceps'], X14: ['shoulders', 'triceps'],
  X15: ['back', 'biceps'], X16: ['back', 'biceps'], X17: ['triceps', 'chest'], X18: ['triceps', 'chest'],
  X19: ['core'], X20: ['quads'], X21: ['quads'], X22: ['glutes', 'hamstrings'], X23: ['core', 'shoulders'],
  X24: ['glutes'], X25: ['glutes'], X26: ['glutes'], X27: ['hamstrings', 'glutes'], X28: ['hamstrings', 'glutes'],
};

const DOMAIN_MUSCLES: Partial<Record<Skill['domain'], Muscle[]>> = {
  P: ['chest', 'triceps'], H: ['shoulders', 'triceps'], V: ['back', 'biceps'], L: ['back', 'rear_delts'],
  C: ['core'], G: ['quads', 'glutes'],
};

const JOINT_SKILLS: Record<Joint, Set<string>> = {
  wrist: inSet('P1 P2 P3 P4 P5 P6 P9 P10 P13 P14 P15 P16 P17 P18 P19 P20 P21 P22 H1 H2 H3 H4 H5 H6 H7 H8 H9 H10 H11 H12 H13 C5 C6 C11 C15 C16 C17 F11 F12 M1 X9 X10 X11 X12 X13 X14'),
  elbow: inSet('V8 V9 V10 V11 A1 A2 A3 A4 A5 A6 A10 A11 A12 L4 L5 L6 L7 L8 L9 L10 L11 L12 L13 P13 P18 P19 P20 P21 P22'),
  shoulder: inSet('H3 H6 H7 H8 H10 H11 H12 H13 P8 P12 V14 V15 V17 V18 M6 M7 M9 L10 L11 L12 L13 L14 L15 L16 X12 X13 X14 X17 X18 F11 F12'),
  lower_back: inSet('X6 X7 X8 X27 X28 G23 G24 G27 G30 M11 C12 C13 C2 F12 F19 X22'),
  hip: inSet('F5 F6 F7 F8 F9 F10 F13 F16 F18 M8 M10 G14 G26'),
  knee: inSet('G1 G3 G5 G6 G7 G8 G9 G10 G11 G15 G16 G20 G21 G22 G25 G29 X2 X3 X4 X5 X20 X21 M10 F4'),
  ankle: inSet('G4 M3 X20 X21 E8 E9 E10 E13 E14 E4 E5'),
};

export function skillProfile(s: Skill): SkillProfile {
  let slot: Slot;
  if (s.domain === 'F') slot = 'flex';
  else if (s.domain === 'M') slot = 'mobility';
  else if (s.domain === 'E') slot = 'cardio';
  else if (BALANCE.has(s.id)) slot = 'skill';
  else if (STATICS.has(s.id)) slot = 'static';
  else if (ACCESSORY.has(s.id)) slot = 'accessory';
  else slot = 'strength';

  const muscles = slot === 'flex' || slot === 'mobility' || slot === 'cardio'
    ? []
    : MUSCLE_OVERRIDES[s.id] ?? DOMAIN_MUSCLES[s.domain] ?? ['core'];
  const joints = JOINTS.filter((j) => JOINT_SKILLS[j].has(s.id));
  const lower = muscles.some((m) => m === 'quads' || m === 'hamstrings' || m === 'glutes' || m === 'calves');

  let implement: Implement = 'bodyweight';
  if (s.metric === 'load') {
    const eq = s.equipment.join(',');
    if (eq.includes('barbell')) implement = 'barbell';
    else if (eq.includes('dip_belt') || eq.includes('weight_vest')) implement = 'added';
    else if (eq.startsWith('kettlebell') || eq === 'kettlebell|dumbbell') implement = 'kettlebell';
    else if (eq.includes('dumbbell') || eq.includes('kettlebell')) implement = 'dumbbell';
  }
  return { slot, muscles, joints, body: lower ? 'lower' : 'upper', implement };
}
