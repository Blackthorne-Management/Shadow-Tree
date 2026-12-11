# Shadow change: Tree bonus points in the weekly score

**Status:** the owner approved the design and migration 65 (Dec 11, 2026). Done and live. Shadow Tree's migrations and seed are live. Shadow's mentor-badges branch (migration 64, live since Nov 23) was merged into Shadow `main` (`662df68`), so this change is now migration **65**. All steps 1–12 are done: the Shadow app code is on Shadow `main` (`bb0e2dc`) and live on Netlify. Step 13 (exposing the `tree` schema) is the owner's, for Phase 3.

The full diff is below and in [`shadow-change.diff`](shadow-change.diff). It applies cleanly to Shadow `main` at `662df68`. In a copy of Shadow `main` with the diff applied, all four Shadow checks pass:

- `tsc`
- `test:sql`, including 8 Tree tests
- `test:bracket`, including 1 new test
- `build`

**Checked against live:** applied over the exact live text of the 8 functions it changes, migration 65 runs with all 17 of its patch patterns matched (no "pattern not found").

## RLS check (Dec 11, 2026)

`tree.bonus_points` has row-level security live: a member can read only their own rows. Shadow's scoring must still see everyone's bonus, so it has to run as the function's owner, not as the member who triggered it.

Every function that reads the bonus or the new column is `security definer set search_path = public` and owned by `postgres` (checked live), and `postgres` bypasses RLS:

| Function | Defined in |
| --- | --- |
| `compute_week` | `20260923000012`, patched by `033`, `043`, `060` |
| `refresh_cumulative` | `033`, patched by `058` |
| `weekly_recaps` | `054` |
| `mentor_digests` | `059` (cron, Mondays and Tuesdays) |
| `crown_ultimate` | `061` |
| `ultimate_cuts`, `award_badges`, `badge_cohort_top` | `062`, patched by `064` (mentor badges) |
| Callers: `refresh_current_week` (app: Home, Leaderboard, Admin), `submit_checkin` (app), `finalize_previous_week` (cron `finalize-week`, Mondays 12:00 UTC), `finalize_week` | `028`, `061` |

None runs as the caller, so no function needed a fix.

The Shadow test stub matches live: RLS is on for `tree.bonus_points`, with the same "own bonuses" policy and grants. The test "row-level security on tree.bonus_points never hides anyone's bonus from scoring":

- asserts that all 12 functions above are `security definer`;
- gives two members a Tree bonus each, and checks that a member sees only their own row;
- **app path:** member A calls `refresh_current_week()` as the signed-in `authenticated` role, and both A's and B's bonuses count; then the same with member B;
- **cron path:** runs `finalize_previous_week()` for a past week, and both bonuses count, capped correctly.

## What changes in Shadow

| Area | Change |
| --- | --- |
| Database | `weekly_scores.tree_bonus_points`, a new column with default 0 |
| Weekly score (`compute_week`) | Adds the week's Tree bonus to `total_points`, capped at 25% of the week's Shadow points (goals plus challenges). The leaderboard and Home show it with no screen changes. |
| The Eclipse (`refresh_cumulative`) | Cycle rank counts Shadow-only points |
| Weekly recap (`weekly_recaps`) | Green/Gray/Red and the green streak use Shadow-only points. The title still shows the full total. |
| Mentors' weekly digest (`mentor_digests`) | Green/gray/red counts and "red week" flags use Shadow-only points |
| The Ultimate Shadow (`crown_ultimate`, `ultimate_cuts`, `src/lib/ultimate.ts`) | Win weeks **and the points tie-break** use Shadow-only points |
| Badges (`award_badges`, `badge_cohort_top`) | Green Week, Perfect Week and the other week-points badges, #1 in the cohort, and Mentor Material use Shadow-only points, for participants and for mentors who take part (migration 64) |
| App screens | The Ultimate page, the Ultimate cut popup, Journey's week colors and green streaks, and the run summary's green-week count use `shadowPoints()` |
| Unchanged | Punishments (they read goal colors only), lifetime points, solo points, and the leaderboard order (Tree bonuses do count there) |

### Every function that reads `total_points`, and its test

After migration 65, these are all the database functions that read `total_points`:

| Function | Reads it for | Shadow-only? | Test (`scripts/test-sql.mjs`) |
| --- | --- | --- | --- |
| `compute_week` | Writes the total (Shadow plus capped Tree) | n/a, it writes it | "Shadow Tree bonus points (capped at 25%, cycle rank unaffected)"; "row-level security on tree.bonus_points never hides anyone's bonus from scoring" |
| `refresh_cumulative` | Cycle rank (The Eclipse) | Yes | "Shadow Tree bonus points (capped at 25%, cycle rank unaffected)" |
| `refresh_cumulative` | Lifetime and solo points | No, by design | same test |
| `weekly_recaps` | Week color and green streak | Yes | "Tree bonuses: weekly recap color" |
| `weekly_recaps` | The title's "Last week: N points" | No, it shows the full total | same test |
| `mentor_digests` | Green/gray/red counts, "red week" flag | Yes (**new**) | "Tree bonuses: mentors' weekly digest colors (mentor_digests)" |
| `crown_ultimate` | Win weeks, tie-break | Yes | "Tree bonuses: Ultimate Shadow win weeks" |
| `ultimate_cuts` | Win weeks, tie-break | Yes | "Tree bonuses: Ultimate Shadow win weeks" |
| `award_badges` (changed by 64) | Week-points badges (Green Week, Perfect Week, streaks, Comeback Kid, ...) | Yes | "Tree bonuses: achievement badges" |
| `award_badges` (changed by 64) | Mentor Material ranking | Yes | "Tree bonuses: Mentor Material ranking (award_badges)" (**new**: covers a participating mentor) |
| `badge_cohort_top` (changed by 64) | #1 in the cohort | Yes | "Tree bonuses: achievement badges"; "Tree bonuses: #1 in the cohort with participating mentors (badge_cohort_top)" (**new**) |

