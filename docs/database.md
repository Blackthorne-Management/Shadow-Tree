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
| `plans` | Generated weeks | Your own |
| `engine_reports` | Self-reported Engine benchmarks (E skills) | You read yours. Written by `report_benchmark()`. |
| `reviewers` | Coaches and admins for video review | Managed by the owner in the dashboard |
| `bonus_points` | Tree bonuses, one per source | You read yours. Written only by the app's functions. Shadow reads it for the weekly score (capped at 25%). |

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

| `submit_attempt(...)` | Sends a skill video: checks the 7-day rule, the weigh-in for loaded skills and reused clips, then routes it (R0–R2 automatic with a 10% audit, R3–R4 peers, R5 coach). |
| `cast_review(id, vote, reason)` | A peer or coach vote. 3 peer approvals pass it; 2 re-records or 2 rejects send it back. A coach decides alone. |
| `appeal_attempt(id)`, `revoke_attempt(id, reason)` | One appeal to a coach; a coach can take a pass back. |
| `review_queue()` | The videos waiting for the signed-in reviewer |
| `finish_session(id)`, `sync_my_sessions()` | Settle workouts: a session counts once it has a photo (Tree or Shadow, same day) and pays the daily bonuses. |
| `report_benchmark(skill, value)` | Logs an Engine benchmark (+5, at most 2 a week) |
| `my_overview()` | Rank, next-rank checks, domain ranks and this week's bonus for the Me tab |

Storage: two private buckets, `tree-videos` and `tree-photos`. Each member uses their own folder.

## Applying it live

Migrations 1–2 and the seed went live on Dec 11, 2026 with Shadow migration 65 (steps in [`shadow-change-proposal.md`](shadow-change-proposal.md)). Migrations 3–4 are applied with the Supabase connector in order, then the seed is re-run (it is safe to run again).

## Tests

`npm run test:sql` runs every migration and the seed in an in-memory Postgres (PGlite), then checks unlocking, implied passes, rust, both rank ladders, bonuses and row-level security.
