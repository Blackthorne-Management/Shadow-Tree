// npm run seed: docs/shadow-tree-spec.md → seed/skills.json, edges.json, standards.json
import { readFileSync, writeFileSync } from 'node:fs';
import { parseSpec } from './lib/spec.ts';
import { buildEdges, buildSkills, buildStandards, type InferredFields } from './lib/build.ts';

const root = new URL('..', import.meta.url);
const spec = parseSpec(readFileSync(new URL('docs/shadow-tree-spec.md', root), 'utf8'));
const inferred = JSON.parse(readFileSync(new URL('seed/source/inferred-fields.json', root), 'utf8')) as InferredFields;

const skills = buildSkills(spec, inferred);
const edges = buildEdges(spec);
const standards = buildStandards(skills, inferred.tier2);

const write = (name: string, data: unknown) => writeFileSync(new URL(`seed/${name}`, root), JSON.stringify(data, null, 2) + '\n');
write('skills.json', skills);
write('edges.json', edges);
write('standards.json', standards);
write('spec-meta.json', {
  mapSize: spec.mapSize,
  fwRanges: spec.fwRanges,
  goalPaths: spec.goalPaths.map(({ goal, path }) => ({ goal, path })),
  muscleCoverageIds: spec.muscleCoverageIds,
});
console.log(`Wrote ${skills.length} skills, ${edges.length} edges, ${standards.length} standard rows.`);
