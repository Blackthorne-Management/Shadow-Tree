import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, type Db } from './db.ts';

let t: Db;
beforeAll(async () => {
  t = await bootDb();
}, 60_000);

describe('seed loader', () => {
  it('loads the whole map', async () => {
    const [c] = await t.sql<{ s: number; e: number; st: number; r: number }>(`select
      (select count(*)::int from tree.skills) s, (select count(*)::int from tree.skill_edges) e,
      (select count(*)::int from tree.skill_standards) st, (select count(*)::int from tree.rank_rules) r`);
    expect(c).toEqual({ s: 207, e: 280, st: 1242, r: 10 });
  });
  it('can run again without duplicating anything', async () => {
    const { readFileSync } = await import('node:fs');
    await t.db.exec(readFileSync(new URL('../../supabase/seed/tree_seed.sql', import.meta.url), 'utf8'));
    const [c] = await t.sql<{ s: number; e: number }>(`select (select count(*)::int from tree.skills) s, (select count(*)::int from tree.skill_edges) e`);
    expect(c).toEqual({ s: 207, e: 280 });
  });
});

describe('unlocking', () => {
  it('opens a skill when its prerequisites pass', async () => {
    const u = await t.user();
    expect(await t.status(u, 'P1')).toBe('available'); // no prerequisites
    expect(await t.status(u, 'P2')).toBe('locked');
    await t.pass(u, 'P1');
    expect(await t.status(u, 'P1')).toBe('passed');
    expect(await t.status(u, 'P2')).toBe('available');
    expect(await t.status(u, 'P3')).toBe('available');
  });

  it('opens an either/or skill when any one option passes', async () => {
    const u = await t.user();
    await t.pass(u, 'P1');
    expect(await t.status(u, 'P4')).toBe('locked');
    await t.pass(u, 'P3'); // knee push-up; P2 not needed
    expect(await t.status(u, 'P4')).toBe('available');
  });

  it('needs every prerequisite, including cross-links', async () => {
    const u = await t.user();
    await t.give(u, ['P1', 'P2', 'P4']);
    expect(await t.status(u, 'P14')).toBe('locked'); // also needs M1 wrist prep
    await t.pass(u, 'M1');
    expect(await t.status(u, 'P14')).toBe('available');
  });

  it('a mastery gate needs the parent at Tier III', async () => {
    const u = await t.user();
    await t.give(u, ['G1', 'G3']);
    expect(await t.status(u, 'G5')).toBe('locked'); // needs G3(III)
    await t.give(u, ['G3'], 3);
    expect(await t.status(u, 'G5')).toBe('available');
  });

  it('refuses a video for a locked skill', async () => {
    const u = await t.user();
    await expect(t.pass(u, 'P22')).rejects.toThrow(/SKILL_LOCKED/);
  });

  it('placement claims open the next skills, but earn nothing and never count for rank', async () => {
    const u = await t.user();
    await t.as(u, `select tree.complete_placement('[{"skill":"V4"}]'::jsonb)`);
    expect(await t.status(u, 'V4')).toBe('claimed');
    expect(await t.status(u, 'V1')).toBe('claimed'); // same line, claimed too
    expect(await t.status(u, 'V16')).toBe('available'); // needs V4
    expect(await t.status(u, 'V6')).toBe('locked'); // needs V4(III)
    const [b] = await t.sql<{ n: number }>(`select count(*)::int n from tree.bonus_points where user_id = $1`, [u]);
    expect(b!.n).toBe(0);
    const [c] = await t.sql<{ n: number }>(`select count(*)::int n from tree.counted_skills($1)`, [u]);
    expect(c!.n).toBe(0);
  });

  it('awards the unlock bonus by ring, once per skill', async () => {
    const u = await t.user();
    const a = await t.pass(u, 'P1');
    await t.pass(u, 'P1', 3); // re-test at Tier III: no second unlock bonus
    const rows = await t.sql<{ source_type: string; points: number; source_id: string }>(
      `select source_type, points, source_id from tree.bonus_points where user_id = $1 and source_type = 'skill_unlock'`, [u]);
    expect(rows).toEqual([{ source_type: 'skill_unlock', points: 5, source_id: a }]);
    expect((await t.state(u, 'P1'))!.tier).toBe(3);
  });

  it('calisthenics-only mode hides barbell (FW) skills', async () => {
    const u = await t.user('male', 'calisthenics');
    const rows = await t.sql<{ skill_id: string }>(`select skill_id from tree.skill_tree_for($1)`, [u]);
    expect(rows).toHaveLength(207 - 17);
    expect(rows.map((r) => r.skill_id)).not.toContain('X3');
    expect(rows.map((r) => r.skill_id)).toContain('X15'); // weighted pull-up stays (WC)
  });
});

