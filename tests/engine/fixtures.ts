import { readFileSync } from 'node:fs';
import type { Catalog } from '../../engine/generator.ts';
import type { RankRule } from '../../engine/rank.ts';

const load = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../../seed/${f}`, import.meta.url), 'utf8')) as T;
export const catalog: Catalog = { skills: load('skills.json'), edges: load('edges.json'), standards: load('standards.json') };
export const rankRules: RankRule[] = load('rank_rules.json');