The other functions migration 64 changed (`badge_eligible`, `award_badges_all`, `admin_badge_people`) don't read points. Each new test was checked to fail when its fix is removed.

Two things go slightly beyond the owner's list:

- **Ultimate tie-break.** Shadow-only points now also break ties in The Ultimate Shadow, not only decide win weeks, because it decides an Eclipse. Reverting is a one-line change.
- **Journey, run summary and mentor digest.** These use the same Green/Gray/Red rule as the recap, so they changed too.

## Apply steps, in order (approved Dec 11, 2026)

The project ref comes from `.env`, not from any file in either repo. Claude stops and reports after steps 5, 9 and 12.

**Shadow Tree (this repo): done Dec 11, 2026**

1. ✅ Checks passed. Rollback backup saved (refreshed after the mentor-badges merge: now 8 functions). Owner check: all definer, owned by `postgres`.
2. ✅ `tree_schema` applied.
3. ✅ `tree_logic` applied.
4. ✅ Seed loaded.
5. ✅ Counts 207 / 280 / 1,242 / 10, and the content fingerprints match the local seed. RLS is on for every Tree table. `get_advisors` shows nothing for the `tree` schema.

**In between: done Dec 11, 2026.** Shadow's mentor-badges branch was merged into `main` (`662df68`) after its four checks passed and its live functions were confirmed identical. This change was renumbered to 65 and retested on top of it.

**The Shadow Routine** (following its CLAUDE.md). Steps 6–9 done Dec 11, 2026: migration 65 applied at 04:11 UTC (the owner waived the cron window, as no users are live). It runs as one transaction, proven with a failing probe. Live functions match the expected md5 `5f9e4dcea57b943530cc61932b82d28e`. Every total, cycle rank and rank is unchanged. The Shadow commit waits on branch `claude/jolly-cannon-v5j2vp` for step 11.


6. Run `git pull --rebase origin main`, then apply `docs/shadow-change.diff` from this repo (`git apply`).
7. Run all four Shadow checks: `tsc`, `test:sql`, `test:bracket`, `build`. All must pass.
8. Save a snapshot of this week's `weekly_scores` totals. Re-check that the 8 live functions still match `docs/rollback/2026-12-11-shadow-functions.sql` (md5 `4b264d61e1d5d10814a44e841894c977`). Then apply the Shadow migration `20261211000065_tree_bonus_points.sql` with `apply_migration`, named `tree_bonus_points`. **This must come after step 2,** because Shadow's weekly score reads `tree.bonus_points`.
9. Check live:
   - `weekly_scores.tree_bonus_points` exists and is 0 everywhere;
   - the 8 patched functions are still `security definer` and owned by `postgres`;
   - running `refresh_current_week()` (what the app does when Home opens) changes nobody's `total_points` compared with the snapshot, apart from check-ins logged in between.

   **Stop and report.**
Steps 10–12 done Dec 11, 2026:
- HANDOFF and the session log were updated. The commit was brought onto `main`, the four checks passed, and it was pushed at 04:17 UTC. The new build was live at 04:18.
- The live API accepted the new column before the push.
- With the same sample data, the old build and the new live build show identical text on Today, Leaderboard, Journey and Ultimate. There were no console errors about `tree_bonus_points`.
- Live dry run of the weekly recap for the week of Nov 30 (rolled back): the new code produced the same 4 recaps word for word as the ones sent Dec 7.

10. Update Shadow's `HANDOFF.md` (new column, new migration, the Shadow-only points rule) and add a dated line to the session log in `docs/handoff-from-chats.md`.
11. Commit to `main` and push. Netlify deploys the screens in 1–2 minutes. This must come **after step 8**, because the screens now ask for `tree_bonus_points`.
12. Check the live app. Claude never signs in with test accounts, so Claude:
   - checks the live site loads and serves the new build;
   - re-checks the database.

   Then the owner looks at Home, the leaderboard, Journey and the Ultimate page. They should look exactly as before, since nobody has Tree bonuses yet.

   **Stop and report.**

**Later (owner, any time before Phase 3 needs it)**

13. In the Supabase dashboard, go to **Project Settings → Data API → Exposed schemas** and add `tree`.

**If something goes wrong:** undo in reverse order.

1. Revert the Shadow app commit.
2. Paste `docs/rollback/2026-12-11-shadow-functions.sql` into the SQL editor to restore the 8 functions.
3. Run `alter table public.weekly_scores drop column tree_bonus_points`.

Only after that can the `tree` schema be dropped, because Shadow's weekly score reads from it until step 2.

## The diff

The same as [`shadow-change.diff`](shadow-change.diff), against Shadow `main` at `662df68`.

```diff
diff --git a/scripts/test-sql.mjs b/scripts/test-sql.mjs
index 0d5a1f6..b2e9aaa 100644
--- a/scripts/test-sql.mjs
+++ b/scripts/test-sql.mjs
@@ -23,6 +23,16 @@ await db.exec(`
   create publication supabase_realtime;
   create schema cron;
   create function cron.schedule(a text, b text, c text) returns int language sql as $$ select 1 $$;
