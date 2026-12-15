// What the tree views need to know about the member, for each skill.
import type { Edge, Skill } from '../../../../engine/types.ts';
import type { Status } from '../../lib/treeGraph';

export interface TreeModel {
  skills: Skill[];
  edges: Edge[];
  byId: Map<string, Skill>;
  sex: 'male' | 'female';
  status: (id: string) => Status;
  tier: (id: string) => number | null;
  best: (id: string) => string | null;
  goal: (id: string) => boolean;
  /** Has the member passed or claimed anything yet? */
  newMember: boolean;
}

export const owned = (s: Status) => s === 'passed' || s === 'claimed' || s === 'dimmed';