describe('implied passes', () => {
  it('passing a skill passes its same-line ancestors', async () => {
    const u = await t.user();
    await t.as(u, `select tree.complete_placement('[{"skill":"P4"}]'::jsonb)`);
    await t.pass(u, 'P5'); // diamond push-up
    for (const s of ['P4', 'P2', 'P3', 'P1']) expect(await t.state(u, s)).toMatchObject({ status: 'passed', tier: 1, via: 'implied' });
    expect(await t.state(u, 'P5')).toMatchObject({ status: 'passed', via: 'video' });
  });

  it('a mastery edge implies Tier III; cross-domain prerequisites are not implied', async () => {
    const u = await t.user();
    await t.as(u, `select tree.complete_placement('[{"skill":"L4","tier":3}]'::jsonb)`);
    expect(await t.status(u, 'L5')).toBe('available');
    await t.pass(u, 'L5');
    expect(await t.state(u, 'L4')).toMatchObject({ status: 'passed', tier: 3, via: 'implied' });
    expect(await t.state(u, 'V4')).toBeUndefined(); // cross-link (pull-up): not implied
    expect(await t.state(u, 'C1')).toBeUndefined();
  });

  it('never lowers a tier already earned', async () => {
    const u = await t.user();
    await t.give(u, ['P1'], 3);
    await t.pass(u, 'P2');
    expect((await t.state(u, 'P1'))!.tier).toBe(3);
  });
});

describe('rust', () => {
  it('dims a Mastered skill after 90 days without training or re-verifying', async () => {
    const u = await t.user();
    await t.give(u, ['C1'], 3, 91);
    expect(await t.status(u, 'C1')).toBe('dimmed');
    expect((await t.state(u, 'C1'))!.tier).toBe(3); // never drops a tier
    expect(await t.status(u, 'C9')).toBe('available'); // children stay open (needs C1(III))
    const [c] = await t.sql<{ n: number }>(`select count(*)::int n from tree.counted_skills($1)`, [u]);
    expect(c!.n).toBe(0); // but it doesn't count toward rank
  });

  it('does not dim at 89 days, or below Tier III', async () => {
    const u = await t.user();
    await t.give(u, ['C1'], 3, 89);
    await t.give(u, ['C2'], 1, 400);
    expect(await t.status(u, 'C1')).toBe('passed');
    expect(await t.status(u, 'C2')).toBe('passed');
  });

  it('training the skill (logging a set) clears the rust', async () => {
    const u = await t.user();
    await t.give(u, ['C1'], 3, 120);
    await t.as(u, `insert into tree.workout_sessions (id, user_id, local_date) values ('11111111-1111-1111-1111-111111111111', $1, current_date)`, [u]);
    await t.as(u, `insert into tree.workout_sets (session_id, user_id, skill_id, set_no, seconds) values ('11111111-1111-1111-1111-111111111111', $1, 'C1', 1, 40)`, [u]);
    expect(await t.status(u, 'C1')).toBe('passed');
  });

  it('a new approved video re-verifies it', async () => {
    const u = await t.user();
    await t.give(u, ['C1'], 3, 120);
    await t.pass(u, 'C1', 3);
    expect(await t.status(u, 'C1')).toBe('passed');
  });
});

async function placedWithWorkout(sex: 'male' | 'female', mode: 'hybrid' | 'calisthenics' = 'hybrid') {
  const u = await t.user(sex, mode);
  await t.as(u, `select tree.complete_placement('[]'::jsonb)`);
  const [s] = await t.as<{ id: string }>(u, `insert into tree.workout_sessions (user_id, local_date) values ($1, current_date) returning id`, [u]);
  await t.as(u, `insert into tree.workout_photos (session_id, user_id, storage_path) values ($1, $2, 'p.jpg')`, [s!.id, u]);
  return u;
}
const myRank = async (u: string) => (await t.as<{ rank: number; name: string; kanji: string }>(u, `select * from tree.my_rank()`))[0];

