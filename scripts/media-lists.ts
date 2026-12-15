// Writes the file-name lists for demo clips (app/assets/demos) and setup photos
// (app/assets/setup). Run: npx tsx scripts/media-lists.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { LINES } from '../engine/placement.ts';

const skills = JSON.parse(readFileSync('seed/skills.json', 'utf8')) as { id: string; name: string; domain: string; domain_name: string; camera: string; pass: string }[];
const slug = (n: string) => n.toLowerCase().replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const view: Record<string, string> = { side: 'Side view', front: 'Front view', front_or_side: 'Side or front view', none: 'Any clear angle' };
const placement = new Set(LINES.flatMap((l) => l.skills));
export const clipFile = (id: string, name: string) => `${id.toLowerCase()}-${slug(name)}.mp4`;

let md = `# Exercise demo clips

Short looping clips. They show on the placement ladders, on each skill's page and in the
step-by-step workout. **★ = used in placement: make these first.**

**How to make them**
- One clip per skill, named exactly as below (lowercase, \`.mp4\`), saved in this folder.
- 2–4 seconds: one clean rep or a short steady hold (not the full pass standard), so it loops smoothly.
- Vertical (9:16), plain background, whole body in frame, from the camera angle listed.
- Keep each under about 1.5 MB (720 px is plenty). They ship inside the app.
- Check the form before saving: arms locked where the standard says locked, full range, no extra limbs.
- Engine (cardio) skills are times and distances, so they need no clip.

The app finds new clips by itself the next time you run \`npx expo start\`. Missing clips are skipped.

`;
const rows = ['file,skill_id,skill,area,placement,camera,pass_standard'];
const domains = [...new Set(skills.map((s) => s.domain))].filter((d) => d !== 'E');
let n = 0;
for (const d of domains) {
  const list = skills.filter((s) => s.domain === d);
  md += `## ${list[0]!.domain_name}\n\n| File | Skill | Camera | Pass standard (for reference) |\n| --- | --- | --- | --- |\n`;
  for (const s of list) {
    n++;
    const star = placement.has(s.id) ? '★ ' : '';
    md += `| \`${clipFile(s.id, s.name)}\` | ${star}${s.id} ${s.name} | ${view[s.camera] ?? s.camera} | ${s.pass} |\n`;
    rows.push([clipFile(s.id, s.name), s.id, `"${s.name}"`, `"${s.domain_name}"`, placement.has(s.id) ? 'yes' : 'no', view[s.camera] ?? s.camera, `"${s.pass}"`].join(','));
  }
  md += '\n';
}
md += `Total: ${n} clips, ${[...placement].filter((id) => !id.startsWith('E')).length} of them used in placement.\n`;
writeFileSync('app/assets/demos/README.md', md);
writeFileSync('app/assets/demos/clip-list.csv', rows.join('\n') + '\n');

const photos: [string, string][] = [
  ['sex-male', 'Male athlete, for "Male or female?"'],
  ['sex-female', 'Female athlete, for "Male or female?"'],
  ['track-male-tsubasa', 'Tsubasa 翼 (men): strength aesthetics, mass and V-taper'],
  ['track-male-shinobi', 'Shinobi 忍び (men): athletic calisthenics skills'],
  ['track-male-katachi', 'Katachi 形 (men): custom, priority muscles'],
  ['track-female-momo', 'Momo 桃 (women): glutes, lower body, slim waist'],
  ['track-female-shinobi', 'Shinobi 忍び (women): athletic calisthenics skills'],
  ['track-female-katachi', 'Katachi 形 (women): custom, priority muscles'],
  ['mode-hybrid', 'Hybrid: calisthenics plus barbell lifts'],
  ['mode-calisthenics', 'Calisthenics only: bodyweight and weighted calisthenics'],
  ['gear-gym', 'Gym: racks, barbells, dumbbells, machines'],
  ['gear-home', 'Home setup: bar, rings, some free weights'],
  ['gear-bodyweight', 'Bodyweight only: floor, a wall, a chair or bench'],
];
writeFileSync('app/assets/setup/README.md', `# Setup photos

Shown on the setup screens. Save each as \`.jpg\`, \`.png\` or \`.webp\` with exactly this name.
Landscape 4:3 (for example 1200×900), under about 300 KB each. Keep them in the style of
your Shadow theme art if you like: grayscale with one red accent works on every theme.

The app finds new photos by itself the next time you run \`npx expo start\`. A missing
photo shows a plain tile instead.

| File name (any of .jpg .png .webp) | Shows |
| --- | --- |
${photos.map(([f, d]) => `| \`${f}.jpg\` | ${d} |`).join('\n')}
`);
console.log(n, 'clips,', photos.length, 'photos');