+  -- Shadow Tree's bonus table, as it is live (created by the Shadow Tree repo's migrations):
+  -- row-level security on, members read only their own rows
+  create schema tree;
+  grant usage on schema tree to anon, authenticated, service_role;
+  create table tree.bonus_points (id uuid primary key default gen_random_uuid(), user_id uuid not null,
+    awarded_on date not null, source_type text not null, source_id text not null, points int not null,
+    unique (source_type, source_id));
+  alter table tree.bonus_points enable row level security;
+  grant select on tree.bonus_points to authenticated;
+  create policy "own bonuses" on tree.bonus_points for select using (user_id = (select auth.uid()));
 `);
 
 const dir = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
@@ -1408,4 +1418,242 @@ const hdPun = await one(`insert into punishments (user_id, week_start_date, cate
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
+// --- Tree bonuses never count toward week colors, Ultimate wins or badges ----
+{
+  // Weekly recap color and green streak
+  const tz0 = (await one(`select timezone from profiles where id=$1`, [U1])).timezone;
+  await db.query(`update profiles set timezone='UTC' where id=$1`, [U1]);
+  const putWeek = (id, wk, total, tree) => db.query(`insert into weekly_scores (user_id, week_start_date, total_points, tree_bonus_points, band_per_category, finalized)
+    values ($1, $2, $3, $4, '{"gym":"green"}', true) on conflict (user_id, week_start_date)
+    do update set total_points = excluded.total_points, tree_bonus_points = excluded.tree_bonus_points, finalized = true`, [id, wk, total, tree]);
+  const recap = async () => (await one(`select title, body from notifications where user_id=$1 and type='weekly_recap' and dedupe_key='recap:2026-08-03'`, [U1]));
+  await db.query(`delete from notifications where user_id=$1 and type='weekly_recap'`, [U1]);  // earlier recap tests
+  await putWeek(U1, '2026-07-27', 900, 100);   // 800 Shadow points: not green
+  await putWeek(U1, '2026-08-03', 912, 0);     // green
+  await as(null, `select weekly_recaps('2026-08-10 10:00+00')`);
+  assert.match((await recap()).body, /^Green week\. /, 'a week green only thanks to Tree bonuses does not extend the streak');
+  await db.query(`delete from notifications where user_id=$1 and type='weekly_recap'`, [U1]);
+  await putWeek(U1, '2026-08-03', 900, 100);   // 800 Shadow points: gray, even though the total is 900
+  await as(null, `select weekly_recaps('2026-08-10 10:00+00')`);
+  const r2 = await recap();
+  assert.equal(r2.title, 'Last week: 900 points', 'the recap still shows the full total');
+  assert.match(r2.body, /^Gray week \(green is 840\+\)/, 'recap color uses Shadow-only points');
+  await db.query(`delete from notifications where user_id=$1 and type='weekly_recap'`, [U1]);
+  await db.query(`delete from weekly_scores where user_id=$1 and week_start_date in ('2026-07-27', '2026-08-03')`, [U1]);
+  await db.query(`update profiles set timezone=$2 where id=$1`, [U1, tz0]);
+  console.log('✓ Tree bonuses: weekly recap color');
+
+  // The Ultimate Shadow: a "win" needs 80% of 1,049 in Shadow points alone
+  const ps0 = await one(`select start_date, ultimate_winner, ultimate_winner_start from program_settings where id=1`);
+  const US2 = '2023-01-02';
+  await db.query(`update program_settings set start_date=$1 where id=1`, [US2]);
+  const f2 = (await db.query(`select id from profiles where mode='cohort' and role='participant' and status='active' order by id`)).rows.map((r) => r.id);
+  const [TREEY, STEADY] = f2;
+  for (let w = 0; w < 10; w++) for (const [i, id] of f2.entries()) {
+    // TREEY: 1,000 total but only 800 Shadow points; STEADY: 860 Shadow points; everyone else red
+    const [total, tree] = id === TREEY ? [1000, 200] : id === STEADY ? [860, 0] : [100 + i * 7, 0];
+    await db.query(`insert into weekly_scores (user_id, week_start_date, total_points, tree_bonus_points, finalized)
+      values ($1, $2::date + $3::int, $4, $5, true)`, [id, US2, 7 * w, total, tree]);
+  }
+  assert.equal((await one(`select crown_ultimate() w`)).w, STEADY, 'Tree bonuses never turn a week into an Ultimate win');
+  const cuts = (await db.query(`select cut_week, survivors from ultimate_cuts() order by cut_week`)).rows;
+  assert.deepEqual(cuts.at(-1).survivors, [STEADY]);
+  await db.query(`delete from weekly_scores where week_start_date between $1::date and $1::date + 63`, [US2]);
+  await db.query(`delete from notifications where dedupe_key = $1`, [`ultimate:${US2}`]);
+  await db.query(`update program_settings set start_date=$1, ultimate_winner=$2, ultimate_winner_start=$3 where id=1`,
+    [ps0.start_date, ps0.ultimate_winner, ps0.ultimate_winner_start]);
+  for (const id of [TREEY, STEADY]) await db.query(`select refresh_cumulative($1)`, [id]);
+  console.log('✓ Tree bonuses: Ultimate Shadow win weeks');
+
+  // Badges: Green Week, Perfect Week and #1 in the cohort use Shadow-only points
+  const BW = '2023-06-05';
+  const bdHas2 = async (id, k) => (await one(`select count(*)::int n from badge_awards a join badge_definitions d on d.id = a.badge_id
+    where a.user_id=$1 and d.key=$2 and a.period_key=$3`, [id, k, `week:${BW}`])).n;
+  await putWeek(B2, BW, 1049, 210);            // 839 Shadow points: neither green nor perfect
+  await as(null, `select award_badges($1, true)`, [B2]);
+  assert.equal(await bdHas2(B2, 'perfect_week'), 0, 'no Perfect Week from Tree bonuses');
+  assert.equal(await bdHas2(B2, 'green_week'), 0, 'no Green Week from Tree bonuses');
+  await putWeek(B2, BW, 1049, 0);
+  await as(null, `select award_badges($1, true)`, [B2]);
+  assert.equal(await bdHas2(B2, 'perfect_week'), 1);
+  assert.equal(await bdHas2(B2, 'green_week'), 1);
+  const mate = (await one(`select o.id from profiles o join profiles me on me.cohort_id = o.cohort_id
+    where me.id=$1 and o.id <> $1 and o.mode='cohort' and o.role='participant' order by o.id limit 1`, [B2])).id;
+  await putWeek(B2, BW, 900, 200);             // 700 Shadow points
+  await putWeek(mate, BW, 850, 0);             // 850 Shadow points
+  assert.equal((await one(`select badge_cohort_top($1, $2) t`, [B2, BW])).t, false, 'a Tree bonus cannot make you #1 in the cohort');
+  assert.equal((await one(`select badge_cohort_top($1, $2) t`, [mate, BW])).t, true);
+  await db.query(`delete from badge_awards where period_key=$1`, [`week:${BW}`]);
+  await db.query(`delete from weekly_scores where week_start_date=$1`, [BW]);
+  console.log('✓ Tree bonuses: achievement badges');
+}
+
+// --- Tree bonuses: mentors who take part (migration 64), Mentor Material, mentor digest ----
+{
+  // M2 takes part in their own journey and joins the badge test cohort for these checks
+  const m2Was = await one(`select cohort_id, mode, status, is_test, mentor_participates, timezone, is_mentor from profiles where id=$1`, [M2]);
+  await db.query(`update profiles set cohort_id=$2, mode='cohort', status='active', is_test=false, mentor_participates=true where id=$1`, [M2, bdCohort]);
+  assert.equal((await one(`select badge_eligible($1) e`, [M2])).e, true, 'M2 is a participating mentor');
+  const put = (id, wk, total, tree) => db.query(`insert into weekly_scores (user_id, week_start_date, total_points, tree_bonus_points, finalized)
+    values ($1, $2, $3, $4, true) on conflict (user_id, week_start_date)
+    do update set total_points = excluded.total_points, tree_bonus_points = excluded.tree_bonus_points, finalized = true`, [id, wk, total, tree]);
+
+  // badge_cohort_top: a participating mentor's Tree bonus can't make them #1 in the cohort
+  const MW = '2022-08-01';
+  await put(M2, MW, 900, 200);                 // 700 Shadow points
+  await put(B2, MW, 850, 0);                   // 850 Shadow points
+  assert.equal((await one(`select badge_cohort_top($1, $2) t`, [M2, MW])).t, false, 'a participating mentor\'s Tree bonus cannot make them #1');
+  assert.equal((await one(`select badge_cohort_top($1, $2) t`, [B2, MW])).t, true, 'and does not take #1 from a participant');
+  await put(M2, MW, 900, 0);                   // the same total without Tree: now M2 is #1
+  assert.equal((await one(`select badge_cohort_top($1, $2) t`, [M2, MW])).t, true);
+  assert.equal((await one(`select badge_cohort_top($1, $2) t`, [B2, MW])).t, false);
+  await db.query(`delete from weekly_scores where week_start_date=$1`, [MW]);
+  console.log('✓ Tree bonuses: #1 in the cohort with participating mentors (badge_cohort_top)');
+
+  // award_badges, Mentor Material: top 3 in the cohort over the program, on Shadow-only points
+  const psMM = await one(`select start_date, ultimate_winner, ultimate_winner_start from program_settings where id=1`);
+  const MS = '2022-01-03';
+  await db.query(`update program_settings set start_date=$1 where id=1`, [MS]);
+  const fill = async (treeB2, treeM2) => { for (let w = 0; w < 10; w++) {
+    const wk = new Date(Date.parse(MS) + w * 7 * 864e5).toISOString().slice(0, 10);
+    await put(B1, wk, 1000, 0); await put(B3, wk, 950, 0); await put(BT, wk, 900, 0);
+    await put(B2, wk, 1040, treeB2); await put(M2, wk, 1040, treeM2);   // 1,040 total; 740 Shadow points with 300 from Tree
+  } };
+  const mm = async (id) => (await one(`select count(*)::int n from badge_awards a join badge_definitions d on d.id = a.badge_id
+    where a.user_id=$1 and d.key='mentor_material' and a.period_key=$2`, [id, `cycle:${MS}`])).n;
+  await fill(300, 300);
+  for (const id of [B2, M2]) await as(null, `select award_badges($1, true, true)`, [id]);
+  assert.equal(await mm(B2), 0, 'Tree bonuses never earn Mentor Material');
+  assert.equal(await mm(M2), 0, 'not for a participating mentor either');
+  await fill(0, 0);                            // the same totals without Tree: both are top 2
+  for (const id of [B2, M2]) await as(null, `select award_badges($1, true, true)`, [id]);
+  assert.equal(await mm(B2), 1);
+  assert.equal(await mm(M2), 1, 'a participating mentor earns Mentor Material on Shadow points');
+  await db.query(`delete from badge_awards where user_id = any($1) and (period_key = $2 or period_key like 'week:2022-%')`, [[B2, M2], `cycle:${MS}`]);
+  await db.query(`delete from weekly_scores where week_start_date between $1::date and $1::date + 63`, [MS]);
+  await db.query(`update program_settings set start_date=$1, ultimate_winner=$2, ultimate_winner_start=$3 where id=1`,
+    [psMM.start_date, psMM.ultimate_winner, psMM.ultimate_winner_start]);
+  for (const id of [B1, B2, B3, BT, M2]) await db.query(`select refresh_cumulative($1)`, [id]);
+  console.log('✓ Tree bonuses: Mentor Material ranking (award_badges)');
+
+  // mentor_digests: a week green only thanks to Tree bonuses is gray in the mentors' digest
+  await db.query(`update profiles set cohort_id=$2, mode=$3, status=$4, is_test=$5, mentor_participates=$6 where id=$1`,
+    [M2, m2Was.cohort_id, m2Was.mode, m2Was.status, m2Was.is_test, m2Was.mentor_participates]);
+  const adWas = await one(`select timezone, is_mentor from profiles where id=$1`, [ADMIN]);
+  await db.query(`update profiles set timezone='UTC', is_mentor=true where id=$1`, [ADMIN]);
+  const DW = '2026-08-17';
+  const digestCounts = async () => {
+    await db.query(`delete from notifications where type='admin_digest'`);
+    await as(null, `select mentor_digests('2026-08-24 10:00+00')`);
+    const b = (await one(`select body from notifications where user_id=$1 and type='admin_digest'`, [ADMIN])).body;
+    const m = b.match(/^Last week: (\d+) green, (\d+) gray, (\d+) red\./);
+    return { green: +m[1], gray: +m[2], red: +m[3], body: b };
+  };
+  await put(U1, DW, 900, 200);                 // 900 total, 700 Shadow points: gray
+  const withTree = await digestCounts();
+  await put(U1, DW, 900, 0);                   // 900 Shadow points: green
+  const noTree = await digestCounts();
+  assert.equal(withTree.green, noTree.green - 1, 'the digest does not count a Tree-only green week as green');
+  assert.equal(withTree.gray, noTree.gray + 1, 'it counts it as gray, on Shadow-only points');
+  await put(U1, DW, 700, 200);                 // 500 Shadow points: red week
+  const redWeek = await digestCounts();
+  assert.equal(redWeek.red, noTree.red + 1, 'a week red on Shadow points is red in the digest');
+  await db.query(`delete from weekly_scores where user_id=$1 and week_start_date=$2`, [U1, DW]);
+  await db.query(`delete from notifications where type='admin_digest'`);
+  await db.query(`update profiles set timezone=$2, is_mentor=$3 where id=$1`, [ADMIN, adWas.timezone, adWas.is_mentor]);
+  console.log('✓ Tree bonuses: mentors\' weekly digest colors (mentor_digests)');
+}
+
+// --- Tree bonuses count for everyone, whoever triggers the scoring ------------
+// tree.bonus_points has row-level security (a member reads only their own rows).
+// The scoring functions must run as their owner (SECURITY DEFINER), or a member
+// opening the app would re-score everyone with only their own Tree bonus.
+{
+  const definers = ['compute_week(date)', 'refresh_current_week()', 'finalize_previous_week()', 'finalize_week(date)',
+    'submit_checkin(jsonb,boolean,jsonb)', 'weekly_recaps(timestamptz)', 'crown_ultimate()', 'ultimate_cuts()',
+    'award_badges(uuid,boolean,boolean)', 'badge_cohort_top(uuid,date)', 'refresh_cumulative(uuid)',
+    'mentor_digests(timestamptz)'];
+  for (const f of definers) {
+    assert.equal((await one(`select prosecdef d from pg_proc where oid = $1::regprocedure`, [`public.${f}`])).d, true, `${f} runs as its owner`);
+  }
+  // Two members, both with Tree bonuses this week
+  const wk = (await one(`select to_char(week_start(current_date), 'YYYY-MM-DD') w`)).w;
+  await as(null, `select compute_week($1::date)`, [wk]);
+  const pair = (await db.query(`select ws.user_id from weekly_scores ws join profiles p on p.id = ws.user_id
+    where ws.week_start_date = $1 and not ws.finalized and p.timezone = 'America/New_York'
+      and ws.total_category_points + ws.bonus_points >= 40
+    order by ws.user_id limit 2`, [wk])).rows.map((r) => r.user_id);
+  assert.equal(pair.length, 2, 'need two scored members in the same week');
+  const [MA, MB] = pair;
+  for (const [i, id] of pair.entries()) {
+    await db.query(`insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points) values ($1, $2::date + 1, 'workout', $3, 7)`, [id, wk, `rls-${i}`]);
+  }
+  // RLS is live in the stub: a member sees only their own bonus
+  assert.equal((await asUser(MA, `select count(*)::int n from tree.bonus_points`)).rows[0].n, 1);
+  // App path: Home, Leaderboard and Admin call refresh_current_week() as the signed-in member.
+  // Live Supabase grants execute on public functions to authenticated by default; mirror that here.
+  await db.exec(`grant execute on function refresh_current_week() to authenticated`);
+  await db.query(`delete from score_refresh`);
+  await asUser(MA, `select refresh_current_week()`);
+  const tb = async (id, w) => (await one(`select tree_bonus_points t from weekly_scores where user_id=$1 and week_start_date=$2`, [id, w])).t;
+  assert.equal(await tb(MA, wk), 7, "the caller's own bonus counts");
+  assert.equal(await tb(MB, wk), 7, "another member's bonus counts too when someone else triggers scoring");
+  // Same through a direct member call, and when member B triggers it
+  await db.query(`update weekly_scores set tree_bonus_points = 0 where week_start_date=$1 and user_id = any($2)`, [wk, pair]);
+  await db.query(`delete from score_refresh`);
+  await asUser(MB, `select refresh_current_week()`);
+  assert.equal(await tb(MA, wk), 7);
+  assert.equal(await tb(MB, wk), 7);
+  // Cron path: the Monday close-out (finalize_previous_week, run by pg_cron as the job owner)
+  const prev = (await one(`select to_char(week_start(current_date) - 7, 'YYYY-MM-DD') w`)).w;
+  for (const [i, id] of pair.entries()) {
+    await db.query(`insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points) values ($1, $2::date + 2, 'workout', $3, 3)`, [id, prev, `rls-prev-${i}`]);
+  }
+  await db.query(`update weekly_scores set finalized = false where week_start_date = $1`, [prev]);
+  await as(null, `select finalize_previous_week()`);
+  for (const id of pair) {
+    const r = await one(`select tree_bonus_points t, total_category_points + bonus_points s from weekly_scores where user_id=$1 and week_start_date=$2`, [id, prev]);
+    assert.equal(r.t, Math.min(3, Math.floor(0.25 * Number(r.s))), 'the Monday close-out counts every member\'s bonus');
+  }
+  await db.query(`delete from tree.bonus_points where source_id like 'rls-%'`);
+  console.log('✓ Tree bonuses: row-level security on tree.bonus_points never hides anyone\'s bonus from scoring');
+}
+
 console.log('\nAll SQL tests passed.');
diff --git a/scripts/test-ultimate.mjs b/scripts/test-ultimate.mjs
index d70b7f2..0d21a45 100644
--- a/scripts/test-ultimate.mjs
+++ b/scripts/test-ultimate.mjs
@@ -77,4 +77,17 @@ const duoRows = [
 b = buildBracket(duo, duoRows, START, dayAfterWeek(2));
 assert.equal(b.inTheRunning[0].person.id, 'steady');
 assert.equal(b.eliminated[0].person.id, 'spike');
+// Tree bonuses never count toward a win or the tie-break
+{
+  const two = [{ id: 'a', display_name: 'A', cohort_id: 'c', sex: null, rank_level: 1 }, { id: 'b', display_name: 'B', cohort_id: 'c', sex: null, rank_level: 1 }];
+  const rows2 = [
+    { user_id: 'a', week_start_date: weekStart(1), total_points: 1000, tree_bonus_points: 200 }, // 800 Shadow points
+    { user_id: 'b', week_start_date: weekStart(1), total_points: 850, tree_bonus_points: 0 },
+  ];
+  const b2 = buildBracket(two, rows2, START, dayAfterWeek(1));
+  assert.equal(b2.inTheRunning[0].person.id, 'b');
+  assert.equal(b2.inTheRunning[0].wins, 1);
+  assert.equal(b2.inTheRunning[1].wins, 0);
+  assert.equal(b2.inTheRunning[1].points, 800);
+}
 console.log('✓ Ultimate Shadow: individual bracket, cut schedule 100→1, wins over points, ties at the line, elimination weeks');
diff --git a/src/components/LoginPopups.tsx b/src/components/LoginPopups.tsx
index 8743941..053f88d 100644
--- a/src/components/LoginPopups.tsx
+++ b/src/components/LoginPopups.tsx
@@ -115,7 +115,7 @@ export default function LoginPopups() {
       if (start) {
         const [{ data: people }, { data: rows }] = await Promise.all([
           supabase.from('profiles').select('id,display_name,cohort_id,sex,rank_level,role,status').eq('mode', 'cohort'),
-          supabase.from('weekly_scores').select('user_id,week_start_date,total_points').gte('week_start_date', start),
+          supabase.from('weekly_scores').select('user_id,week_start_date,total_points,tree_bonus_points').gte('week_start_date', start),
         ]);
         const contenders = ((people ?? []) as (Contender & { role: string; status: string })[])
           .filter((p) => p.role === 'participant' && p.status === 'active');
diff --git a/src/components/RunSummary.tsx b/src/components/RunSummary.tsx
index cbe0197..14287d4 100644
--- a/src/components/RunSummary.tsx
+++ b/src/components/RunSummary.tsx
@@ -4,7 +4,7 @@ import { Link } from 'react-router-dom';
 import { useAuth } from '../lib/auth';
 import { supabase, friendlyError } from '../lib/supabase';
 import { addDays, formatDay, formatWeek, localDate, weekStart } from '../lib/dates';
-import { GREEN_WEEK } from '../lib/ultimate';
+import { GREEN_WEEK, shadowPoints } from '../lib/ultimate';
 import { isSoloAccount, planDef, runProgress, soloRank, type SoloPlan } from '../lib/solo';
 import { checkinDays, dayStreaks } from '../lib/streaks';
 import Emblem from './Emblem';
@@ -23,17 +23,17 @@ interface Stats { weeks: number; green: number; best: { week: string; total: num
 
 async function loadStats(uid: string, start: string, end: string): Promise<Stats> {
   const [{ data, error }, days] = await Promise.all([
-    supabase.from('weekly_scores').select('week_start_date,total_points,band_per_category')
+    supabase.from('weekly_scores').select('week_start_date,total_points,tree_bonus_points,band_per_category')
       .eq('user_id', uid).gte('week_start_date', weekStart(start)).lte('week_start_date', end),
     checkinDays(uid, start, end),
   ]);
   if (error) throw error;
-  const rows = (data ?? []).map((r) => ({ week: r.week_start_date as string, total: Number(r.total_points), bands: (r.band_per_category ?? {}) as Record<string, string> }));
+  const rows = (data ?? []).map((r) => ({ week: r.week_start_date as string, total: Number(r.total_points), shadow: shadowPoints(r), bands: (r.band_per_category ?? {}) as Record<string, string> }));
   const scored = rows.filter((r) => r.total > 0);
   const best = scored.reduce<Stats['best']>((b, r) => (!b || r.total > b.total ? { week: r.week, total: r.total } : b), null);
   return {
     weeks: scored.length,
-    green: rows.filter((r) => r.total >= GREEN_WEEK).length,
+    green: rows.filter((r) => r.shadow >= GREEN_WEEK).length,
     best,
     days: days.size,
     streak: dayStreaks(days, end).best,
diff --git a/src/lib/types.ts b/src/lib/types.ts
index 85a97bd..ba8537c 100644
--- a/src/lib/types.ts
+++ b/src/lib/types.ts
@@ -118,6 +118,8 @@ export interface WeeklyScore {
   total_category_points: number;
   bonus_points: number;
   total_points: number;
+  /** Shadow Tree bonus inside total_points (capped at 25%); never counts toward green weeks, wins, badges or the cycle rank */
+  tree_bonus_points: number;
   /** strict % of the full weekly target — drives punishments */
   band_per_category: Partial<Record<Category, Band>>;
   /** pace-adjusted — drives leaderboard dots / home colors */
diff --git a/src/lib/ultimate.ts b/src/lib/ultimate.ts
index aec1394..f98b0e5 100644
--- a/src/lib/ultimate.ts
+++ b/src/lib/ultimate.ts
@@ -16,7 +16,12 @@ export const CUT_WEEKS = [2, 4, 6, 7, 8, 9, 10];
 export const PROGRAM_WEEKS = 10;
 
 export interface Contender { id: string; display_name: string; cohort_id: string | null; sex: 'male' | 'female' | null; rank_level: number }
-export interface ContenderWeek { user_id: string; week_start_date: string; total_points: number | string }
+export interface ContenderWeek { user_id: string; week_start_date: string; total_points: number | string; tree_bonus_points?: number | string | null }
+
+/** Shadow-only points: the week's total minus Shadow Tree bonuses. Green weeks,
+ *  checkpoint wins and the bracket's tie-break never count Tree bonuses. */
+export const shadowPoints = (r: { total_points: number | string; tree_bonus_points?: number | string | null }) =>
+  Number(r.total_points) - Number(r.tree_bonus_points ?? 0);
 
 export interface Standing {
   person: Contender;
@@ -64,7 +69,7 @@ export function buildBracket(people: Contender[], rows: ContenderWeek[], start:
       const w = weekOf.get(r.week_start_date);
       if (!w) continue;
       const a = pts.get(r.user_id) ?? Array(PROGRAM_WEEKS + 1).fill(0);
-      a[w] = Number(r.total_points);
+      a[w] = shadowPoints(r);
       pts.set(r.user_id, a);
     }
   }
diff --git a/src/pages/Journey.tsx b/src/pages/Journey.tsx
index 6469630..e500671 100644
--- a/src/pages/Journey.tsx
+++ b/src/pages/Journey.tsx
@@ -3,7 +3,7 @@ import { useAuth } from '../lib/auth';
 import { supabase, friendlyError } from '../lib/supabase';
 import { addDays, formatDay, formatWeek, localDate, weekStart } from '../lib/dates';
 import { SCORED_CATEGORIES } from '../lib/goals';
-import { GREEN_WEEK, WEEK_MAX } from '../lib/ultimate';
+import { GREEN_WEEK, WEEK_MAX, shadowPoints } from '../lib/ultimate';
 import { planDef, soloOn, type SoloPlan } from '../lib/solo';
 import type { Band, WeeklyScore } from '../lib/types';
 import SoloRankCard from '../components/SoloRankCard';
@@ -14,17 +14,17 @@ import RunSummary from '../components/RunSummary';
 import BadgeCase from '../components/BadgeCase';
 import { BandDot, Empty, ErrorText, TopBar } from '../components/ui';
 
-type Week = Pick<WeeklyScore, 'week_start_date' | 'total_points' | 'band_per_category' | 'pace_band_per_category' | 'finalized'>;
+type Week = Pick<WeeklyScore, 'week_start_date' | 'total_points' | 'tree_bonus_points' | 'band_per_category' | 'pace_band_per_category' | 'finalized'>;
 interface Run { id: string; plan: SoloPlan; started_on: string; ended_on: string; points: number }
 
 const fmt = (n: number) => Math.round(n).toLocaleString();
 const CHART_WEEKS = 26;
-/** A week's color: green at 80%+, gray at 60%+, red below. */
+/** A week's color from Shadow-only points: green at 80%+, gray at 60%+, red below. */
 const weekBand = (total: number): Band => (total >= GREEN_WEEK ? 'green' : total >= 0.6 * WEEK_MAX ? 'gray' : 'red');
 
 /** Consecutive green weeks: finished weeks, plus this week once it's already green. */
 function greenStreaks(weeks: Week[], thisWeek: string) {
-  const byWeek = new Map(weeks.map((w) => [w.week_start_date, Number(w.total_points)]));
+  const byWeek = new Map(weeks.map((w) => [w.week_start_date, shadowPoints(w)]));
   const first = weeks[0]?.week_start_date;
   if (!first) return { cur: 0, best: 0 };
   let best = 0, run = 0;
@@ -51,7 +51,7 @@ export default function Journey() {
     (async () => {
       try {
         const [w, r, d] = await Promise.all([
-          supabase.from('weekly_scores').select('week_start_date,total_points,band_per_category,pace_band_per_category,finalized')
+          supabase.from('weekly_scores').select('week_start_date,total_points,tree_bonus_points,band_per_category,pace_band_per_category,finalized')
             .eq('user_id', profile.id).order('week_start_date'),
           supabase.from('solo_runs').select('id,plan,started_on,ended_on,points').eq('user_id', profile.id).order('ended_on', { ascending: false }),
           checkinDays(profile.id),
@@ -76,8 +76,8 @@ export default function Journey() {
     // The chart starts at your first week (up to six months back)
     const start = weeks[0] ? (weeks[0].week_start_date > addDays(thisWeek, -7 * (CHART_WEEKS - 1)) ? weeks[0].week_start_date : addDays(thisWeek, -7 * (CHART_WEEKS - 1))) : thisWeek;
     const byWeek = new Map(weeks.map((w) => [w.week_start_date, w]));
-    const chart: { week: string; total: number | null }[] = [];
-    for (let w = start; w <= thisWeek; w = addDays(w, 7)) chart.push({ week: w, total: byWeek.has(w) ? Number(byWeek.get(w)!.total_points) : null });
+    const chart: { week: string; total: number | null; shadow: number }[] = [];
+    for (let w = start; w <= thisWeek; w = addDays(w, 7)) chart.push({ week: w, total: byWeek.has(w) ? Number(byWeek.get(w)!.total_points) : null, shadow: byWeek.has(w) ? shadowPoints(byWeek.get(w)!) : 0 });
     return { scored: scored.length, best, chart, green: greenStreaks(weeks, thisWeek), days: dayStreaks(days, today) };
   }, [weeks, days, thisWeek, today]);
 
@@ -128,7 +128,7 @@ export default function Journey() {
           <div className="journey-chart" role="img" aria-label={`Your last ${stats.chart.length} weeks`}>
             {stats.chart.map((c) => (
               <span key={c.week} className="journey-col" title={`${formatWeek(c.week)}: ${c.total == null ? 'no score' : fmt(c.total)}`}>
-                <span className={`journey-bar ${c.total == null ? 'no-score' : `band-${weekBand(c.total)}`} ${c.week === thisWeek ? 'live' : ''}`}
+                <span className={`journey-bar ${c.total == null ? 'no-score' : `band-${weekBand(c.shadow)}`} ${c.week === thisWeek ? 'live' : ''}`}
                   style={{ height: `${c.total == null ? 4 : Math.max(4, Math.min(100, (c.total / WEEK_MAX) * 100))}%` }} />
               </span>
             ))}
diff --git a/src/pages/Ultimate.tsx b/src/pages/Ultimate.tsx
index 805f3c4..1e9be04 100644
--- a/src/pages/Ultimate.tsx
+++ b/src/pages/Ultimate.tsx
@@ -107,7 +107,7 @@ export default function Ultimate() {
       const start = (program?.start_date as string | null) ?? null;
       setProgramStart(start);
       const { data: rows } = start
-        ? await supabase.from('weekly_scores').select('user_id,week_start_date,total_points').gte('week_start_date', start)
+        ? await supabase.from('weekly_scores').select('user_id,week_start_date,total_points,tree_bonus_points').gte('week_start_date', start)
         : { data: [] };
       if (!live) return;
       // Everyone in a cohort competes; mentors don't
diff --git a/supabase/migrations/20261211000065_tree_bonus_points.sql b/supabase/migrations/20261211000065_tree_bonus_points.sql
new file mode 100644
index 0000000..0996303
--- /dev/null
+++ b/supabase/migrations/20261211000065_tree_bonus_points.sql
@@ -0,0 +1,129 @@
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
+-- * Shadow-only points (total_points - tree_bonus_points) still decide: the
+--   cycle rank (The Eclipse at 10,490), the weekly recap's Green/Gray/Red, the
+--   mentors' weekly digest (green/gray/red counts and "red week" flags), The
+--   Ultimate Shadow's win weeks and tie-break, and every achievement badge
+--   (including mentors who take part, migration 64).
+--   The app's Ultimate, Journey and run-summary screens do the same (shadowPoints()).
+-- * Lifetime and solo points may include Tree bonuses.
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
+-- (The live function has its comments stripped, so no pattern below spans a comment line.)
+select pg_temp.patch('public.compute_week(date)',
+$o$  ranked as (
+    select cat.*, coalesce(b.pts, 0) as bonus_pts,
+           cat.total_cat + coalesce(b.pts, 0) as total,$o$,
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
+           total_cat + bonus_pts + tree_pts as total,$n$);
+
+select pg_temp.patch('public.compute_week(date)',
+$o$           case when not cat.is_mentor then
+             rank() over (partition by cat.is_mentor order by cat.total_cat + coalesce(b.pts, 0) desc, cat.greens desc)
+           end as rnk
+      from cat left join bonus b on b.user_id = cat.user_id
+  )$o$,
+$n$           case when not is_mentor then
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
+
+-- 3. Weekly recap: the week's color and green streak use Shadow-only points
+select pg_temp.patch('public.weekly_recaps(timestamptz)',
+$o$    v_color := case when s.total_points >= v_green then 'Green'
+                    when s.total_points >= 0.6 * 1049 then 'Gray' else 'Red' end;$o$,
+$n$    v_color := case when s.total_points - s.tree_bonus_points >= v_green then 'Green'
+                    when s.total_points - s.tree_bonus_points >= 0.6 * 1049 then 'Gray' else 'Red' end;$n$);
+select pg_temp.patch('public.weekly_recaps(timestamptz)',
+$o$and finalized and total_points >= v_green) loop$o$,
+$n$and finalized and total_points - tree_bonus_points >= v_green) loop$n$);
+
+--    Mentors' weekly digest: green/gray/red counts and "red week" flags
+select pg_temp.patch('public.mentor_digests(timestamptz)',
+  'coalesce(ws.total_points, 0) as total,',
+  'coalesce(ws.total_points - ws.tree_bonus_points, 0) as total,');
+
+-- 4. The Ultimate Shadow: win weeks and the points tie-break use Shadow-only points
+--    (the same bracket in crown_ultimate(), ultimate_cuts() and src/lib/ultimate.ts)
+select pg_temp.patch('public.crown_ultimate()', 'ws.total_points >= 0.8 * 1049', '(ws.total_points - ws.tree_bonus_points) >= 0.8 * 1049');
+select pg_temp.patch('public.crown_ultimate()', 'coalesce(sum(ws.total_points), 0) as pts', 'coalesce(sum(ws.total_points - ws.tree_bonus_points), 0) as pts');
+select pg_temp.patch('public.ultimate_cuts()', 'ws.total_points >= 0.8 * 1049', '(ws.total_points - ws.tree_bonus_points) >= 0.8 * 1049');
+select pg_temp.patch('public.ultimate_cuts()', 'coalesce(sum(ws.total_points), 0) as pts', 'coalesce(sum(ws.total_points - ws.tree_bonus_points), 0) as pts');
+
+-- 5. Achievement badges: Shadow-only points
+--    #1 in the cohort that week
+select pg_temp.patch('public.badge_cohort_top(uuid,date)', 'me.total_points', '(me.total_points - me.tree_bonus_points)');
+select pg_temp.patch('public.badge_cohort_top(uuid,date)', 'max(o.total_points)', 'max(o.total_points - o.tree_bonus_points)');
+--    Green Week, Perfect Week (and every badge built on the week's points)
+select pg_temp.patch('public.award_badges(uuid,boolean,boolean)',
+  'select ws.week_start_date, ws.total_points, ws.category_scores,',
+  'select ws.week_start_date, ws.total_points - ws.tree_bonus_points, ws.category_scores,');
+--    Mentor Material: top 3 in the cohort over the program
+select pg_temp.patch('public.award_badges(uuid,boolean,boolean)',
+  'rank() over (order by sum(o.total_points) desc)',
+  'rank() over (order by sum(o.total_points - o.tree_bonus_points) desc)');
```
