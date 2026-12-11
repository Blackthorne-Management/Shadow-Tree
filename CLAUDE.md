# CLAUDE.md: Shadow Tree

- This is the Shadow Tree repo. Never build Shadow Tree code in `Blackthorne-Management/The-Shadow-Routine`.
- The owner (Rael) isn't a developer. Explain in plain language and end each task with a short recap.
- Work in phases from `docs/shadow-tree-spec.md`. Stop after each phase and wait for the owner's OK.
- Ask before any decision the spec leaves open. Ask before anything that costs money.
- The spec is the source of truth for skills. Change the spec, then run `npm run seed`. Never hand-edit `seed/*.json` except `seed/source/inferred-fields.json`.
- Before committing, run `npm run check`; it must pass.
- The backend is the existing Shadow Supabase project (its ref is in `.env`, see `.env.example`), in a separate `tree` schema. Never alter Shadow's existing tables without approval.
- Never commit secrets, keys or the Supabase project ref. They go in `.env` (gitignored); `.env.example` lists the names with placeholder values.

## Decisions so far (Dec 2026)

- R1 skills with no prerequisites are allowed as starting points; the validator warns but doesn't fail.
- Database: a separate `tree` schema in the Shadow project.
- Women's load defaults (X, G and A only): 62.5% of men's for upper body, 80% for lower body and glutes, rounded to 2.5% BW, marked `default_tune_later`. Farmer carry, kettlebell swing and weighted pistol count as lower body; Turkish get-up as upper.
- Deadlift flexibility gates stay as written in the spec for now.
- Tier II is the midpoint between Pass and Mastered, using Mastered's format, rounded toward easier. Where there's no clean midpoint, it's flagged for a hand-filled value.
- Camera angle and equipment are inferred and marked for review.
- Points: Tree writes `tree.bonus_points` (unique per source type and source ID). Shadow's weekly score would add it, capped at 25%. That Shadow change is in `docs/shadow-change-proposal.md` and **waits for the owner's approval**; never edit the Shadow repo without it.
- Tier II values hand-filled in `seed/source/inferred-fields.json` are proposals until the owner OKs them.

## Phase 2 choices made where the spec was silent (flagged to the owner)

- Rust dims only Mastered (Tier III) skills, per the gate rules. Logging a set of the skill counts as training it.
- Implied passes cover same-domain ancestors only, at Tier III where the edge is a mastery gate. They earn no unlock bonus.
- The unlock bonus is paid once per skill, on its first approved video.
- Ranks climb one at a time and are never taken away. Ring slots are distinct skills; a higher-ring skill may fill a lower slot. The 40% balance and the Engine cap of 2 are applied per requirement.
- Placement claims open training (and filming) of the next skills.

## Database

- Migrations are in `supabase/migrations/`; the map loads from `supabase/seed/tree_seed.sql` (generated).
- SQL tests are in `tests/sql/` (PGlite). See `docs/database.md`.
