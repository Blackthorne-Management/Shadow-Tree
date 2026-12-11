// npm run seed: docs/shadow-tree-spec.md → seed/skills.json, edges.json, standards.json
import { readFileSync, writeFileSync } from 'node:fs';
import { parseSpec } from './lib/spec.ts';
import { buildEdges, buildRankRules, buildSkills, buildStandards, type InferredFields, type RankSource } from './lib/build.ts';
import { seedSql } from './lib/seed-sql.ts';

const root = new URL('..', import.meta.url);
const spec = parseSpec(readFileSync(new URL('docs/shadow-tree-spec.md', root), 'utf8'));
const inferred = JSON.parse(readFileSync(new URL('seed/source/inferred-fields.json', root), 'utf8')) as InferredFields;

const skills = buildSkills(spec, inferred);
const edges = buildEdges(spec);
const standards = buildStandards(skills, inferred.tier2);
const rankSource = JSON.parse(readFileSync(new URL('seed/source/rank-requirements.json', root), 'utf8')) as RankSource;
const ranks = buildRankRules(spec, rankSource);

const write = (name: string, data: unknown) => writeFileSync(new URL(`seed/${name}`, root), JSON.stringify(data, null, 2) + '\n');
write('skills.json', skills);
write('edges.json', edges);
write('standards.json', standards);
write('rank_rules.json', ranks);
writeFileSync(new URL('supabase/seed/tree_seed.sql', root), seedSql(skills, edges, standards, ranks));
write('spec-meta.json', {
  mapSize: spec.mapSize,
  fwRanges: spec.fwRanges,
  goalPaths: spec.goalPaths.map(({ goal, path }) => ({ goal, path })),
  muscleCoverageIds: spec.muscleCoverageIds,
});
console.log(`Wrote ${skills.length} skills, ${edges.length} edges, ${standards.length} standard rows, ${ranks.length} ranks, and supabase/seed/tree_seed.sql.`);
