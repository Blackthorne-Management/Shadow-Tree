# Overnight decisions log (Dec 11, 2026)

Rael asked for an overnight build of Phases 3 onward with no stops: where the spec is silent, pick a sensible default, write it here and keep going. Each line says what was decided and how to change it. Nothing here is final; say the word and it changes.

## Ground rules I kept

- Live database changes stay inside the `tree` schema (plus two private storage buckets for Tree). No Shadow table or function was changed tonight.
- Nothing that costs money was turned on.
- The Shadow side of "a Tree workout marks Shadow's workout done" needs a change to Shadow's tables, so it is written up as a proposal, not applied (see D14).

## Decisions

| # | Area | Decision | Why / how to change |
| --- | --- | --- | --- |
| D1 | Code layout | Pure engine code (plate math, progression, generator, placement) lives in `engine/`, plain TypeScript with no dependencies. The app (`app/`) and the plan Edge Function both import the same files. | One rules engine, tested once, used in both places. |
| D2 | Ranges | Rep targets use a 2-rep range below the target (target 8 = range 6–8). Holds use 80–100% of the target. Load work uses fixed rep ranges per track: 5–8 strength, 8–12 aesthetics (Tsubasa, Momo). | The spec says "top of range" without giving the width. Change `REP_RANGE_WIDTH` / `HOLD_RANGE_FLOOR` in `engine/progression.ts`. |
| D3 | "Clearly more" | A logged set counts as clearly more than prescribed at +3 reps, +25% hold time, or +5% load at the same reps. | Spec gives no threshold. `engine/progression.ts`. |
| D4 | Stalls | "No progress" means the best set did not improve over 3 logged sessions of that exercise. The engine then suggests a support skill or the easier parent skill. | Spec: "No progress for 3 sessions". |
| D5 | Deload | Deload weeks halve the number of sets (rounded up) and keep the targets. Every 5th training week, or when 2+ exercises stall in one week. | Spec: "about 50% volume". |
| D6 | Below the bar | If a target weight is lighter than anything the equipment can load, the plan uses the lightest loadable weight and marks it "lightest you can load" (it never invents a weight). | Spec says round down; with nothing lower, this is the only honest option. |
| D7 | Lower-body jump | Lower-body barbell lifts go up 5 kg / 10 lb per step when loadable, otherwise the smallest jump. Upper body always the smallest jump. | Spec: "lower body up to 10 lb (5 kg)". |
| D8 | Sets per session | Working sets per session: 30 min = 10, 45 = 15, 60 = 20, 75 = 24. | Rough 2.5–3 min per set with rest. `engine/generator.ts`. |
| D9 | What the plan trains | For each line of the tree the plan trains the member's current skill (highest passed or claimed, not yet Mastered) for volume, plus 1–2 practice sets of the next available skill. Goal-path skills come first. | Spec says the generator "prioritizes their path"; it doesn't say how many skills per session. |
| D10 | Placement questions | Onboarding asks 3–4 yes/no questions per domain, starting mid-line and moving up or down (binary search over that domain's main line). A "yes" claims the skill at Tier I; the ancestors are claimed automatically. | Spec: "a few yes/no questions per domain, starting mid-line". The main lines are listed in `engine/placement.ts`. |
| D11 | R0–R2 video check | Until the on-device pose check is built (Phase 6), R0–R2 videos are approved when submitted ("automatic" route), and 10% are picked at random for a human audit. An audit "reject" removes the pass and the bonus. | Spec puts the pose check in Phase 6 but unlocks in Phase 4. The alternative is that no one can unlock anything until Phase 6. Change in `tree.submit_attempt`. |
| D12 | Peer review | R3–R4: 3 approvals decide. 2 "re-record" votes send it back; 2 "reject" votes reject it. Up to 5 peers are asked (users with a domain rank at that ring or higher in that domain). A coach's single vote decides. Rejected clips get one appeal, which goes to a coach. | Spec: "3 peer approvals ... or 1 coach". Vote thresholds for re-record and reject were not given. |
| D13 | Coaches | Tree has its own `tree.reviewers` list (coach or admin), managed by the owner. It is not read from Shadow's roles yet. | Keeps Shadow untouched; can be linked to Shadow's mentor list later. |
| D14 | Shadow check-in from Tree | Tree writes bonus points now (this already reaches Shadow's weekly score). Marking Shadow's daily workout done from a Tree photo needs a change to Shadow's `workouts` table, so it is written as a proposal in `docs/shadow-sync-proposal.md` and not applied. | CLAUDE.md: never alter Shadow's tables without approval. |
| D15 | Shadow photos in Tree | A Shadow workout with a photo on the same local date counts as the photo for that day's Tree session (read-only lookup of Shadow's `workouts`). | Spec: "one photo, taken in either app". Read-only, so no Shadow change. |
| D16 | Engine benchmarks | Reported in the app (self-report), +5 bonus, at most 2 per week, and only counted once that day's session has its photo. A reported Engine benchmark passes the E skill (Engine is self-reported by design, capped at 2 skills per rank requirement). | Spec section on Engine. |
| D17 | Storage | Two private buckets: `tree-videos` (50 MB per file, video only) and `tree-photos` (10 MB, images). Each member can only read and write their own folder; reviewers read videos routed to them through signed links made by the server. | Video storage is the main cost risk on the free plan. Nothing is uploaded until people use the app. Rael should decide on video storage before launch (see the morning summary). |
| D18 | Units in the database | Loads are stored in kg; the app converts for lb users and plate math runs in the member's units. | One unit in the database keeps comparisons simple. |
| D19 | Cardio target | 150 min moderate or 75 min vigorous a week (1 vigorous minute = 2 moderate), shown as one progress bar. | Spec default. |
| D20 | Plan generation | The plan is built by an Edge Function (`generate-plan`) when the member asks for it and once a week. The same engine also runs in the app if the function is unreachable, so the app always works. | Spec: rules engine in an Edge Function. |
| D21 | App platform for checking | The app is checked as a web build in a headless browser here (no iOS simulator in the cloud). iOS-only pieces (camera) are written but untested on a device. | No Mac in a cloud session. |
| D22 | Daily bonuses | At most one workout bonus (+5) and one full-session bonus (+5) per member per local day, however many Tree sessions they log. | Stops points farming with several short sessions; mirrors Shadow's one check-in per day. Keyed `user:date` in `tree.bonus_points`. |
| D23 | App navigation | Four tabs: Tree, Train, Review, Me. Filming, a workout in progress, activity logging and settings open as full screens on top. | Spec lists the screens, not the navigation. |
| D24 | Starting a workout | "Start" copies the week's planned session into the workout with every set pre-filled as prescribed; the member edits what they actually did. "As planned" fills a set in one tap. | Fastest honest logging. |
| D25 | Plan source | The app asks the Edge Function first; if it's unreachable it builds the same plan on the phone and saves it. | Same engine code in both places (D1, D20). |
| D26 | Video length | Skill videos are limited to 90 seconds and must be recorded within the last 7 days (the app checks the clip's date). | Spec's 7-day rule; 90 s keeps files under the 50 MB bucket limit. |

## D27. Tree wears the member's Shadow theme (Dec 13, 2026, owner OK)
- Same 10 themes as Shadow (Washi default), same palettes, Inter Tight font, same scene art (copied from Shadow's repo), Shadow-style cards, buttons, chips and tab bar.
- The theme is read from Shadow's `profiles.theme` through `tree.my_shadow_theme()` (read-only, migration 6, live). It's changed in Shadow only (Me > Theme); Tree shows the name on its Me screen.
- Skill-state colours come from each theme (passed = ink, claimed = gold, available = jade, rusty = amber, locked = stone). See `docs/theme-preview.png`.

## D28. Placement as picture ladders (Dec 14, 2026, owner's pick)
- One screen per body area (Push, Pull, Legs and glutes, Core and arms, Handstand, Flexibility and mobility, Barbell if hybrid, Cardio). Each placement line is a ladder, easiest first; tap the hardest you can do. Unanswered counts as "not yet".
- The tree does the guessing (`engine/ladders.ts`): a skill whose required prerequisites can't be true given earlier answers can't be picked ("this line starts after…"), and a pick raises other lines to its required (non either/or) ancestors ("at least…").
- Tapping a skill shows its demo clip and pass standard.

## D29. The tree is one map (Dec 14, 2026, owner's pick: rings outward)
- No category tabs. R0 in the middle, R5 outside; each area is a slice sized by its skill count; skills sit under their prerequisites. Drag, pinch, or the +, −, middle and whole-map buttons. Opens zoomed in on the skills you can train next.
- Lines: required (thin), mastered first (thick), across areas (dashed, faint). Optional support links are left off the map and shown on each skill's page.

## D30. Workouts are walked through step by step (Dec 14, 2026)
- Start opens one exercise at a time: demo clip, target, the current set, effort tap, rest timer (the plan's rest time, 90 s if none), then the next exercise, then the photo and finish. "See the whole workout" shows the old one-page list; finished workouts open in the list.
- Train shows today's workout as one card with Start; the rest of the week as compact rows.

## D31. Demo clips and setup photos are made by the owner
- File names are listed in `app/assets/demos/README.md` (193 clips, ★ = placement) and `app/assets/setup/README.md` (13 photos). `app/scripts/media-index.js` runs on every app start and lists the files that exist; missing ones show a plain tile.

## D32. Tree screen redesign (Focus, Domains, Atlas)
- Focus (default): centers on the member's start skill (goal path first, else the highest-ring skill they can train next), showing 1 step back and 1–2 forward, same area only. Tap re-centers with an animation; back arrow and a short trail.
- Domains: one area at a time, growing upward by ring. Other-area needs show as amber chips that jump to that skill.
- Atlas: the full radial map, names only when zoomed in, other-area lines only for the selected skill.
- Hexagon nodes; the tree canvas stays dark in every theme. Passed skills show placeholder emblems (seedling/sapling/tree for men, bud/blossom/bloom for women) until real emblem art exists (open spec decision).
- No placement → "Find your starting point" screen, then placement, then Focus with a "Start here" tag.
- Skill page: demo is a 9:16 card at about 42% width beside the standards so the record button stays above the fold. Clips should be vertical.

## D33. The tree is a star map (owner's direction, Dec 2026)
- The whole Tree tab (header, view switch, tab bar while on Tree) and the skill page sit on a night sky in every theme; the member's accent is kept, lifted if too dark on navy. Text passes WCAG AA on the sky.
- Atlas is renamed Seiza (星座): the whole sky, 11 constellations, small spaced-cap names that brighten when zoomed, rings as faint altitude circles.
- Stars: locked = dim dot (name only when focused, next to the selected star, or zoomed in); available = halo that breathes; claimed = hollow star + verify dot; passed = hexagon frame with the tier emblem; Tier III = plus a 4-point flare; goal = accent ring; size grows with the ring.
- Lines ~1px soft white, brighter once the earlier star is yours; double for "mastered first"; chevron for direction; goal path glows in the accent; support links dotted, selected star only; no lines across areas.
- Motion: tapping re-centers and draws the star's lines out (~400 ms). A skill passed since the last visit ignites, draws its lines, then shows the "Your constellation" card (text share for now; an image needs two free add-ons, not added). Twinkle and pulses stop with Reduce Motion.
- Halos use one pre-rendered glow image (assets/sky/glow.png), no live blur.
- Focus starts on a skill that continues a chain in its own area, then the highest ring.
