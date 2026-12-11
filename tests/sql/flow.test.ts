// Phases 3-5 in the database: workouts that count, skill videos and reviews,
// Engine benchmarks, bonuses and the photo rule shared with Shadow.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, type Db } from './db.ts';

let t: Db;
beforeAll(async () => {
  t = await bootDb();
  // A stand-in for Shadow's workouts table, so the photo-from-Shadow rule can be tested
  await t.db.exec(`
    create table public.workouts (id uuid primary key default gen_random_uuid(), user_id uuid, entry_date date,
      media_path text, status text not null default 'approved');
  `);
}, 60_000);

const vid = (u: string, n = Math.random()) => `${u}/${n}.mp4`;
const submit = async (u: string, skill: string, tier = 1, extra: { fp?: string; best?: number } = {}) =>
  (await t.as<{ r: { id: string; status: string; route: string; tier: number | null; reason: string | null } }>(u,
    `select tree.submit_attempt($1, $2::smallint, $3, now(), $4, $5) as r`, [skill, tier, vid(u), extra.best ?? null, extra.fp ?? null]))[0]!.r;
const vote = async (u: string, attempt: string, v: string, reason: string | null = null) =>
  (await t.as<{ r: string }>(u, `select tree.cast_review($1, $2, $3) as r`, [attempt, v, reason]))[0]!.r;
const bonus = async (u: string) =>
  await t.sql<{ source_type: string; points: number }>(`select source_type, points from tree.bonus_points where user_id = $1 order by created_at, source_type`, [u]);
const newSession = async (u: string, date = 'current_date') =>
  (await t.as<{ id: string }>(u, `insert into tree.workout_sessions (user_id, local_date) values ($1, ${date}) returning id`, [u]))[0]!.id;
const logSet = (u: string, s: string, skill: string, reps: number | null, prescribed = true) =>
  t.as(u, `insert into tree.workout_sets (session_id, user_id, skill_id, set_no, reps, prescribed)
           values ($1, $2, $3, (select coalesce(max(set_no), 0) + 1 from tree.workout_sets where session_id = $1), $4, $5)`,
    [s, u, skill, reps, prescribed ? { kind: 'reps', sets: 3, target: 8, low: 6 } : null]);
const photo = (u: string, s: string) =>
  t.as(u, `insert into tree.workout_photos (session_id, user_id, storage_path) values ($1, $2, $3)`, [s, u, `${u}/p.jpg`]);

/** A member whose domain rank in V reaches ring 3 (eligible to review R3 pull skills). */
async function peer() {
  const p = await t.user();
  await t.give(p, ['V7', 'V8', 'V15']);
  return p;
}

describe('submitting skill videos', () => {
  it('R0-R2 pass right away (the automatic route) and earn the unlock bonus', async () => {
    const u = await t.user();
    const r = await submit(u, 'P1');
    expect(r).toMatchObject({ status: 'approved', route: 'auto', tier: 1 });
    expect(await t.status(u, 'P1')).toBe('passed');
    expect(await bonus(u)).toEqual([{ source_type: 'skill_unlock', points: 5 }]);
  });

  it('refuses locked skills', async () => {
    const u = await t.user();
    await expect(submit(u, 'P4')).rejects.toThrow(/SKILL_LOCKED/);
  });

  it('needs a weigh-in within 14 days for bodyweight-ratio standards', async () => {
    const u = await t.user();
    await t.give(u, ['L1', 'L2', 'V4', 'P4']);
    await expect(submit(u, 'L17')).rejects.toThrow(/WEIGH_IN_NEEDED/);
    await t.as(u, `insert into tree.bodyweight_log (user_id, logged_on, weight_kg) values ($1, current_date - 20, 80)`, [u]);
    await expect(submit(u, 'L17')).rejects.toThrow(/WEIGH_IN_NEEDED/);
    await t.as(u, `insert into tree.bodyweight_log (user_id, logged_on, weight_kg) values ($1, current_date - 3, 80)`, [u]);
    expect((await submit(u, 'L17')).status).toBe('approved');
  });

  it('rejects a reused clip (same file fingerprint)', async () => {
    const a = await t.user();
    const b = await t.user();
    expect((await submit(a, 'P1', 1, { fp: 'abc123' })).status).toBe('approved');
    expect(await submit(b, 'P1', 1, { fp: 'abc123' })).toMatchObject({ status: 'rejected', reason: 'reused_clip' });
    await expect(t.as(b, `select tree.appeal_attempt((select id from tree.skill_attempts where user_id = $1))`, [b])).rejects.toThrow(/CANNOT_APPEAL/);
  });

  it('picks about 10% of automatic passes for a human audit', async () => {
    const [r] = await t.sql<{ n: number }>(`select count(*) filter (where tree.pick_audit(gen_random_uuid()))::int n from generate_series(1, 2000)`);
    expect(r!.n).toBeGreaterThan(130);
    expect(r!.n).toBeLessThan(270);
  });
});

