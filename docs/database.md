# Shadow Tree database

Everything lives in a `tree` schema inside the Shadow Supabase project. Shadow's own tables are untouched. Members sign in with the same accounts (`auth.users`).

## Tables

| Table | Holds | Who can read / write |
| --- | --- | --- |
| `skills`, `skill_edges`, `skill_standards`, `rank_rules` | The map and the rank ladder | Anyone reads. Only the seed loader writes. |
| `profiles` | Sex, track, mode, units, timezone, equipment, goal skills, when placement was done | Your own row. Placement is set only by `complete_placement()`. |
| `bodyweight_log` | Weigh-ins (kg) | Your own |
| `user_skill_state` | One row per skill you've claimed or passed: tier, how (placement, video, implied), last verified, last trained | You read yours. Written only by the app's functions. |
| `user_ranks` | Ranks earned, never removed | You read yours. Written only by the rank engine. |
| `skill_attempts` | Skill videos. Always start pending and are routed by ring (R0–R2 auto, R3–R4 peer, R5 coach). | You submit and read yours. Reviewers read only what's assigned to them. |
| `review_assignments`, `reviews` | Who reviews what, and their votes | Reviewers see their own. You see the reviews of your videos. |
| `workout_sessions`, `workout_sets`, `workout_photos` | Workouts, every set, and the one photo that makes a workout count | Your own |
| `plans` | Generated weeks | You read yours. Written by the generator. |
| `bonus_points` | Tree bonuses, one per source | You read yours. Written only by the app's functions. Shadow reads it for the weekly score (pending approval). |

Row-level security is on for every table.

## Functions

| Function | What it does |
| --- | --- |
| `my_skill_tree()` | Every skill with its status for the signed-in member: locked, available, claimed, passed or dimmed. Hides barbell skills in calisthenics-only mode. |
| `complete_placement(claims)` | Onboarding's last step. Claims skills (and their same-line ancestors) and marks placement done. |
| `approve_attempt(id, tier)` | Approves a video: passes the skill and its same-line ancestors, pays the unlock bonus once, re-checks rank. Service role only, for now. |
| `decline_attempt(id, status, reason)` | Re-record or reject, with a reason code |
| `evaluate_rank(user)` | Climbs the ladder as far as the member qualifies. Pays 50 per rank-up. |
| `my_rank()` | Current rank, with the name from the men's or women's ladder |

## Applying it live (not done yet)

1. Apply `supabase/migrations/20261211000001_tree_schema.sql`, then `20261211000002_tree_logic.sql`.
2. Run `supabase/seed/tree_seed.sql`. Rerun it whenever the spec changes.
3. In the Supabase dashboard, go to **Project Settings → Data API → Exposed schemas** and add `tree`, so the app can reach it.
4. Only after the owner approves it: the Shadow change in `docs/shadow-change-proposal.md`.

## Tests

`npm run test:sql` runs every migration and the seed in an in-memory Postgres (PGlite), then checks unlocking, implied passes, rust, both rank ladders, bonuses and row-level security.
