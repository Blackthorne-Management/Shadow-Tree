// Placement: a few yes/no questions per line, starting mid-line and moving up
// or down (a binary search). A "yes" claims that skill at Tier I; the database
// claims its easier ancestors on the same line. Decision D10.
import type { Domain, Skill } from './types.ts';

export interface Line {
  id: string;
  domain: Domain;
  title: string;
  /** Easiest first. */
  skills: string[];
}

export const LINES: Line[] = [
  { id: 'push', domain: 'P', title: 'Push-ups and dips', skills: ['P1', 'P3', 'P4', 'P8', 'P9', 'P12', 'P13'] },
  { id: 'planche', domain: 'P', title: 'Planche', skills: ['P16', 'P17', 'P18', 'P19', 'P21', 'P22'] },
  { id: 'handstand', domain: 'H', title: 'Handstand', skills: ['H1', 'H2', 'H4', 'H5', 'H9', 'H11', 'H13'] },
  { id: 'hspu', domain: 'H', title: 'Handstand push-up', skills: ['H3', 'H6', 'H7', 'H8', 'H12'] },
  { id: 'pullup', domain: 'V', title: 'Pull-ups', skills: ['V1', 'V3', 'V4', 'V6', 'V8', 'V10', 'V11'] },
  { id: 'muscleup', domain: 'V', title: 'Muscle-up', skills: ['V13', 'V14', 'V15', 'V17', 'V18'] },
  { id: 'row', domain: 'L', title: 'Rows', skills: ['L1', 'L2', 'L3'] },
  { id: 'front_lever', domain: 'L', title: 'Front lever', skills: ['L4', 'L5', 'L7', 'L8', 'L9'] },
  { id: 'back_lever', domain: 'L', title: 'Back lever', skills: ['L10', 'L11', 'L12', 'L13'] },
  { id: 'core', domain: 'C', title: 'Core', skills: ['C1', 'C4', 'C5', 'C6', 'C8', 'C13', 'C15', 'C16'] },
  { id: 'squat', domain: 'G', title: 'Single-leg squat', skills: ['G1', 'G3', 'G5', 'G7', 'G8', 'G10', 'G16'] },
  { id: 'glutes', domain: 'G', title: 'Glutes', skills: ['G17', 'G18', 'G19', 'G28'] },
  { id: 'arms', domain: 'A', title: 'Arms', skills: ['A9', 'A3', 'A5', 'A6', 'A11', 'A12'] },
  { id: 'pike', domain: 'F', title: 'Forward fold', skills: ['F1', 'F2', 'F3'] },
  { id: 'front_split', domain: 'F', title: 'Front split', skills: ['F4', 'F5', 'F9', 'F13'] },
  { id: 'middle_split', domain: 'F', title: 'Middle split', skills: ['F17', 'F6', 'F8', 'F10'] },
  { id: 'mobility', domain: 'M', title: 'Mobility', skills: ['M1', 'M2', 'M3', 'M6', 'M7'] },
  { id: 'squat_bb', domain: 'X', title: 'Back squat', skills: ['X1', 'X2', 'X3', 'X4', 'X5'] },
  { id: 'deadlift', domain: 'X', title: 'Deadlift', skills: ['X6', 'X7', 'X8'] },
  { id: 'bench', domain: 'X', title: 'Bench press', skills: ['X9', 'X10', 'X11'] },
  { id: 'zone2', domain: 'E', title: 'Zone 2 cardio', skills: ['E1', 'E2', 'E3'] },
  { id: 'mile', domain: 'E', title: 'Mile run', skills: ['E8', 'E9', 'E10'] },
];

export interface LineState {
  line: string;
  lo: number;
  hi: number;
  /** Index of the hardest "yes" so far, or -1. */
  best: number;
  asked: { skill: string; yes: boolean }[];
}

export interface Question {
  line: string;
  skill: string;
  text: string;
}

export const startLine = (line: Line): LineState => ({ line: line.id, lo: 0, hi: line.skills.length - 1, best: -1, asked: [] });

/** The next question on a line, or null when the line is placed. */
export function nextQuestion(state: LineState, skills: Skill[]): Question | null {
  if (state.lo > state.hi) return null;
  const line = LINES.find((l) => l.id === state.line)!;
  const mid = Math.floor((state.lo + state.hi) / 2);
  const id = line.skills[mid]!;
  const s = skills.find((x) => x.id === id);
  return { line: line.id, skill: id, text: s ? `Can you do this today: ${s.name}, ${s.pass}?` : id };
}

export function answer(state: LineState, yes: boolean): LineState {
  const line = LINES.find((l) => l.id === state.line)!;
  const mid = Math.floor((state.lo + state.hi) / 2);
  const asked = [...state.asked, { skill: line.skills[mid]!, yes }];
  return yes
    ? { ...state, lo: mid + 1, best: mid, asked }
    : { ...state, hi: mid - 1, asked };
}

/** The claim a finished line produces, or null if the member said no to everything. */
export function claimFor(state: LineState): { skill: string; tier: 1 } | null {
  const line = LINES.find((l) => l.id === state.line)!;
  return state.best >= 0 ? { skill: line.skills[state.best]!, tier: 1 } : null;
}

/** Lines to ask, given the training mode and sex-independent tracks. */
export function linesFor(mode: 'hybrid' | 'calisthenics', skills: Skill[]): Line[] {
  const fw = new Set(skills.filter((s) => s.mode === 'FW').map((s) => s.id));
  return LINES.filter((l) => !(mode === 'calisthenics' && l.skills.some((id) => fw.has(id))));
}