describe('peer and coach review', () => {
  it('R3-R4 go to up to 5 peers ranked at that ring in the domain', async () => {
    const peers = [await peer(), await peer(), await peer()];
    const nobody = await t.user();
    const u = await t.user();
    await t.give(u, ['V4'], 3); await t.give(u, ['V1', 'V2', 'V3', 'C1', 'C4', 'C5', 'C6']);
    const a = await submit(u, 'V7');
    expect(a).toMatchObject({ status: 'pending', route: 'peer' });
    const assigned = (await t.sql<{ reviewer_id: string }>(`select reviewer_id from tree.review_assignments where attempt_id = $1`, [a.id])).map((x) => x.reviewer_id);
    for (const p of peers) expect(assigned).toContain(p);
    expect(assigned).not.toContain(nobody);
    expect(assigned).not.toContain(u);
    expect(assigned.length).toBeLessThanOrEqual(5);
    // the queue shows it to a peer, not to someone unassigned
    expect((await t.as<{ attempt_id: string }>(peers[0]!, `select attempt_id from tree.review_queue()`)).map((x) => x.attempt_id)).toContain(a.id);
    expect(await t.as(nobody, `select attempt_id from tree.review_queue()`)).toEqual([]);
    await expect(vote(nobody, a.id, 'approve')).rejects.toThrow(/NOT_ASSIGNED/);
    await expect(vote(u, a.id, 'approve')).rejects.toThrow(/OWN_VIDEO/);
  });

  it('3 peer approvals pass the skill', async () => {
    const peers = [await peer(), await peer(), await peer()];
    const u = await t.user();
    await t.give(u, ['V4'], 3); await t.give(u, ['V1', 'V2', 'V3', 'C1', 'C4', 'C5', 'C6']);
    const a = await submit(u, 'V7');
    const assigned = (await t.sql<{ reviewer_id: string }>(`select reviewer_id from tree.review_assignments where attempt_id = $1`, [a.id])).map((x) => x.reviewer_id);
    const voters = assigned.filter((x) => peers.includes(x)).concat(assigned.filter((x) => !peers.includes(x))).slice(0, 3);
    expect(await vote(voters[0]!, a.id, 'approve')).toBe('pending');
    expect(await vote(voters[1]!, a.id, 'approve')).toBe('pending');
    expect(await vote(voters[2]!, a.id, 'approve')).toBe('approved');
    expect(await t.status(u, 'V7')).toBe('passed');
    expect((await bonus(u)).find((b) => b.source_type === 'skill_unlock')).toEqual({ source_type: 'skill_unlock', points: 35 });
  });

  it('2 re-record votes send it back with a reason; votes need a reason', async () => {
    await peer(); await peer();
    const u = await t.user();
    await t.give(u, ['V4'], 3); await t.give(u, ['V1', 'V2', 'V3', 'C1', 'C4', 'C5', 'C6']);
    const a = await submit(u, 'V7');
    const assigned = (await t.sql<{ reviewer_id: string }>(`select reviewer_id from tree.review_assignments where attempt_id = $1`, [a.id])).map((x) => x.reviewer_id);
    await expect(vote(assigned[0]!, a.id, 're_record')).rejects.toThrow(/REASON_NEEDED/);
    expect(await vote(assigned[0]!, a.id, 're_record', 'wrong_angle')).toBe('pending');
    expect(await vote(assigned[1]!, a.id, 're_record', 'wrong_angle')).toBe('re_record');
    const [row] = await t.sql<{ status: string; reason_code: string }>(`select status, reason_code from tree.skill_attempts where id = $1`, [a.id]);
    expect(row).toEqual({ status: 're_record', reason_code: 'wrong_angle' });
  });

  it("a coach's vote decides any ring, and R5 goes to coaches only", async () => {
    const coach = await t.user();
    await t.sql(`insert into tree.reviewers (user_id, role) values ($1, 'coach')`, [coach]);
    const u = await t.user();
    await t.give(u, ['P19'], 3);
    await t.give(u, ['P18', 'P17', 'P16', 'P14', 'P4', 'P3', 'P2', 'P1', 'F6', 'F17', 'F1']);
    const a = await submit(u, 'P21');
    expect(a).toMatchObject({ status: 'pending', route: 'coach' });
    expect((await t.as<{ attempt_id: string; kind: string }>(coach, `select attempt_id, kind from tree.review_queue()`)).find((x) => x.attempt_id === a.id)?.kind).toBe('coach');
    expect(await vote(coach, a.id, 'approve')).toBe('approved');
    expect(await t.status(u, 'P21')).toBe('passed');
  });

  it('a rejected video gets one appeal, which goes to a coach', async () => {
    const coach = await t.user();
    await t.sql(`insert into tree.reviewers (user_id, role) values ($1, 'coach')`, [coach]);
    const peers = [await peer(), await peer()];
    const u = await t.user();
    await t.give(u, ['V4'], 3); await t.give(u, ['V1', 'V2', 'V3', 'C1', 'C4', 'C5', 'C6']);
    const a = await submit(u, 'V7');
    const assigned = (await t.sql<{ reviewer_id: string }>(`select reviewer_id from tree.review_assignments where attempt_id = $1`, [a.id])).map((x) => x.reviewer_id);
    void peers;
    await vote(assigned[0]!, a.id, 'reject', 'suspected_fake');
    expect(await vote(assigned[1]!, a.id, 'reject', 'suspected_fake')).toBe('rejected');
    await t.as(u, `select tree.appeal_attempt($1)`, [a.id]);
    await expect(t.as(u, `select tree.appeal_attempt($1)`, [a.id])).rejects.toThrow(/CANNOT_APPEAL/);
    await expect(vote(assigned[2] ?? assigned[0]!, a.id, 'approve')).rejects.toThrow(/COACH_ONLY|ATTEMPT_ALREADY/);
    expect(await vote(coach, a.id, 'approve')).toBe('approved');
  });

  it('a failed audit takes back an automatic pass and its bonus, but not the rank', async () => {
    const coach = await t.user();
    await t.sql(`insert into tree.reviewers (user_id, role) values ($1, 'coach')`, [coach]);
    const u = await t.user();
    const a = await submit(u, 'P1');
    await t.sql(`update tree.skill_attempts set audit = true where id = $1`, [a.id]);
    expect((await t.as<{ attempt_id: string; kind: string }>(coach, `select attempt_id, kind from tree.review_queue()`)).find((x) => x.attempt_id === a.id)?.kind).toBe('audit');
    expect(await vote(coach, a.id, 'reject', 'short_of_standard')).toBe('revoked');
    expect(await t.state(u, 'P1')).toMatchObject({ status: 'claimed' });
    expect(await bonus(u)).toEqual([]);
    expect(await t.status(u, 'P2')).toBe('available'); // training stays open
  });
});

