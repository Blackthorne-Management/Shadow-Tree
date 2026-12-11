# Proposed change to The Shadow Routine: Tree bonus points in the weekly score

**Status: waiting for the owner's approval. Nothing in the Shadow repo or database has changed.**

This was tested in a throwaway copy of the Shadow repo: Shadow's full SQL test suite passes with it, including the new test.

## What it does

- `weekly_scores` gets one new column, `tree_bonus_points` (default 0).
- `compute_week` adds each member's Tree bonus for the week, from `tree.bonus_points`, to `total_points`. It's capped at 25% of their Shadow points that week (goals plus bonus challenges).
- The leaderboard, home screen and recaps already read `total_points`, so **no front-end change is needed**.
- **Not affected:**
  - Punishments: they read `band_per_category` only.
  - Finished weeks: they stay locked.
  - The Eclipse: the cycle rank sums `total_points - tree_bonus_points`, so a perfect cycle still means 10,490 Shadow points.

## Side effects to know about

`total_points` can now go above 1,049 in a week, up to 1,049 plus 25%. These Shadow features read `total_points` and would see Tree bonuses:

- the weekly recap's Green/Gray/Red color;
- The Ultimate Shadow "win" weeks (80% of 1,049);
- achievement badges that compare totals;
- solo and lifetime points.

If any of these should ignore Tree bonuses, each is a one-line change like the Eclipse one.

## Order of operations

1. Apply Shadow Tree's migrations, which create `tree.bonus_points`.
2. Then apply this Shadow migration. Shadow's test file gets a stub of `tree.bonus_points`, the same way it stubs `auth`.

## New Shadow migration: `supabase/migrations/20261211000064_tree_bonus_points.sql`

```diff
+-- Shadow Tree bonus points count toward the weekly score.
+--
+-- The Shadow Tree app (same Supabase project) writes its bonuses to
+-- tree.bonus_points: one row per event, unique per (source_type, source_id),
+-- dated with the member's local date. That table is created by Shadow Tree's own
+-- migrations, which must be applied before this one.
+--
+-- * Each week, the member's Tree bonus total is added on top of their Shadow
+--   points (goals + bonus challenges), capped at 25% of those Shadow points.
+-- * Stored in its own column, weekly_scores.tree_bonus_points, and included in
+--   total_points, so the leaderboard, home screen and recaps show it.
+-- * Punishments are unaffected: they use band_per_category only.
+-- * Finished weeks stay locked (compute_week never rewrites a finalized week).
+-- * The cycle rank ladder (The Eclipse at 10,490) counts Shadow points only, so
+--   a perfect cycle still means a perfect cycle.
+create or replace function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
+declare def text := pg_get_functiondef(p_fn);
+begin
+  if position(p_old in def) = 0 then raise exception '%: pattern not found: %', p_fn, left(p_old, 80); end if;
+  execute replace(def, p_old, p_new);
+end $$;
+
+alter table public.weekly_scores add column if not exists tree_bonus_points int not null default 0;
+
+-- 1. Weekly score: add the capped Tree bonus
+select pg_temp.patch('public.compute_week(date)',
+$o$  ranked as (
+    select cat.*, coalesce(b.pts, 0) as bonus_pts,
+           cat.total_cat + coalesce(b.pts, 0) as total,
+           -- Mentors are scored but unranked: they can't take a place or "most consistent"
+           case when not cat.is_mentor then
+             rank() over (partition by cat.is_mentor order by cat.total_cat + coalesce(b.pts, 0) desc, cat.greens desc)
+           end as rnk
+      from cat left join bonus b on b.user_id = cat.user_id
+  )$o$,
+$n$  tree as (
+    select tb.user_id, sum(tb.points) as pts
+      from tree.bonus_points tb
+     where tb.awarded_on between p_week and p_week + 6
+     group by tb.user_id
+  ),
+  capped as (
+    select cat.*, coalesce(b.pts, 0) as bonus_pts,
+           -- Tree bonus: at most 25% of this week's Shadow points
+           least(coalesce(t.pts, 0), floor(0.25 * (cat.total_cat + coalesce(b.pts, 0))))::int as tree_pts
+      from cat
+      left join bonus b on b.user_id = cat.user_id
+      left join tree t on t.user_id = cat.user_id
+  ),
+  ranked as (
+    select capped.*,
+           total_cat + bonus_pts + tree_pts as total,
+           -- Mentors are scored but unranked: they can't take a place or "most consistent"
+           case when not is_mentor then
+             rank() over (partition by is_mentor order by total_cat + bonus_pts + tree_pts desc, greens desc)
+           end as rnk
+      from capped
+  )$n$);
+
+select pg_temp.patch('public.compute_week(date)',
+$o$     total_points, band_per_category, pace_band_per_category, consistency_rank, is_top_this_week, updated_at)
+  select user_id, p_week, category_scores, total_cat, bonus_pts,
+         total,$o$,
+$n$     tree_bonus_points, total_points, band_per_category, pace_band_per_category, consistency_rank, is_top_this_week, updated_at)
+  select user_id, p_week, category_scores, total_cat, bonus_pts,
+         tree_pts, total,$n$);
+
+select pg_temp.patch('public.compute_week(date)',
+$o$    bonus_points           = excluded.bonus_points,$o$,
+$n$    bonus_points           = excluded.bonus_points,
+    tree_bonus_points      = excluded.tree_bonus_points,$n$);
+
+select pg_temp.patch('public.compute_week(date)',
+$o$    and (ws.category_scores, ws.bonus_points, ws.pace_band_per_category, ws.consistency_rank, ws.is_top_this_week)
+        is distinct from
+        (excluded.category_scores, excluded.bonus_points, excluded.pace_band_per_category, excluded.consistency_rank, excluded.is_top_this_week);$o$,
+$n$    and (ws.category_scores, ws.bonus_points, ws.tree_bonus_points, ws.pace_band_per_category, ws.consistency_rank, ws.is_top_this_week)
+        is distinct from
+        (excluded.category_scores, excluded.bonus_points, excluded.tree_bonus_points, excluded.pace_band_per_category, excluded.consistency_rank, excluded.is_top_this_week);$n$);
+
+-- 2. Cycle rank (The Eclipse) counts Shadow points only
+select pg_temp.patch('public.refresh_cumulative(uuid)',
+$o$             coalesce((select sum(ws.total_points) from public.weekly_scores ws
+                        where ws.user_id = pr.id
+                          and (v_start is null$o$,
+$n$             coalesce((select sum(ws.total_points - ws.tree_bonus_points) from public.weekly_scores ws
+                        where ws.user_id = pr.id
+                          and (v_start is null$n$);
```

