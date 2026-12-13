# Morning summary (Dec 11, 2026)

Short version: the app is mostly built. Every main screen exists and is wired to the database, and the rules engine is tested. It has not been tried on an iPhone yet, and it can't reach the database until you do the two things under "Needs you".

## What works

- **Skill tree:** 207 skills by domain and ring. Tap a skill for its standards, requirements, unlocks and support links, and to set it as a goal.
- **Sign-in and onboarding:** same accounts as Shadow. You pick sex, track, mode, units, gear and schedule. A few yes/no questions per domain then claim your starting skills.
- **Weekly plan:** built by a rules engine (no AI). It covers split, sets per muscle, your goal path and deloads, and never prescribes a weight your gear can't load. The same engine runs on the server and in the app.
- **Workouts:**
  - "Start" fills in the planned sets; you log what you actually did.
  - A workout counts once it has one photo. A Shadow photo from the same day also counts.
  - Bonuses go to Shadow's weekly score.
- **Progression:** next week's targets go up or down from your logged sets and how hard they felt.
- **Skill videos:**
  - Filming rules are built in, with a 7-day limit and reused clips blocked.
  - Who checks a video depends on the ring: R0–R2 pass automatically, with 1 in 10 checked by a person. R3–R4 go to 3 peer approvals, R5 to a coach.
  - Rejected videos get one appeal.
- **Review tab:** peers and coaches watch videos and vote, giving a reason.
- **Me tab:** your rank, what's needed for the next rank, domain ranks, this week's bonus, weigh-ins and settings.
- **Engine:** self-reported benchmarks.
- **Tests:** 151 tests pass (engine and database), the app type-checks, and the web build loads.

## Decisions I made while you slept

These are D1–D26 in [`overnight-decisions.md`](overnight-decisions.md). The ones most worth a look:

- **D11:** R0–R2 videos pass on submit, with 10% audited, until the on-device pose check exists.
- **D12:** the peer vote thresholds.
- **D13:** coaches are a separate Tree list for now.
- **D22:** one workout bonus and one full-session bonus per day.

## Needs you

1. ~~**Expose the `tree` schema.**~~ Done Dec 11. Checked from outside: the skill map is public, private tables and functions refuse anyone not signed in.
2. **Create `app/.env`.** Copy `app/.env.example` and fill in the project URL and publishable key (Project Settings → API). Then run `cd app && npm ci && npx expo start` and open it in Expo Go on your iPhone.
3. **Decide on video storage.** Skill videos could fill the free plan's storage. Options: keep videos only until they're reviewed, or upgrade later. Nothing is stored until people use the app.
4. ~~**Name the coaches.**~~ Done Dec 13: Rael (keepingit_rael) is the only reviewer, as admin. Add more with a row in `tree.reviewers`.
5. **Review the Shadow sync proposal.** It lets a Tree workout tick off Shadow's workout too. It's in [`shadow-sync-proposal.md`](shadow-sync-proposal.md) and is not applied, because it changes Shadow's tables.
6. **Carried over:** turn on 2FA and leaked-password protection in Supabase. Shadow's leftover branch can be deleted.

## What's left (later phases)

- Trying it on a real iPhone (no iOS simulator in the cloud).
- Visual polish.
- On-device pose check for videos.
- Percentiles, share cards, Apple Health import.

## Live database

Done tonight. Everything stayed in the `tree` schema and Tree's own storage, and no Shadow table or function was touched.

- Migrations 3 (workouts, videos, reviews), 4 (two private storage buckets) and 5 (a small security fix) are applied.
- One seed row was corrected: Engine skill E4, Tier II is now "6.5 min unbroken". It had been read as 6 reps.
- The `generate-plan` Edge Function is deployed. Called without a login, it answers "not signed in", as it should.
- Security advisor: no Tree warnings left. Shadow's existing warnings are unchanged, including leaked-password protection, which you need to turn on.
- No one has a Tree account yet, so there's no data to check beyond that.

How the Edge Function was deployed: it went up as one bundled file, made with `npx esbuild supabase/functions/generate-plan/index.ts --bundle --format=esm --platform=neutral --external:npm:*`. Redeploy the same way, or run `supabase functions deploy generate-plan` from a computer.