describe('workouts and the photo rule', () => {
  it('a session without its photo is a draft: no bonus, not counted', async () => {
    const u = await t.user();
    const s = await newSession(u);
    await logSet(u, s, 'P1', 8);
    const r = await t.as<{ r: { completed: boolean; counted: boolean } }>(u, `select tree.finish_session($1) as r`, [s]);
    expect(r[0]!.r).toEqual({ completed: true, counted: false });
    expect(await bonus(u)).toEqual([]);
  });

  it('the photo makes it count: +5, and +5 more when every programmed set was logged', async () => {
    const u = await t.user();
    const s = await newSession(u);
    await logSet(u, s, 'P1', 8);
    await logSet(u, s, 'P1', 7);
    await t.as(u, `select tree.finish_session($1)`, [s]);
    await photo(u, s);
    expect((await bonus(u)).map((b) => b.source_type).sort()).toEqual(['full_session', 'workout']);
    const [row] = await t.sql<{ counted: boolean; photo_source: string }>(`select counted_at is not null counted, photo_source from tree.workout_sessions where id = $1`, [s]);
    expect(row).toEqual({ counted: true, photo_source: 'tree' });
  });

  it('a session with a programmed set left blank is not a full session', async () => {
    const u = await t.user();
    const s = await newSession(u);
    await logSet(u, s, 'P1', 8);
    await logSet(u, s, 'P1', null);
    await photo(u, s);
    expect((await t.as<{ r: { completed: boolean } }>(u, `select tree.finish_session($1) as r`, [s]))[0]!.r.completed).toBe(false);
    expect((await bonus(u)).map((b) => b.source_type)).toEqual(['workout']);
  });

  it('one workout bonus per day, however many sessions', async () => {
    const u = await t.user();
    for (let k = 0; k < 3; k++) {
      const s = await newSession(u);
      await logSet(u, s, 'P1', 8);
      await photo(u, s);
    }
    expect((await bonus(u)).filter((b) => b.source_type === 'workout')).toHaveLength(1);
  });

  it("a workout photo taken in Shadow that day counts for Tree's session", async () => {
    const u = await t.user();
    const s = await newSession(u);
    await logSet(u, s, 'P1', 8);
    expect((await t.as<{ n: number }>(u, `select tree.sync_my_sessions() n`))[0]!.n).toBe(0);
    await t.sql(`insert into public.workouts (user_id, entry_date, media_path) values ($1, current_date, 'proofs/x.jpg')`, [u]);
    expect((await t.as<{ n: number }>(u, `select tree.sync_my_sessions() n`))[0]!.n).toBe(1);
    const [row] = await t.sql<{ photo_source: string }>(`select photo_source from tree.workout_sessions where id = $1`, [s]);
    expect(row!.photo_source).toBe('shadow');
    expect((await bonus(u)).map((b) => b.source_type)).toEqual(['workout']);
  });

  it('a rejected Shadow photo does not count', async () => {
    const u = await t.user();
    await newSession(u);
    await t.sql(`insert into public.workouts (user_id, entry_date, media_path, status) values ($1, current_date, 'proofs/x.jpg', 'rejected')`, [u]);
    expect((await t.as<{ n: number }>(u, `select tree.sync_my_sessions() n`))[0]!.n).toBe(0);
  });

  it('an approved skill video that day doubles as the workout photo, and completes rank 1', async () => {
    const u = await t.user();
    await t.as(u, `select tree.complete_placement('[]'::jsonb)`);
    const s = await newSession(u);
    await logSet(u, s, 'P1', 8);
    expect(await t.rank(u)).toBe(0);
    await submit(u, 'P1');
    const [row] = await t.sql<{ photo_source: string }>(`select photo_source from tree.workout_sessions where id = $1`, [s]);
    expect(row!.photo_source).toBe('video');
    expect(await t.rank(u)).toBe(1);
  });

  it("members can't finish someone else's session", async () => {
    const a = await t.user();
    const b = await t.user();
    const s = await newSession(a);
    await expect(t.as(b, `select tree.finish_session($1)`, [s])).rejects.toThrow(/SESSION_NOT_FOUND/);
  });
});