## Shadow test changes: `scripts/test-sql.mjs`

```diff
@@ -23,6 +23,11 @@
   create publication supabase_realtime;
   create schema cron;
   create function cron.schedule(a text, b text, c text) returns int language sql as $$ select 1 $$;
+  -- Shadow Tree's bonus table (created by the Shadow Tree repo's migrations in the live database)
+  create schema tree;
+  create table tree.bonus_points (id uuid primary key default gen_random_uuid(), user_id uuid not null,
+    awarded_on date not null, source_type text not null, source_id text not null, points int not null,
+    unique (source_type, source_id));
 `);
 
 const dir = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
@@ -1395,4 +1400,41 @@
 await db.query(`delete from cohort_mentors where user_id=$1`, [M2]);
 console.log('✓ pre-launch hardening: removed accounts, reading privacy, emblem art, no self-review');
 
+
+// --- Shadow Tree bonus points ------------------------------------------------
+{
+  const wk = (await one(`select to_char(week_start(current_date), 'YYYY-MM-DD') w`)).w;
+  await as(null, `select compute_week($1::date)`, [wk]);
+  const TB = (await one(`select user_id from weekly_scores where week_start_date=$1 and not finalized
+                          order by total_category_points desc, user_id limit 1`, [wk])).user_id;
+  const before = await one(`select total_points, total_category_points, bonus_points, tree_bonus_points from weekly_scores where user_id=$1 and week_start_date=$2`, [TB, wk]);
+  assert.equal(before.tree_bonus_points, 0);
+  const shadowPts = Number(before.total_category_points) + before.bonus_points;
+  assert.ok(shadowPts >= 40, 'test member needs Shadow points for the cap to matter');
+  await db.query(`insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points) values ($1, local_today($1), 'workout', 'w1', 5)`, [TB]);
+  await as(null, `select compute_week($1::date)`, [wk]);
+  const small = await one(`select total_points, tree_bonus_points from weekly_scores where user_id=$1 and week_start_date=$2`, [TB, wk]);
+  assert.equal(small.tree_bonus_points, Math.min(5, Math.floor(0.25 * shadowPts)), 'small Tree bonus counts in full');
+  assert.equal(Number(small.total_points), shadowPts + small.tree_bonus_points);
+  await db.query(`insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points) values ($1, local_today($1), 'skill_unlock', 'a1', 5000)`, [TB]);
+  await assert.rejects(db.query(`insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points) values ($1, local_today($1), 'workout', 'w1', 5)`, [TB]), /duplicate key/);
+  await as(null, `select compute_week($1::date)`, [wk]);
+  const big = await one(`select total_points, tree_bonus_points from weekly_scores where user_id=$1 and week_start_date=$2`, [TB, wk]);
+  assert.equal(big.tree_bonus_points, Math.floor(0.25 * shadowPts), 'Tree bonus capped at 25% of Shadow points');
+  assert.equal(Number(big.total_points), shadowPts + big.tree_bonus_points);
+  // Bonuses dated outside the week don't count
+  await db.query(`insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points) values ($1, $2::date - 1, 'workout', 'w-old', 5)`, [TB, wk]);
+  await as(null, `select compute_week($1::date)`, [wk]);
+  assert.equal((await one(`select tree_bonus_points t from weekly_scores where user_id=$1 and week_start_date=$2`, [TB, wk])).t, big.tree_bonus_points);
+  // Cycle rank (The Eclipse) ignores Tree bonuses
+  const cyc = await one(`select coalesce(sum(total_points),0) t, coalesce(sum(tree_bonus_points),0) b from weekly_scores where user_id=$1`, [U1]);
+  await db.query(`update weekly_scores set tree_bonus_points = 10, total_points = total_points + 10 where user_id=$1 and week_start_date = (select max(week_start_date) from weekly_scores where user_id=$1)`, [U1]);
+  const c0 = Number((await one(`select cumulative_cycle_points c from profiles where id=$1`, [U1])).c);
+  await db.query(`select refresh_cumulative($1)`, [U1]);
+  assert.equal(Number((await one(`select cumulative_cycle_points c from profiles where id=$1`, [U1])).c), c0, 'Tree bonus never counts toward the cycle rank');
+  void cyc;
+  await db.query(`delete from tree.bonus_points`);
+  console.log('✓ Shadow Tree bonus points (capped at 25%, cycle rank unaffected)');
+}
+
 console.log('\nAll SQL tests passed.');
```