describe('rank engine', () => {
  it('rank 1 needs placement and a first workout with its photo', async () => {
    const u = await t.user();
    expect(await t.rank(u)).toBe(0);
    await t.as(u, `select tree.complete_placement('[]'::jsonb)`);
    expect(await t.rank(u)).toBe(0);
    const [s] = await t.as<{ id: string }>(u, `insert into tree.workout_sessions (user_id, local_date) values ($1, current_date) returning id`, [u]);
    expect(await t.rank(u)).toBe(0); // a draft without its photo doesn't count
    await t.as(u, `insert into tree.workout_photos (session_id, user_id, storage_path) values ($1, $2, 'p.jpg')`, [s!.id, u]);
    expect(await t.rank(u)).toBe(1);
  });

  it("men's ladder: Tane → Me → Naegi, with the balance rule", async () => {
    const u = await placedWithWorkout('male');
    expect(await myRank(u)).toMatchObject({ rank: 1, name: 'Tane', kanji: '種' });
    // 6 R0 across 4 domains, but 3 are Push: one domain may supply only 40% of 6 (2),
    // so 2 + V1 + C1 + G1 = 5 count, short of 6
    await t.give(u, ['P1', 'P2', 'P3', 'V1', 'C1', 'G1']);
    expect(await t.rank(u)).toBe(1);
    await t.give(u, ['G2']);
    expect(await t.rank(u)).toBe(2);
    expect(await myRank(u)).toMatchObject({ rank: 2, name: 'Me' });
    // Rank 3: 12 R0 + 4 R1 across 4+ domains
    await t.give(u, ['V2', 'C2', 'C3', 'G3', 'G4', 'L1', 'A9', 'F1', 'M2']);
    await t.give(u, ['P4', 'V4', 'C4', 'G5']);
    expect(await t.rank(u)).toBe(3);
    expect(await myRank(u)).toMatchObject({ rank: 3, name: 'Naegi', kanji: '苗木' });
  });

  it("women's ladder: same requirements, its own names", async () => {
    const u = await placedWithWorkout('female');
    await t.give(u, ['P1', 'P2', 'V1', 'C1', 'G1', 'G2']);
    expect(await t.rank(u)).toBe(2);
    expect(await myRank(u)).toMatchObject({ rank: 2, name: 'Me' });
    await t.give(u, ['V2', 'C2', 'C3', 'G3', 'G4', 'L1', 'A9', 'F1', 'M2', 'P3']);
    await t.give(u, ['P4', 'V4', 'C4', 'G5']);
    expect(await t.rank(u)).toBe(3);
    expect(await myRank(u)).toMatchObject({ rank: 3, name: 'Wakaba', kanji: '若葉' });
  });

  it('needs enough domains', async () => {
    const u = await placedWithWorkout('male');
    await t.give(u, ['P1', 'P2', 'P3', 'G1', 'G2', 'G3']); // 6 R0, only 2 domains
    expect(await t.rank(u)).toBe(1);
  });

  it('counts self-reported Engine skills for at most 2', async () => {
    const u = await placedWithWorkout('male');
    await t.give(u, ['E1', 'E4', 'E8', 'E2', 'P1', 'G1']); // 4 Engine + 2 others = 4 count
    expect(await t.rank(u)).toBe(1);
    await t.give(u, ['C1', 'V1']);
    expect(await t.rank(u)).toBe(2);
  });

  it('dimmed skills stop counting, but a rank already earned stays', async () => {
    const u = await placedWithWorkout('male');
    await t.give(u, ['P1', 'P2', 'V1', 'C1', 'G1'], 1);
    await t.give(u, ['G2'], 3, 100); // Mastered but rusty
    expect(await t.rank(u)).toBe(1);
    await t.give(u, ['G2'], 3, 0); // re-verified
    expect(await t.rank(u)).toBe(2);
    await t.give(u, ['G2'], 3, 100); // rusts again
    expect(await t.rank(u)).toBe(2); // never taken away
  });

  it('calisthenics-only mode: barbell skills do not count', async () => {
    const u = await placedWithWorkout('male', 'calisthenics');
    await t.give(u, ['P1', 'V1', 'C1', 'G1', 'X1']);
    await t.give(u, ['X3']); // barbell, hidden in this mode
    expect(await t.rank(u)).toBe(1);
  });

  it('checks Mastered counts, Flexibility/Mobility and a required skill', async () => {
    const u = await t.user();
    const met = async (req: object) =>
      (await t.sql<{ ok: boolean }>(`select tree.rank_requirement_met($1, $2::jsonb) ok`, [u, JSON.stringify(req)]))[0]!.ok;
    await t.give(u, ['P1', 'V1'], 3);
    await t.give(u, ['E1', 'E4', 'E8'], 3);
    expect(await met({ mastered: 4 })).toBe(true); // 2 + Engine capped at 2
    expect(await met({ mastered: 5 })).toBe(false);
    expect(await met({ flex_mob: 1 })).toBe(false);
    await t.give(u, ['F1']);
    expect(await met({ flex_mob: 1 })).toBe(true);
    expect(await met({ any_of: ['F9', 'F10'] })).toBe(false);
    await t.give(u, ['F9']);
    expect(await met({ any_of: ['F9', 'F10'] })).toBe(true);
  });

  it('a rank-up earns its bonus once', async () => {
    const u = await placedWithWorkout('male');
    await t.rank(u);
    const rows = await t.sql<{ points: number }>(`select points from tree.bonus_points where user_id = $1 and source_type = 'rank_up'`, [u]);
    expect(rows).toEqual([{ points: 50 }]);
  });
});

