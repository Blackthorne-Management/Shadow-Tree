// Shared shapes for the Shadow Tree engine. Plain data, no dependencies, so the
// app, the Edge Function and the tests all use the same code.

export type Domain = 'P' | 'H' | 'V' | 'L' | 'C' | 'G' | 'A' | 'F' | 'M' | 'X' | 'E';
export type Mode = 'BW' | 'WC' | 'FW';
export type Metric = 'reps' | 'hold' | 'load' | 'time' | 'distance' | 'range';
export type Sex = 'male' | 'female';
export type Track = 'tsubasa' | 'momo' | 'shinobi' | 'katachi';
export type Units = 'kg' | 'lb';

export interface Skill {
  id: string;
  name: string;
  domain: Domain;
  domain_name?: string;
  ring: number;
  mode: Mode;
  metric: Metric;
  direction?: 'higher' | 'lower';
  pass: string;
  mastered: string;
  camera?: string;
  equipment: string[];
}

export interface Edge {
  parent: string;
  child: string;
  kind: 'hard' | 'mastery' | 'support';
  or_group: string | null;
  cross_domain?: boolean;
  why?: string | null;
}

/** A parsed standard, e.g. "3x8 per side at 20% BW" -> {sets:3, reps:8, per_side:true, load_bw:0.2} */
export interface Parsed {
  sets?: number;
  reps?: number;
  seconds?: number;
  minutes?: number;
  time_s?: number;
  meters?: number;
  cm?: number;
  deg?: number;
  per_side?: boolean;
  load_bw?: number;
  load_added?: boolean;
  load_total?: boolean;
  load_per_hand?: boolean;
  grip_ratio?: number;
  height_ratio?: number;
}

export interface Standard {
  skill_id: string;
  sex: Sex;
  tier: 1 | 2 | 3;
  text: string | null;
  parsed: Parsed | null;
}

export type SkillStatus = 'locked' | 'available' | 'claimed' | 'passed' | 'dimmed';

export interface SkillState {
  skill_id: string;
  status: SkillStatus;
  tier: number | null;
}

export type Effort = 'easy' | 'right' | 'hard' | 'failed';