describe('Engine benchmarks', () => {
  it('a result that meets the standard passes the skill; Mastered gives Tier III', async () => {
    const u = await t.user();
    const s = await newSession(u);
    expect((await t.as<{ r: number | null }>(u, `select tree.report_benchmark($1, 'E1', 25) r`, [s]))[0]!.r).toBeNull();
    expect((await t.as<{ r: number }>(u, `select tree.report_benchmark($1, 'E1', 30) r`, [s]))[0]!.r).toBe(1);
    expect(await t.state(u, 'E1')).toMatchObject({ status: 'passed', tier: 1, via: 'report' });
    // "30 min, 3 times in one week" = Tier III
    expect((await t.as<{ r: number }>(u, `select tree.report_benchmark($1, 'E1', 35) r`, [s]))[0]!.r).toBe(2);
    expect((await t.as<{ r: number }>(u, `select tree.report_benchmark($1, 'E1', 31) r`, [s]))[0]!.r).toBe(3);
    // Jump rope: 6.5 min unbroken is Tier II
    expect((await t.as<{ r: number }>(u, `select tree.report_benchmark($1, 'E4', 7) r`, [s]))[0]!.r).toBe(2);
    // 1-mile run I: 10:00 men's pass, faster is better
    await expect(t.as(u, `select tree.report_benchmark($1, 'E9', 400)`, [s])).rejects.toThrow(/SKILL_LOCKED/);
  });

  it("uses the member's own standard (women's times)", async () => {
    const w = await t.user('female');
    const s = await newSession(w);
    await t.give(w, ['E1']);
    // 1-mile run I: 11:30 for women
    expect((await t.as<{ r: number }>(w, `select tree.report_benchmark($1, 'E8', 680) r`, [s]))[0]!.r).toBe(1);
    const m = await t.user('male');
    const s2 = await newSession(m);
    await t.give(m, ['E1']);
    expect((await t.as<{ r: number | null }>(m, `select tree.report_benchmark($1, 'E8', 680) r`, [s2]))[0]!.r).toBeNull();
  });

  it('+5 per benchmark once the session has its photo, at most 2 a week', async () => {
    const u = await t.user();
    const s = await newSession(u);
    for (const v of [30, 31, 32]) await t.as(u, `select tree.report_benchmark($1, 'E1', $2)`, [s, v]);
    expect((await bonus(u)).filter((b) => b.source_type === 'engine_benchmark')).toHaveLength(0);
    await photo(u, s);
    expect((await bonus(u)).filter((b) => b.source_type === 'engine_benchmark')).toHaveLength(2);
  });
});

describe('domain rank and overview', () => {
  it('domain rank is the highest ring with 3 passes (2 in small domains)', async () => {
    const u = await t.user();
    await t.give(u, ['P1', 'P4']);
    expect((await t.sql<{ r: number }>(`select tree.domain_rank($1, 'P') r`, [u]))[0]!.r).toBe(-1);
    await t.give(u, ['P8']);
    expect((await t.sql<{ r: number }>(`select tree.domain_rank($1, 'P') r`, [u]))[0]!.r).toBe(0);
    await t.give(u, ['H1', 'H3']);
    expect((await t.sql<{ r: number }>(`select tree.domain_rank($1, 'H') r`, [u]))[0]!.r).toBe(1); // H has 13 skills
  });

  it('my_overview sums this week\'s bonus and domain ranks', async () => {
    const u = await t.user();
    await submit(u, 'P1');
    const [o] = await t.as<{ o: { bonus_this_week: number; domain_ranks: Record<string, number>; rank: number } }>(u, `select tree.my_overview() o`);
    expect(o!.o.bonus_this_week).toBe(5);
    expect(o!.o.domain_ranks.P).toBe(-1);
  });
});
