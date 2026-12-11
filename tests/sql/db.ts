// Boots an in-memory Postgres (PGlite) with the Supabase pieces the tree schema
// relies on (auth.users, auth.uid(), the anon/authenticated/service_role roles),
// then applies every migration and loads the seed.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../../', import.meta.url);

export async function bootDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  const dir = new URL('supabase/migrations/', root);
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  await db.exec(readFileSync(new URL('supabase/seed/tree_seed.sql', root), 'utf8'));

  let n = 0;
  const api = {
    db,
    /** Run SQL as the database owner (like the service role / a migration). */
    sql: async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows,
    /** Run SQL as a signed-in member, with row-level security on. */
    as: async <T = Record<string, unknown>>(user: string, text: string, params: unknown[] = []) => {
      await db.exec(`select set_config('request.jwt.claim.sub', '${user}', false); set role authenticated;`);
      try {
        return (await db.query<T>(text, params)).rows;
      } finally {
        await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
      }
    },
    /** A new member with a Tree profile. */
    user: async (sex: 'male' | 'female' = 'male', mode: 'hybrid' | 'calisthenics' = 'hybrid') => {
      const id = `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`;
      await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `u${n}@example.com`]);
      await db.query(`insert into tree.profiles (user_id, sex, mode) values ($1, $2, $3)`, [id, sex, mode]);
      return id;
    },
    /** Submit a video and approve it. */
    pass: async (user: string, skill: string, tier = 1) => {
      const [a] = (await db.query<{ id: string }>(
        `insert into tree.skill_attempts (user_id, skill_id, target_tier, video_path, recorded_at)
         values ($1, $2, $3, 'v.mp4', now()) returning id`, [user, skill, tier === 3 ? 3 : 1])).rows;
      await db.query(`select tree.approve_attempt($1, $2::smallint)`, [a!.id, tier]);
      return a!.id;
    },
    /** Put a passed skill straight into the state table (for rank tests). */
    give: async (user: string, skills: string[], tier = 1, verifiedDaysAgo = 0) => {
      for (const s of skills) {
        await db.query(
          `insert into tree.user_skill_state (user_id, skill_id, status, tier, via, passed_at, last_verified_at)
           values ($1, $2, 'passed', $3, 'video', now(), now() - make_interval(days => $4))
           on conflict (user_id, skill_id) do update set status = 'passed', tier = excluded.tier, last_verified_at = excluded.last_verified_at`,
          [user, s, tier, verifiedDaysAgo]);
      }
    },
    status: async (user: string, skill: string) =>
      (await db.query<{ status: string }>(`select status from tree.skill_tree_for($1) where skill_id = $2`, [user, skill])).rows[0]?.status,
    state: async (user: string, skill: string) =>
      (await db.query<{ status: string; tier: number; via: string }>(`select status, tier, via from tree.user_skill_state where user_id = $1 and skill_id = $2`, [user, skill])).rows[0],
    rank: async (user: string) => (await db.query<{ r: number }>(`select tree.evaluate_rank($1) as r`, [user])).rows[0]!.r,
  };
  return api;
}
export type Db = Awaited<ReturnType<typeof bootDb>>;