describe('row-level security', () => {
  it('members see only their own skills, ranks and bonuses', async () => {
    const a = await placedWithWorkout('male');
    const b = await placedWithWorkout('female');
    await t.give(a, ['P1']);
    expect(await t.as(b, `select * from tree.user_skill_state where user_id = $1`, [a])).toEqual([]);
    expect(await t.as(b, `select * from tree.user_ranks where user_id = $1`, [a])).toEqual([]);
    expect(await t.as(b, `select * from tree.bonus_points where user_id = $1`, [a])).toEqual([]);
    expect(await t.as(a, `select skill_id from tree.user_skill_state`)).toEqual([{ skill_id: 'P1' }]);
  });

  it('members cannot write their own skill state, ranks, bonuses or placement', async () => {
    const u = await t.user();
    await expect(t.as(u, `insert into tree.user_skill_state (user_id, skill_id, status, tier, via, passed_at, last_verified_at) values ($1, 'P22', 'passed', 3, 'video', now(), now())`, [u])).rejects.toThrow(/permission denied/);
    await expect(t.as(u, `insert into tree.user_ranks (user_id, rank) values ($1, 10)`, [u])).rejects.toThrow(/permission denied/);
    await expect(t.as(u, `insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points) values ($1, current_date, 'workout', 'x', 999)`, [u])).rejects.toThrow(/permission denied/);
    await expect(t.as(u, `update tree.profiles set placement_completed_at = now() where user_id = $1`, [u])).rejects.toThrow(/permission denied/);
    await expect(t.as(u, `select tree.approve_attempt(gen_random_uuid())`)).rejects.toThrow(/permission denied/);
  });

  it("members cannot touch someone else's profile or workouts", async () => {
    const a = await t.user();
    const b = await t.user();
    await t.as(b, `update tree.profiles set units = 'lb' where user_id = $1`, [a]);
    expect((await t.sql<{ units: string }>(`select units from tree.profiles where user_id = $1`, [a]))[0]!.units).toBe('kg');
    await expect(t.as(b, `insert into tree.workout_sessions (user_id, local_date) values ($1, current_date)`, [a])).rejects.toThrow(/row-level security/);
  });

  it('videos always start pending; reviewers see only attempts routed to them', async () => {
    const u = await t.user();
    const r1 = await t.user();
    const r2 = await t.user();
    await expect(t.as(u, `insert into tree.skill_attempts (user_id, skill_id, video_path, recorded_at, status) values ($1, 'P1', 'v', now(), 'approved')`, [u])).rejects.toThrow(/permission denied/);
    const [a] = await t.as<{ id: string; status: string; route: string }>(u,
      `insert into tree.skill_attempts (user_id, skill_id, video_path, recorded_at) values ($1, 'P1', 'v', now()) returning id, status, route`, [u]);
    expect(a).toMatchObject({ status: 'pending', route: 'auto' });
    await expect(t.as(u, `insert into tree.skill_attempts (user_id, skill_id, video_path, recorded_at) values ($1, 'P1', 'v', now() - interval '8 days')`, [u])).rejects.toThrow(/row-level security/);
    await t.sql(`insert into tree.review_assignments (attempt_id, reviewer_id) values ($1, $2)`, [a!.id, r1]);
    expect(await t.as(r1, `select id from tree.skill_attempts`)).toEqual([{ id: a!.id }]);
    expect(await t.as(r2, `select id from tree.skill_attempts`)).toEqual([]);
    await t.as(r1, `insert into tree.reviews (attempt_id, reviewer_id, vote) values ($1, $2, 'approve')`, [a!.id, r1]);
    await expect(t.as(r2, `insert into tree.reviews (attempt_id, reviewer_id, vote) values ($1, $2, 'approve')`, [a!.id, r2])).rejects.toThrow(/row-level security/);
  });

  it('routes videos by ring', async () => {
    const u = await t.user();
    await t.give(u, ['V1', 'V2', 'V3', 'V4', 'C1', 'C4', 'C5', 'P7', 'F1', 'F2'], 3);
    await t.give(u, ['C6'], 3);
    const route = async (skill: string) =>
      (await t.sql<{ route: string }>(`insert into tree.skill_attempts (user_id, skill_id, video_path, recorded_at) values ($1, $2, 'v', now()) returning route`, [u, skill]))[0]!.route;
    expect(await route('V6')).toBe('auto'); // R2
    expect(await route('V7')).toBe('peer'); // R3
  });

  it('anyone can read the map', async () => {
    await t.db.exec(`set role anon`);
    const rows = (await t.db.query<{ n: number }>(`select count(*)::int n from tree.skills`)).rows;
    await t.db.exec(`reset role`);
    expect(rows[0]!.n).toBe(207);
  });
});
