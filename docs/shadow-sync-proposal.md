# Proposal: a Tree workout marks Shadow's workout done (not applied)

Status: **proposal only.** It changes Shadow tables, so it needs Rael's OK (CLAUDE.md). Nothing here is live.

## What works today without it

- Tree bonuses already reach Shadow's weekly score through `tree.bonus_points` (Shadow migration 65, live).
- A Shadow workout photo already counts as the photo for that day's Tree session (Tree reads `public.workouts`, read-only).

## What's missing

A member who trains in Tree and takes the photo there still has to check in on Shadow separately. Shadow's check-in (`public.submit_checkin`) writes `public.workouts` rows with a photo in Shadow's private `proofs` bucket.

## Proposed change (Shadow migration 66)

1. Add to `public.workouts`:
   - `source text not null default 'shadow' check (source in ('shadow','tree'))`
   - `tree_session_id uuid unique` (one Shadow workout per Tree session, so it can never double count)
2. A new function `public.tree_record_workout(p_session uuid)`, security definer, owned by postgres, granted to nobody. It is called only from `tree.settle_session` once a Tree session counts. It:
   - reads the Tree session (owner, local date, minutes, photo path);
   - skips sessions under 30 minutes (Shadow's minimum) and dates where the member already has 6 workouts;
   - inserts one `public.workouts` row: `workout_type` from the Tree session label, `status 'approved'`, `media_path` pointing at the Tree photo, `source 'tree'`;
   - does nothing if the row already exists (`on conflict (tree_session_id) do nothing`).
3. Shadow's photo viewer (mentor review, admin Workouts) learns to sign Tree photo paths from the `tree-photos` bucket when `source = 'tree'`.
4. The daily entry: decide whether a Tree workout alone completes Shadow's daily check-in, or only fills the workout part. **This is Rael's call** (it changes how Shadow scores a day).

## Also proposed, later

- A cohort feed post when a member ranks up in Tree (needs a Shadow feed insert; same approval).
- Linking Tree coaches (`tree.reviewers`) to Shadow's mentor and admin roles instead of a separate list.

## Rollback

Drop the function, drop the two columns (only after deleting `source = 'tree'` rows if wanted), revert the viewer change.
