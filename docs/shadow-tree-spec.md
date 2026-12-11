# Shadow Tree: Skill Map and Build Guide

Dec 10, 2026 · @Rael Rodriguez

## Summary

Shadow Tree (working name) is a separate movement app with 207 skills across 11 domains, 6 rings, and a 10-step tree-themed rank ladder. It shares one Supabase backend and login with The Shadow Routine PWA, so every verified skill video and logged workout posts to Shadow automatically as proof plus bonus points.

Key decisions in this draft:

- **Map first.** Section 3 is the editable skill map: every node has an ID, ring, prerequisites, and a video pass standard. Edit it here before anything gets built.
- **No video, no progression.** A skill unlock only counts when a recorded video is approved. Workouts need one photo, taken in either app, and Engine (cardio) benchmarks are self-reported. Onboarding placement is a claim until verified.
- **Ranks are earned by crossing rings, with balance rules,** so nobody ranks up on push-ups alone. Names are tree-themed (Seed to World Tree) and separate from Shadow's consistency ranks.
- **Workouts follow the evidence:** split choice barely matters when weekly volume is matched, so the generator picks the split from your days per week and protects skill practice frequency.
- **One backend, two front ends.** Separate app experience, shared auth and database, so sync is a database event, not an API integration.

Note on terms: "cross-training" means mixing modalities (running, swimming, rowing). What you described, big multi-joint lifts, is "compound lifts." The map has a Compound Strength domain plus a small athletic/conditioning set, so both are covered.

## Map design

The map is a directed graph: domains are the branches, rings are the difficulty bands, and arrows are prerequisites. Progressions follow the standard calisthenics references (Overcoming Gravity levels and the r/bodyweightfitness progression charts), with flexibility, mobility, and compound lifts added as first-class branches.

### Domains (branches)

| Code | Domain | Signature goal |
| --- | --- | --- |
| P | Push (horizontal + planche) | Full planche |
| H | Handstand + vertical push | Freestanding HSPU, one-arm handstand |
| V | Vertical pull + muscle-up | One-arm pull-up, ring muscle-up |
| L | Horizontal pull + levers | Front lever, back lever, human flag |
| C | Core + compression | V-sit, manna |
| G | Legs + glutes | Pistol, nordic curl, heavy weighted Bulgarian split squat |
| A | Arms + shoulders | Weighted chin-up, big curls and lateral raises |
| F | Flexibility | Front split, middle split, stand-to-bridge |
| M | Mobility | German hang, skin the cat, deep squat |
| X | Compound strength + athletic | 2x BW squat, 2.5x BW deadlift |
| E | Engine (cardio), self-reported | Sub-20 5k, sub-7:00 2k row |

### Rings (difficulty bands)

| Ring | Name | Typical person |
| --- | --- | --- |
| R0 | Roots | First weeks of training or returning |
| R1 | Foundation | Solid basics: push-ups, first pull-up |
| R2 | Intermediate | Dips, pistols, wall handstand, tuck levers |
| R3 | Advanced | Muscle-up, wall HSPU, freestanding handstand |
| R4 | Elite | Straddle levers, press handstand, full front split |
| R5 | Legend | Full planche, one-arm pull-up, full middle split |

### Tiers inside each node

Every node has three tiers, like Kinetic's per-skill badges. **Tier I (Pass)** is the video standard that unlocks children. **Tier II (Solid)** is the midpoint, computed automatically. **Tier III (Mastered)** is the standard in the table; some arrows require it.

### Gate rules

- **Hard gate:** child unlocks when every listed prerequisite is at Tier I. Written as an ID, e.g. `V4`.
- **Mastery gate:** prerequisite must be at Tier III. Written with (III), e.g. `V5(III)`. Used where safety or readiness matters (muscle-up, planche, one-arm work).
- **Cross-links:** prerequisites from other domains, e.g. pistol needs ankle mobility `M3`. These are what make it a web instead of nine ladders.
- **Implied passes:** passing a node auto-passes its ancestors on the same line. A video of 15 push-ups clears wall and incline push-ups too. This removes busywork videos.
- **Rust, not loss:** a Mastered node not trained or re-verified in 90 days dims. It never drops tiers, but dimmed nodes don't count toward the next rank-up until re-verified.

## Skill map

The map below is the full first draft: every node, its ring, what unlocks it, and the video standard to pass and to master. Edit any cell directly; numbers are coaching defaults, not research norms, so tune them as you test.

How to read a row: **Requires** lists prerequisite IDs. A bare ID means Tier I is enough; (III) means the prerequisite must be Mastered. IDs from other domains are cross-links. Holds are clean seconds in position; reps are full range with no kipping unless stated. BW = bodyweight.

### P: Push (horizontal, dips, planche)

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| P1 | Wall push-up | R0 | none | 10 reps | 3x20 |
| P2 | Incline push-up (bench) | R0 | P1 | 8 reps | 3x15 |
| P3 | Knee push-up | R0 | P1 | 8 reps | 3x15 |
| P4 | Push-up | R1 | P2 or P3 | 5 reps, chest to fist height, body straight | 3x15 |
| P5 | Diamond push-up | R1 | P4 | 5 reps | 3x12 |
| P6 | Decline push-up (feet on bench) | R1 | P4 | 5 reps | 3x15 |
| P7 | Parallel bar support hold | R1 | P4 | 30s, elbows locked, shoulders down | 60s |
| P8 | Parallel bar dip | R2 | P7 | 3 reps, shoulder below elbow | 3x10 |
| P9 | Archer push-up | R2 | P5 | 3 per side | 3x8 per side |
| P10 | Ring push-up (rings turned out at top) | R2 | P4, P7 | 5 reps | 3x12 |
| P11 | Ring support hold (rings turned out) | R2 | P7 | 20s | 60s |
| P12 | Ring dip | R3 | P8(III), P11, M14 | 3 reps | 3x8 |
| P13 | One-arm push-up | R3 | P9(III) | 1 per side | 3x5 per side |
| P14 | Planche lean | R1 | P4, M1 | 15s, shoulders 10 cm past hands | 3x30s, shoulders 20 cm past hands |
| P15 | Pseudo-planche push-up | R2 | P14, P5 | 5 reps | 3x10 |
| P16 | Frog stand (crow) | R1 | M1 | 10s | 30s |
| P17 | Straight-arm frog stand | R2 | P16, P14 | 10s | 30s |
| P18 | Tuck planche | R3 | P17, P15(III), P8(III) | 5s, hips at shoulder height | 3x15s |
| P19 | Advanced tuck planche | R4 | P18(III) | 5s, flat back | 3x12s |
| P20 | Tuck planche push-up | R4 | P19 | 1 rep | 3x5 |
| P21 | Straddle planche | R5 | P19(III), F6 | 3s | 3x8s |
| P22 | Full planche | R5 | P21(III) | 3s | 3x8s |

### H: Handstand and vertical push

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| H1 | Pike push-up | R1 | P4 | 3 reps, head to hand level | 3x12 |
| H2 | Wall walk / wall plank | R1 | P4, M1 | 2 walks, hands within 45 cm of wall, 20s hold | 60s hold |
| H3 | Elevated pike push-up (feet on box) | R2 | H1(III) | 3 reps | 3x10 |
| H4 | Back-to-wall handstand (kick-up) | R2 | H2 | 20s | 60s |
| H5 | Chest-to-wall handstand | R2 | H2, M4 | 30s, straight line | 60s |
| H6 | Wall HSPU negative | R2 | H3, H5 | 3 lowers of 5s to head | 3x5 lowers |
| H7 | Wall handstand push-up | R3 | H6 | 1 rep, head to floor | 3x8 |
| H8 | Deficit wall HSPU (parallettes) | R4 | H7(III) | 1 rep | 3x6 |
| H9 | Freestanding handstand | R3 | H5(III), H4 | 10s | 60s |
| H10 | Handstand walk | R3 | H9 | 5 m | 20 m |
| H11 | Press to handstand (tuck or straddle) | R4 | H9(III), C17, F6 | 1 rep | 3x3 |
| H12 | Freestanding handstand push-up | R5 | H8, H9(III) | 1 rep | 3x5 |
| H13 | One-arm handstand | R5 | H9(III) | 3s per side | 10s per side |

Kinetic placed you at Pike Push-up as "Intermediate I." This map puts pike push-up in R1, because it comes before every wall handstand. Your rank won't look lower in practice: the rank ladder (Section 4) counts rings across domains, not one skill.

### V: Vertical pull and muscle-up

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| V1 | Dead hang | R0 | none | 30s | 60s |
| V2 | Scapular pull (active hang) | R0 | V1 | 5 reps | 3x10 |
| V3 | Pull-up negative | R1 | V2 | 3 lowers of 5s | 3x5 lowers |
| V4 | Pull-up (overhand) | R1 | V3 | 1 rep, dead hang to chin over bar | 3x10 |
| V5 | Chin-up (underhand) | R1 | V3 | 1 rep | 3x10 |
| V6 | Chest-to-bar pull-up | R2 | V4(III) | 3 reps | 3x8 |
| V7 | L-sit pull-up | R3 | V4(III), C6 | 3 reps | 3x8 |
| V8 | Archer pull-up | R3 | V6 | 1 per side | 3x5 per side |
| V9 | Typewriter pull-up | R4 | V8 | 3 reps (side to side) | 3x5 |
| V10 | One-arm chin-up negative | R4 | V8(III), X15 | 3 lowers of 5s per side | 3x3 lowers per side |
| V11 | One-arm pull-up | R5 | V10(III) | 1 per side | 3x2 per side |
| V12 | Straight bar dip | R2 | P8 | 3 reps | 3x10 |
| V13 | Explosive pull-up (bar to lower chest) | R2 | V6 | 3 reps | 3x5 |
| V14 | Muscle-up negative / transition drill | R2 | V12, V13 | 3 slow negatives | 3x5 |
| V15 | Strict bar muscle-up | R3 | V14, V6(III), P8(III) | 1 rep, no kip | 3x5 |
| V16 | False grip hang (rings) | R2 | V4 | 15s | 3x30s |
| V17 | Ring muscle-up | R4 | V15, V16, P12 | 1 rep | 3x5 |
| V18 | Strict L-sit muscle-up | R5 | V17(III), C6(III) | 1 rep | 3x3 |
| V19 | Wide-grip pull-up (lat width) | R2 | V4(III) | 3 reps, hands 1.5x shoulder width | 3x8 |

### L: Horizontal pull and levers

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| L1 | Australian (inverted) row | R0 | none | 8 reps | 3x15 |
| L2 | Ring row, feet elevated | R1 | L1(III) | 5 reps | 3x12 |
| L3 | Archer ring row | R2 | L2(III) | 3 per side | 3x8 per side |
| L4 | Tuck front lever | R2 | V4, C1 | 5s | 3x15s |
| L5 | Advanced tuck front lever | R3 | L4(III) | 5s, flat back | 3x12s |
| L6 | Advanced tuck front lever row | R3 | L5 | 3 reps | 3x8 |
| L7 | One-leg front lever | R4 | L5(III) | 5s | 3x10s |
| L8 | Straddle front lever | R4 | L7 | 3s | 3x10s |
| L9 | Full front lever | R5 | L8(III) | 3s | 3x8s |
| L10 | Tuck back lever | R2 | M6, V4 | 5s | 3x15s |
| L11 | Advanced tuck back lever | R3 | L10(III) | 5s | 3x12s |
| L12 | Straddle back lever | R3 | L11 | 5s | 3x10s |
| L13 | Full back lever | R4 | L12(III) | 3s | 3x10s |
| L14 | Tuck human flag | R3 | V6, H3, C3(III) | 5s per side | 3x10s |
| L15 | Straddle human flag | R4 | L14(III) | 3s per side | 10s per side |
| L16 | Full human flag | R5 | L15(III) | 3s per side | 3x8s |
| L17 | One-arm dumbbell row (WC) | R1 | L1 | 10 per side at 20% BW | 3x12 per side at 35% BW |
| L18 | Weighted inverted row, vest (WC) | R3 | L2(III) | 8 reps at +15% BW | 3x10 at +15% BW |

### C: Core and compression

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| C1 | Hollow body hold | R0 | none | 20s, lower back on floor | 60s |
| C2 | Arch (superman) hold | R0 | none | 20s | 60s |
| C3 | Side plank | R0 | none | 30s per side | 60s per side |
| C4 | Hanging knee raise | R1 | V1 | 5 reps | 3x12 |
| C5 | Tuck L-sit (floor or parallettes) | R1 | P7 | 10s | 3x20s |
| C6 | L-sit | R2 | C5(III), F2 | 10s | 3x20s |
| C7 | Hanging leg raise (straight legs to 90°) | R2 | C4(III) | 5 reps | 3x10 |
| C8 | Strict toes-to-bar | R2 | C7, F2 | 5 reps | 3x10 |
| C9 | Ab wheel rollout (from knees) | R2 | C1(III) | 5 reps | 3x10 |
| C10 | Standing ab wheel rollout | R4 | C9(III) | 1 rep | 3x5 |
| C11 | Seated pike compression lift | R2 | F2 | 5 lifts, heels clear 2s | 3x10 |
| C12 | Dragon flag negative | R2 | C1(III), C7 | 3 lowers of 5s | 3x5 lowers |
| C13 | Dragon flag | R3 | C12(III) | 1 rep | 3x5 |
| C14 | Windshield wiper (hanging) | R3 | C8 | 3 per side | 3x6 per side |
| C15 | V-sit | R4 | C6(III), C11(III), F3 | 5s | 3x10s |
| C16 | Manna | R5 | C15(III), M9(III) | 3s | 10s |
| C17 | Straddle compression lift | R3 | C11, F6 | 5 lifts, both legs clear 2s | 3x10 |
| C18 | Weighted hanging leg raise (WC) | R3 | C7(III) | 8 reps, 5% BW between feet | 3x10 at 10% BW |

### G: Legs and glutes

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| G1 | Bodyweight squat (hip below knee) | R0 | none | 20 reps | 3x25 |
| G2 | Single-leg glute bridge | R0 | none | 10 per side | 3x15 per side |
| G3 | Split squat | R0 | G1 | 10 per side | 3x15 per side |
| G4 | Single-leg calf raise (full range) | R0 | none | 15 per side | 3x25 per side |
| G5 | Bulgarian split squat | R1 | G3(III) | 8 per side | 3x15 per side |
| G6 | High step-up (knee-height box) | R1 | G3 | 8 per side | 3x12 per side |
| G7 | Box pistol (to bench) | R1 | G5, M3 | 5 per side | 3x10 per side |
| G8 | Pistol squat | R2 | G7(III), M2, M3 | 1 per side | 3x8 per side |
| G9 | Beginner shrimp squat (knee to pad) | R2 | G5(III) | 3 per side | 3x8 per side |
| G10 | Full shrimp squat (holding foot) | R3 | G9(III), F4 | 1 per side | 3x5 per side |
| G11 | Sissy squat (strict) | R3 | G5(III) | 3 reps | 3x10 |
| G12 | Nordic curl negative | R2 | G2(III) | 3 lowers of 3s | 3x5 lowers |
| G13 | Nordic curl | R4 | G12(III) | 1 rep | 3x5 |
| G14 | Copenhagen plank | R2 | C3 | 20s per side | 45s per side |
| G15 | Weighted pistol (+20% BW, WC) | R4 | G8(III) | 1 per side at +20% BW | 3x5 per side at +20% BW |
| G16 | Dragon pistol | R5 | G8(III), F9 | 1 per side | 3x3 per side |
| G17 | Hip thrust (bodyweight, shoulders on bench) | R0 | G2 | 15 reps, shins vertical at top, 1s squeeze | 3x20 |
| G18 | Single-leg hip thrust | R1 | G17(III) | 10 per side, hips level | 3x15 per side |
| G19 | Single-leg hip thrust, foot elevated | R2 | G18(III) | 8 per side | 3x12 per side |
| G20 | Weighted Bulgarian split squat I (WC) | R2 | G5(III) | 8 per side, 25% BW total in hands | 3x12 per side at 25% BW |
| G21 | Weighted Bulgarian split squat II (WC) | R3 | G20(III) | 8 per side at 50% BW total | 3x10 per side at 50% BW |
| G22 | Weighted Bulgarian split squat III (WC) | R4 | G21(III) | 8 per side at 75% BW total | 3x8 per side at 75% BW |
| G23 | Single-leg RDL | R1 | X1, G2 | 8 per side at bodyweight, no touch-down | 3x10 per side holding 20% BW |
| G24 | Weighted single-leg RDL (WC) | R3 | G23(III), F1 | 8 per side at 40% BW | 3x10 per side at 40% BW |
| G25 | Deficit reverse lunge (WC) | R2 | G3(III) | 8 per side at 20% BW total | 3x12 per side at 30% BW |
| G26 | Hip abduction (side-lying or banded) | R0 | none | 20 per side, slow | 3x25 per side with heavy band |
| G27 | Glute-biased 45° back extension | R1 | X1 | 12 reps, rounded upper back, hips drive | 3x15 holding 20% BW |
| G28 | Weighted single-leg hip thrust (WC) | R3 | G19(III) | 8 per side, 20% BW on hips | 3x12 per side at 30% BW |
| G29 | Weighted walking lunge (WC) | R2 | G3(III) | 10 per side at 25% BW total | 3x12 per side at 40% BW |
| G30 | Dumbbell RDL (WC) | R1 | X1, F1 | 10 reps at 30% BW total, flat back, hips back | 3x12 at 50% BW total |

### A: Arms and shoulders

Calisthenics builds big arms and shoulders only partly: pull-ups and dips load them, but direct curls, extensions and lateral raises fill the gap, especially side delts for a V-taper. Hand weights count as calisthenics (WC) in this app.

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| A1 | Bodyweight triceps extension (bar at hip height) | R1 | P4 | 8 reps | 3x12 |
| A2 | Bodyweight triceps extension (low bar or rings) | R3 | A1(III) | 6 reps | 3x10 |
| A3 | Bodyweight biceps curl (rings or bar, body at 45°) | R1 | L1 | 8 reps | 3x12 |
| A4 | Bodyweight biceps curl (body near horizontal) | R3 | A3(III) | 6 reps | 3x10 |
| A5 | Dumbbell curl I (WC) | R1 | none | 10 reps at 10% BW per hand | 3x12 at 10% BW |
| A6 | Dumbbell curl II (WC) | R3 | A5(III) | 8 reps at 20% BW per hand | 3x10 at 20% BW |
| A7 | Lateral raise I (WC) | R1 | none | 12 reps at 5% BW per hand | 3x15 at 7.5% BW |
| A8 | Lateral raise II (WC) | R3 | A7(III) | 12 reps at 10% BW per hand | 3x15 at 10% BW |
| A9 | Band pull-apart (rear delts) | R0 | none | 20 reps | 3x25 |
| A10 | Overhead dumbbell triceps extension (WC) | R2 | A1 | 10 reps at 15% BW, one dumbbell | 3x12 at 25% BW |
| A11 | Weighted chin-up I (WC) | R3 | V5(III) | 5 reps at +20% BW | 3x8 at +20% BW |
| A12 | Weighted chin-up II (WC) | R4 | A11(III) | 3 reps at +40% BW | 3x5 at +40% BW |

### Muscle coverage at every level

Every major muscle group has hard work available from R0 through R4 or R5, so nobody runs out of progression for size.

| Muscle group | Building (R0–R2) | Hard at higher levels (R3–R5) |
| --- | --- | --- |
| Glutes | G17, G18, G2, G26, G5, G20, G25, G29 | G21, G22, G28, G24, X25, X26 |
| Quads | G1, G3, G5, G7, G8, X3 | G10, G11, G15, G16, G22, X4, X5 |
| Hamstrings | G2, G12, G23, G30, X6, X27 | G13, G24, X7, X8, X28 |
| Lats and back (width) | V4, V19, V6, L1, L2, L17 | V8, V11, L5–L9, X15, X16, A11, A12, L18 |
| Chest | P4, P8, P10, X9 | P12, P13, X10, X11, X17, X18 |
| Shoulders (front, side, rear) | H1, H3, A7, A9, X12 | H7, H12, A8, P18–P22, X13, X14 |
| Biceps | V5, A3, A5, L2 | A4, A6, A11, A12, V11 |
| Triceps | P5, P8, A1, A10 | A2, P12, H7, X17, X18 |
| Abs and core | C1, C4, C7, C9, C12 | C10, C13, C15, C16, C18 |

### F: Flexibility

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| F1 | Standing forward fold | R0 | none | Fingertips to floor, legs straight, 5s | Knuckles flat, 30s |
| F2 | Standing pike, palms flat | R1 | F1 | Palms flat, 5s | Palms flat, 30s |
| F3 | Seated pike | R3 | F2(III) | Chest within 10 cm of thighs | Chest on thighs, 30s |
| F4 | Couch stretch (hip flexor and quad) | R0 | none | 30s per side, torso upright | 60s per side, glute squeezed |
| F5 | Front split, partial | R2 | F2, F4 | Hips within 20 cm of floor, square, both sides | Within 10 cm, both sides |
| F6 | Pancake I (seated straddle) | R2 | F2, F17 | Legs at 100°+, forearms on floor | Chest within 15 cm of floor |
| F7 | Pancake II | R4 | F6(III) | Chest to floor, 10s | Chest to floor, 30s |
| F8 | Middle split, partial | R3 | F6, F16, G14 | Hips within 20 cm of floor | Within 10 cm |
| F9 | Full front split | R4 | F5(III), F4(III) | Both sides to floor, square hips, 10s | Both sides, 30s |
| F10 | Full middle split | R5 | F8(III), F7 | Hips to floor, 10s | 30s |
| F11 | Bridge (wheel), straight arms | R2 | M4, M13, F19 | 10s | 30s, shoulders over hands |
| F12 | Stand-to-bridge (walk down and up) | R4 | F11(III) | 1 rep down and up | 3 reps |
| F13 | Oversplit (front foot raised 15 cm) | R5 | F9(III) | Both sides, 10s | Both sides, 30s |
| F14 | Active front leg raise (standing) | R2 | F2, C1 | Leg to 90°, no hands, 5s per side | Leg to 110°, 10s per side |
| F15 | Active side leg raise (standing) | R2 | F6, C3 | Leg to 70°, 5s per side | Leg to 90°, 10s per side |
| F16 | Frog stretch | R1 | F17 | Knees and hips in line, 60s | Hips at knee height, 2 min |
| F17 | Butterfly | R0 | none | Knees within 20 cm of floor | Within 5 cm, back straight |
| F18 | Pigeon (hip external rotation) | R1 | M8 | Front shin at 45°, hips square, 60s per side | Shin parallel to front of mat, 60s per side |
| F19 | Kneeling backbend | R1 | F4 | Hands to heels, hips over knees, 10s | 30s |

### M: Mobility

| ID | Skill | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- |
| M1 | Wrist prep (loaded extension) | R0 | none | 60s quadruped rocks, fingers forward, pain-free | 30s with fingers pointing back, palms flat |
| M2 | Deep squat hold, heels down | R0 | none | 30s | 2 min |
| M3 | Ankle dorsiflexion (knee-to-wall) | R1 | none | Toe 10 cm from wall, knee touches, heel down | 12 cm |
| M4 | Overhead reach (back to wall) | R1 | none | Thumbs touch wall, ribs down, low back flat | 30s, elbows locked |
| M5 | Thoracic rotation (open book) | R1 | none | 45° per side, hips stacked | 70° per side |
| M6 | German hang | R2 | V1, M4 | 10s | 30s |
| M7 | Skin the cat (through and back) | R3 | M6(III), V4 | 1 rep | 3x3 |
| M8 | 90/90 hip switch, hands-free | R1 | none | 5 per side | 10 per side, slow |
| M9 | Shoulder extension (hands on bench behind) | R2 | M4 | 30s, elbows straight | 60s, hips to floor level |
| M10 | Cossack squat, heel down | R2 | M2, M8 | 5 per side | 3x10 per side |
| M11 | Jefferson curl | R2 | F1 | 5 slow reps at bodyweight | 5 reps at 10% BW |
| M12 | Shoulder dislocate (dowel or band) | R1 | none | 10 reps, grip 2x shoulder width | Grip 1.5x shoulder width |
| M13 | Wall angel (thoracic extension) | R1 | M4 | 5 reps, head, upper back, forearms on wall | 10 reps, arms fully overhead |
| M14 | Shoulder opener (horizontal abduction) | R1 | none | Straight arm on wall at shoulder height, chest square, 30s per side | Chest turned 30° away, 60s per side |

### X: Compound strength and athletic

Load standards are bodyweight multiples so they scale to anyone. They're common coaching benchmarks for trained men; add a women's column later (roughly 60–70% of these for upper body). The Mode column drives calisthenics-only mode: **FW** (barbell lifts) hides when someone opts out of weight training, **WC** (weighted calisthenics: dumbbells, kettlebells, vest or dip belt) and **BW** (bodyweight) stay. Lifts from ring R2 up carry range-of-motion gates from Flexibility and Mobility, so load only climbs once the joint can reach the position safely.

| ID | Skill | Mode | Ring | Requires | Pass (Tier I video) | Mastered (Tier III) |
| --- | --- | --- | --- | --- | --- | --- |
| X1 | Hip hinge with dowel | BW | R0 | none | 10 reps, dowel touches head, back, hips | 3x10 |
| X2 | Goblet squat | WC | R1 | G1 | 10 reps at 25% BW | 10 reps at 40% BW |
| X3 | Back squat I | FW | R2 | X2, M2, M3 | 1 rep at 1.0x BW | 5 reps at 1.0x BW |
| X4 | Back squat II | FW | R3 | X3(III), M2(III), M3(III) | 1 rep at 1.5x BW | 3 reps at 1.5x BW |
| X5 | Back squat III | FW | R5 | X4(III), M10 | 1 rep at 2.0x BW | 3 reps at 2.0x BW |
| X6 | Deadlift I | FW | R2 | X1, F1 | 1 rep at 1.25x BW | 5 reps at 1.25x BW |
| X7 | Deadlift II | FW | R3 | X6(III), F2 | 1 rep at 2.0x BW | 3 reps at 2.0x BW |
| X8 | Deadlift III | FW | R5 | X7(III), F2(III) | 1 rep at 2.5x BW | 3 reps at 2.5x BW |
| X9 | Bench press I | FW | R2 | P4(III) | 1 rep at 0.75x BW | 5 reps at 0.75x BW |
| X10 | Bench press II | FW | R3 | X9(III), M14 | 1 rep at 1.0x BW | 5 reps at 1.0x BW |
| X11 | Bench press III | FW | R5 | X10(III), M14(III), M13 | 1 rep at 1.5x BW | 3 reps at 1.5x BW |
| X12 | Overhead press I | FW | R2 | H1, M4 | 1 rep at 0.5x BW | 5 reps at 0.5x BW |
| X13 | Overhead press II | FW | R3 | X12(III), M4(III) | 1 rep at 0.75x BW | 3 reps at 0.75x BW |
| X14 | Overhead press III | FW | R5 | X13(III), M13(III) | 1 rep at 1.0x BW | 3 reps at 1.0x BW |
| X15 | Weighted pull-up I | WC | R3 | V4(III) | 1 rep at +25% BW | 5 reps at +25% BW |
| X16 | Weighted pull-up II | WC | R4 | X15(III), M12 | 1 rep at +50% BW | 3 reps at +50% BW |
| X17 | Weighted dip I | WC | R3 | P8(III), M9 | 1 rep at +25% BW | 5 reps at +25% BW |
| X18 | Weighted dip II | WC | R4 | X17(III), M9(III), M14 | 1 rep at +50% BW | 3 reps at +50% BW |
| X19 | Farmer carry | WC | R1 | V1 | 0.75x BW total, 30 m | 1.0x BW total, 40 m |
| X20 | Broad jump | BW | R1 | G1 | 1.0x your height | 1.25x your height |
| X21 | Box jump, stuck landing | BW | R2 | G5, M3 | 60 cm box | 90 cm box |
| X22 | Kettlebell swing | WC | R1 | X1 | 15 reps at 20% BW | 20 reps at 30% BW |
| X23 | Turkish get-up | WC | R3 | X22, M4, M13 | 1 per side at 25% BW | 3 per side at 25% BW |
| X24 | Barbell hip thrust I | FW | R2 | G17(III), X1 | 5 reps at 1.0x BW | 10 reps at 1.0x BW |
| X25 | Barbell hip thrust II | FW | R3 | X24(III) | 5 reps at 1.5x BW | 10 reps at 1.5x BW |
| X26 | Barbell hip thrust III | FW | R4 | X25(III) | 5 reps at 2.0x BW | 10 reps at 2.0x BW |
| X27 | Barbell RDL I | FW | R2 | G30(III), F1 | 8 reps at 0.75x BW | 3x10 at 0.75x BW |
| X28 | Barbell RDL II | FW | R3 | X27(III), F2 | 8 reps at 1.25x BW | 3x8 at 1.25x BW |

### E: Engine (cardio)

Engine skills are trusted and self-reported: no video, no heart-rate proof. Video proof applies only to skill unlocks in the other ten domains. Timed tests list men's / women's standards.

| ID | Skill | Ring | Requires | Pass (men / women) | Mastered (men / women) |
| --- | --- | --- | --- | --- | --- |
| E1 | Zone 2, 30 min | R0 | none | 30 min continuous | 30 min, 3 times in one week |
| E2 | Zone 2, 45 min | R1 | E1 | 45 min continuous | 45 min, 3 times in one week |
| E3 | Zone 2, 60 min | R2 | E2 | 60 min continuous | 150+ min of Zone 2 per week for 4 weeks |
| E4 | Jump rope | R1 | none | 3 min unbroken | 10 min unbroken |
| E5 | Double-unders | R3 | E4(III) | 20 unbroken | 50 unbroken |
| E6 | 4x4 intervals | R2 | E2 | 4 x 4 min hard, 3 min easy | Same, 6 weeks in a row once a week |
| E7 | 100 burpees for time | R3 | E4 | 8:00 / 9:30 | 6:00 / 7:00 |
| E8 | 1-mile run I | R1 | E1 | 10:00 / 11:30 | 9:00 / 10:30 |
| E9 | 1-mile run II | R2 | E8(III) | 8:00 / 9:30 | 7:15 / 8:30 |
| E10 | 1-mile run III | R3 | E9(III) | 6:30 / 7:45 | 6:00 / 7:10 |
| E11 | 2,000 m row I | R2 | E2 | 8:00 / 9:00 | 7:40 / 8:40 |
| E12 | 2,000 m row II | R4 | E11(III) | 7:00 / 8:00 | 6:40 / 7:40 |
| E13 | 5k run I | R3 | E9, E3 | 25:00 / 28:00 | 23:00 / 26:00 |
| E14 | 5k run II | R5 | E13(III) | 20:00 / 23:00 | 18:30 / 21:30 |

### Goal paths

The app should compute these automatically: pick a goal and it highlights the shortest chain of unpassed nodes. Your stated priorities first.

| Goal | Path |
| --- | --- |
| Front split (F9) | F1 → F2 → F4 → F5 → F4(III) + F5(III) → F9 |
| Middle split (F10) | F1 → F2 → F17 → F16 → F6 → C3 → G14 → F8 → F6(III) → F7 → F8(III) → F10 |
| Freestanding handstand (H9) | P1 → P2 → P4 → M1 → H2 → M4 → H5 → H4 → H5(III) → H9 |
| Strict bar muscle-up (V15) | P1 → P2 → P4 → V1 → V2 → V3 → V4 → V4(III) → V6 → V6(III) → P7 → P8 → P8(III) → V12 → V13 → V14 → V15 |
| Front lever (L9) | V1 → V2 → V3 → V4 → C1 → L4 → L4(III) → L5 → L5(III) → L7 → L8 → L8(III) → L9 |
| Pistol squat (G8) | G1 → G3 → G3(III) → G5 → M3 → G7 → G7(III) → M2 → G8 |
| Full planche (P22) | P1 → P2 → P4 → M1 → P14 → P5 → P15 → P15(III) → P16 → P17 → P7 → P8 → P8(III) → P18 → P18(III) → P19 → P19(III) → F1 → F2 → F17 → F6 → P21 → P21(III) → P22 |

Where a path shows P2, P3 (knee push-up) works too: push-up needs either one.

### Support links (non-blocking)

Support links are a third arrow type: they never lock a skill, but the workout generator programs the support skill as accessory work and it adds to the readiness score for the target's next pass test. Dotted on the map.

| From | Supports | Why |
| --- | --- | --- |
| P14 Planche lean | H9 Freestanding handstand | Wrist and shoulder loading |
| P16 Frog stand | H9 Freestanding handstand | Balancing on the hands |
| C1 Hollow body hold | H5 Chest-to-wall handstand | Straight line in the handstand |
| M13 Wall angel | H9 Freestanding handstand | Upper back extension, no banana back |
| P8 Parallel bar dip | H7 Wall HSPU | Pressing strength |
| X12 Overhead press I | H7 Wall HSPU | Overhead pressing strength |
| H5 Chest-to-wall handstand | P18 Tuck planche | Time on the hands, scapular control |
| C12 Dragon flag negative | L5 Advanced tuck front lever | Core under long-lever tension |
| G12 Nordic negative | X6 Deadlift I | Hamstring strength |
| M12 Shoulder dislocate | M6 German hang | Shoulder range |
| F18 Pigeon | G8 Pistol squat | Hip rotation for knee tracking |
| F18 Pigeon | M10 Cossack squat | Hip rotation |
| M14 Shoulder opener | P10 Ring push-up | Chest range at the bottom |
| F14 Active front leg raise | C15 V-sit | Active hip flexion range |
| F15 Active side leg raise | H11 Press to handstand | Active straddle range |
| G18 Single-leg hip thrust | G8 Pistol squat | Single-leg hip extension and stability |
| G19 Single-leg hip thrust, foot elevated | X20 Broad jump | Hip extension power |
| X24 Barbell hip thrust I | X7 Deadlift II | Lockout strength |

### Training modes

Every user picks a mode at onboarding and can switch anytime:

- **Hybrid (default):** all 207 nodes.
- **Calisthenics only:** hides barbell lifts (FW: X3–X14, X24–X28). Keeps bodyweight work plus weighted calisthenics (WC: hand weights, vest or dip belt on calisthenics movements, such as weighted Bulgarian split squats, single-leg hip thrusts, curls, lateral raises, weighted pull-ups and dips). Rank rules drop any Compound requirement and count Legs instead, so nobody is penalized for opting out.

Map size: 207 nodes (P 22, H 13, V 19, L 18, C 18, G 30, A 12, F 19, M 14, X 28, E 14), 18 support links.

## Ranks and movement rings

Your overall rank climbs as you cross rings: each rank asks for skills from a higher ring, across more domains, with more of them Mastered. There are 10 ranks with the same requirements for everyone, but separate Japanese names and emblem sets: men climb a growing tree, women a blooming cherry tree. Both are separate from Shadow's consistency ranks.

### The ladder

| # | Men's rank | Women's rank | Requirement (passed skills, not dimmed) |
| --- | --- | --- | --- |
| 1 | Tane 種 (seed) | Tane 種 (seed) | Placement done + first workout with its photo |
| 2 | Me 芽 (sprout) | Me 芽 (sprout) | 6 R0 skills across 3+ domains |
| 3 | Naegi 苗木 (sapling) | Wakaba 若葉 (young leaves) | 12 R0 + 4 R1 across 4+ domains |
| 4 | Eda 枝 (branch) | Tsubomi 蕾 (bud) | 8 R1 + 3 R2 across 5+ domains; 1+ Flexibility or Mobility skill |
| 5 | Miki 幹 (trunk) | Kaika 開花 (first bloom) | 15 R1 + 8 R2 across 6+ domains; 2+ Flexibility or Mobility; 3 Mastered |
| 6 | Kashi 樫 (oak) | Gobuzaki 五分咲き (half bloom) | 12 R2 + 3 R3 across 6+ domains; 8 Mastered |
| 7 | Matsu 松 (pine) | Mankai 満開 (full bloom) | 8 R3 across 5+ domains; 15 Mastered |
| 8 | Sugi 杉 (cedar) | Hanafubuki 花吹雪 (blossom storm) | 15 R3 + 3 R4 across 6+ domains; 25 Mastered |
| 9 | Kusunoki 楠 (ancient camphor) | Yozakura 夜桜 (night sakura) | 8 R4 + 1 R5 across 5+ domains; 40 Mastered |
| 10 | Sekaiju 世界樹 (world tree) | Senbonzakura 千本桜 (thousand cherry trees) | 5 R5 across 3+ domains + a full split (F9 or F10); 60 Mastered |

Counts are cumulative: a higher-ring skill also counts toward a lower-ring requirement.

### How it scales

- **Height:** every rank from 3 up introduces the next ring. Crossing into a ring is what moves you up.
- **Breadth:** required domains rise from 3 to 6, then narrow at the top (5, then 3) because elite skills take years each.
- **Depth:** Mastered counts grow 3 → 8 → 15 → 25 → 40 → 60, so you can't rank up by only scraping Tier I.
- **Balance:** no single domain may supply more than 40% of a requirement's skills.
- **Engine cap:** self-reported cardio skills count for at most 2 skills per requirement.
- **Calisthenics-only:** Compound skills are hidden, so Legs and Arms carry the same weight; the counts don't change.
- **Rust:** a dimmed skill (not re-verified in 90 days) stops counting toward the next rank until re-verified. Ranks already earned are never taken away.

### Rough time to each rank (estimates to check against real users)

| Ranks | Typical consistent trainee |
| --- | --- |
| Tane to Eda | First 0–6 months |
| Miki to Kashi | 6–24 months |
| Matsu to Sugi | 2–5 years |
| Kusunoki to Sekaiju | Elite; most users never reach them |

### Domain ranks and skill tiers

- **Domain rank:** each of the 11 domains shows its own badge, the highest ring where you've passed 3 skills (2 in domains with fewer than 15 skills). Push can be R3 while Flexibility is R1.
- **Skill tiers:** every skill shows Tier I, II or III, like Kinetic's per-skill badges.
- **Percentiles:** show "top X%" on a skill only after 1,000+ users have tested it. Before that, a percentile would be made up.

### Rewards

Rank-ups post to the Shadow cohort feed and award the rank-up bonus (Section 7). Tracks and sex never change rank requirements; they change names, emblems and programming.

## Video proof for skill unlocks

A skill unlocks only through an approved video. Easy skills are checked automatically, hard skills by people, so review effort grows with difficulty instead of with user count.

### Placement first, proof second

Onboarding works like Kinetic: a few yes/no questions per domain, starting mid-line and moving up or down ("Can you do a pull-up?"). Answers place you on the tree as **Claimed**. Claimed skills unlock training on the next skills right away, but they earn no points and don't count toward rank until a video verifies them.

### Filming rules

- One continuous, unedited clip, 90 seconds max, whole body in frame.
- Camera angle shown per skill: side view for levers, planche, push-ups, squats and hinges; front or side for handstands; front for splits.
- Holds: the app overlays a timer from first clean frame. Reps: every rep shown start to finish.
- Loaded skills: plates or dumbbells visible at the start, plus a weigh-in within 14 days for bodyweight-ratio standards.
- Filmed in the app, or uploaded from the camera roll if recorded in the last 7 days (file date checked).
- One video can pass Tier I or Tier III, and passing a skill also passes its easier ancestors on the same line.

### Review routing

| Skill ring | Who reviews | Target turnaround |
| --- | --- | --- |
| R0–R2 | Automatic pose check (on-device), plus a random 10% human audit | Instant |
| R3–R4 | 3 peer approvals from users already ranked at that ring or higher in the domain, or 1 coach | 48 hours |
| R5 | Coach or admin only | 72 hours |
| Shadow cohort members | Their cohort coach can review any ring | Per cohort |

The automatic check uses pose estimation on the phone to confirm a person is in frame, count reps or time the hold, and catch obvious faults (bent arms on straight-arm skills, partial range). Low confidence sends it to a person instead of rejecting it.

### Outcomes

| Result | What the user sees |
| --- | --- |
| Approved | Skill unlocks, tier set, points and Shadow sync |
| Re-record | Reason code: out of frame, short of standard, form fault, wrong angle; one tap to retry |
| Rejected | Suspected fake or reused clip; one appeal goes to a coach |

### Privacy and reuse

- Videos are private by default and attach to that day's Shadow entry.
- Posting to the feed is opt-in per video.
- Using a clip in KIR or marketing content needs a separate, explicit consent toggle.
- Reused clips are caught by a file fingerprint check.

## Workout generator

The generator builds each week from four things: where you are on the tree, how many days you train, which days, and your split preference. It then adjusts every set from what you log. The science says the split itself matters far less than weekly volume, so the app recommends a split from your days per week and lets you override it.

### What the evidence says

- **Split vs full body:** a 2024 meta-analysis of 14 studies found split and full-body routines produce similar strength and muscle gains when volume is matched ([Ramos-Campo 2024](https://pubmed.ncbi.nlm.nih.gov/38595233/)).
- **Volume drives growth:** weekly set volume shows a dose-response with hypertrophy, with diminishing returns; frequency and volume act differently on hypertrophy and strength ([Pelland et al. 2024](https://sportrxiv.org/index.php/server/preprint/view/460)).
- **Skills need frequency, not fatigue:** balance and static skills (handstand, levers) are motor learning. Standard calisthenics practice trains them fresh, early in the session, several times a week.
- **Flexibility:** stretching at least 5 days a week and at least 5 minutes per muscle group per week is associated with range-of-motion gains ([Thomas 2018](https://pubmed.ncbi.nlm.nih.gov/29506306/)). A later meta-analysis found volume, intensity and frequency weren't significant moderators ([Konrad 2024](https://pubmed.ncbi.nlm.nih.gov/37301370/)), so the app defaults to 3–5 short sessions and lets you choose. Gains fade slightly after 2–6 weeks off ([Konrad 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12638565)), which is why flexibility nodes follow the rust rule.

### Split by days per week

| Days | Default split | Alternatives | Why the default |
| --- | --- | --- | --- |
| 2 | Full body A/B | none | Each muscle and skill twice a week |
| 3 | Full body A/B/A, alternating | Push/Pull/Legs | Skill practice 3x a week; PPL drops it to once |
| 4 | Upper/Lower x2 | Full body x4; Push/Pull/Legs + Full | Twice a week per muscle, shorter sessions |
| 5 | Upper/Lower + Push/Pull/Legs | Full body x3 + 2 skill-and-mobility days | Volume room for goals, still 2x frequency |
| 6 | Push/Pull/Legs x2 | Upper/Lower x3 | Highest volume per muscle with recovery |

Every plan adds an optional 10–15 minute daily micro-session for handstand balance and flexibility goals. It counts toward Shadow consistency but not toward volume.

### Inputs the user sets

- Days per week and which days (the generator keeps 48 hours between hard sessions for the same muscles)
- Session length (30, 45, 60, 75 min)
- Split: Auto (recommended) or a fixed choice
- Mode: Hybrid or Calisthenics only
- Equipment profile (see plate math below): bar, rings, parallettes, dip station, gym access
- Up to 3 goal skills; the generator prioritizes their path and support links
- Flexibility focus (e.g., front split, middle split)
- Other activities each week, such as yoga, Pilates or spin classes, counted as recovery or mobility load
- Pain or injury flags, which swap in regressions for that joint

### Session order

1. Warm-up and joint prep (wrists, shoulders, hips): 5–8 min
2. Skill and balance work (handstand, frog stand): fresh, low fatigue
3. Straight-arm statics (planche, levers)
4. Bent-arm strength and compound lifts
5. Accessories from support links, core
6. Flexibility for goal positions, at the end or in the micro-session

Weekly volume starts at about 10 hard sets per muscle group, adjustable from 6 to 20. A hard set ends 1–3 reps short of failure, or a hold at its best clean duration.

### Progression engine

The first plan comes from your placement. After that, the engine rewrites targets from what you actually log.

**Starting targets**

- Reps: working sets at about 70% of your tested max (max 10 → 3x7)
- Holds: sets at about 60% of your max hold, 30–60s total per static
- Loads: estimated 1RM from your tested set, using Epley (1RM = weight × (1 + reps/30)); working sets at 70–85%

**Logging.** Each set records what you actually did (reps, seconds or load) plus one tap for effort: Easy, Right, Hard or Failed. You can log more or less than prescribed; the engine treats that as new data, not an error.

**Adjustment rules**

| What you logged | Next session |
| --- | --- |
| Top of range on all sets, Easy or Right | Add one increment: load, +1 rep, or +2s hold |
| In range, Hard | Repeat the same target |
| Missed the bottom of range once | Repeat |
| Missed it twice in a row | Drop one increment or regress the variation |
| Did clearly more than prescribed | Re-estimate max now; jump up to 2 increments |
| Training numbers reach the node's pass standard | Prompt: "Ready to test? Record your video" |
| No progress for 3 sessions | Swap in a support skill or easier variation |
| 2+ lifts stall in one week, or every 5th week | Deload: about 50% volume |
| 7+ days off | Resume at 90%; 21+ days off triggers a retest |

Logs change your plan. Only approved videos change your tree and rank.

### Load increments and plate math

Every prescribed weight is one you can actually load. The app rounds down to the nearest weight your equipment allows and shows the stack per side, e.g. "45 + 10 + 2.5 each side."

- **Units:** lb or kg, set once.
- **Equipment profile:** bar weight (45 lb / 20 kg standard, 35 lb / 15 kg women's or technique bar), plate inventory (gym default 45, 35, 25, 10, 5, 2.5 lb or 25, 20, 15, 10, 5, 2.5, 1.25 kg), optional microplates, dumbbell steps (5 lb or 2–2.5 kg), kettlebell sizes (8–32 kg in 4 kg steps), dip belt, weighted vest increments.
- **Smallest barbell jump** is two of your smallest plates: 5 lb or 2.5 kg standard, smaller with microplates.
- **Jump caps per session:** upper body one increment, lower body up to 10 lb (5 kg), unless a "did more" log re-estimates your max.
- **Dumbbells and kettlebells:** when the next size is more than 10% heavier, the engine adds reps until you hit the top of the range, then jumps.
- **Weighted calisthenics:** added load is whatever is on the belt or vest. Bodyweight-ratio nodes use your latest weigh-in, which must be within 14 days of the test video.

### Tracks by sex

Onboarding asks male or female. Each sex gets two tracks, one strength aesthetics and one athletic calisthenics, plus Katachi (custom) as an escape hatch. Every track cross-trains: weekly skill practice, flexibility and the cardio target are always in. Training response is similar between sexes in relative terms ([Roberts 2020](https://pubmed.ncbi.nlm.nih.gov/32218059/); [Refalo 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC11869894/)), so the tracks differ by goal and emphasis, not by method.

| Sex | Track | Type | Weekly emphasis | Key nodes |
| --- | --- | --- | --- | --- |
| Men | Tsubasa 翼 (wings) | Strength aesthetics: mass and V-taper | Upper body first: back 14–20 sets, chest 12–16, side delts 10–16, arms 10–14 direct. Heavier loads, compounds in 5–10 reps. Legs 10–12 | V19, L17, A5–A12, X3–X18 |
| Men | Shinobi 忍び (shadow warrior) | Athletic calisthenics skills | Goal skill paths 3–4x per week, balanced strength volume, extra flexibility | Goal paths, P/H/V/L/C |
| Women | Momo 桃 (peach) | Strength aesthetics: glutes, lower body, slim waist | Glutes 14–20 sets, quads and hamstrings 10–14, back 10–14 (lats and upper back widen the frame so the waist reads slimmer), side delts 6–10, arms 4–8 | G17–G30, X24–X28, V4, V19, L17, A7 |
| Women | Shinobi 忍び (shadow warrior) | Athletic calisthenics skills | Goal skill paths 3–4x per week, balanced strength volume, extra flexibility | Goal paths, P/H/V/L/C |
| Both | Katachi 形 (form) | Custom | User sets priority muscles | Any |

Momo does not rely on thrusts alone. A 2023 trial found hip thrusts and back squats produced similar glute growth, while squats also grew the quads and adductors more ([Plotkin 2023](https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2023.1279170/full)). The track mixes thrusts with split squats, lunges and RDLs.

**Sex-specific pieces:**

- The male or female choice sets: track menu, rank names and emblems, demo photos and videos, and load standards.
- Load standards (bodyweight multiples in X, G and A) have men's and women's columns. Starting defaults for women: about 60–65% of men's upper-body loads and 75–85% of lower-body and glute loads. Tune with real user data.
- Bodyweight skill standards stay the same for everyone. A pull-up is a pull-up.
- Rank requirements are identical; only names and emblems differ (see Ranks).

Being lean depends mostly on nutrition and daily activity, not exercise choice. The app can show a step goal and sync to Shadow's nutrition check-ins, but it shouldn't promise leanness from a split.

### Cardio and classes

Cardio sessions and classes log like any workout, with one photo. The generator sets a weekly cardio target (default 150 min moderate or 75 min vigorous, the common adult guideline, adjustable) and schedules it around strength days. A workout counts toward Tree, Shadow and points once it has its photo.

| Activity logged | Counts toward |
| --- | --- |
| Zone 2 walk, incline walk, stair stepper, bike, easy run | Cardio minutes (moderate) |
| Spin class | Cardio minutes (vigorous) |
| Solidcore / Pilates-style class | Cardio minutes plus core volume |
| Hot yoga | Cardio minutes plus flexibility minutes |
| Yin yoga | Flexibility and mobility minutes |
| Intervals, burpees, rope, HIIT class | Cardio minutes (vigorous) |
| Sports (basketball, martial arts, etc.) | Cardio minutes, intensity chosen by user |

Logged cardio and classes sync to Shadow for consistency points. Engine benchmarks (E1–E14) also update the tree when the user reports them.

## Shadow Routine integration

One rule in both apps: a workout counts once it has one photo, taken in either app, and it then counts in both. Both apps share one Supabase project and one login, so each sync is a database event, not an API call between apps.

### What syncs

| Event | Result in the other app | Extra proof needed |
| --- | --- | --- |
| Workout completed in Tree with its photo | Shadow daily workout marked done, normal points + Tree bonus | None, the photo carries over |
| Workout logged in Shadow with its photo | Appears in Tree history; counts toward weekly volume and cardio minutes | None, the photo carries over |
| Skill unlock approved | Unlock video attached to that day in Shadow, skill bonus points; also counts as that day's workout photo | None |
| Rank-up | Rank-up bonus, post in cohort feed | None |
| Engine benchmark reported | Logged on the day's entry, small bonus | None (the session it happened in needs its photo) |

### Bonus points

Bonus points apply only to users enrolled in Shadow (Solo Mode or a cohort). Starting values, to tune:

| Event | Bonus |
| --- | --- |
| Workout done through Tree | +5 on top of Shadow's normal workout points |
| Full programmed session completed (every set logged) | +5 more |
| Skill unlock R0 / R1 / R2 / R3 / R4 / R5 | 5 / 10 / 20 / 35 / 60 / 100 |
| Rank-up | 50 |
| Engine benchmark | 5, max 2 per week |

Tree bonuses are capped at 25% of a user's weekly Shadow points, so the leaderboard stays about consistency.

### How the sync works

1. Tree writes a completed `workout_sessions` row (or an approved `skill_attempts` row).
2. A database trigger inserts the matching Shadow check-in with `source = 'tree'`, the session ID, and the points.
3. The session ID is unique on the Shadow side, so a workout never syncs twice.
4. Deleting or editing a Tree workout updates the Shadow entry the same way.

### Photo rules

- One photo per workout, strength, cardio or class alike. Any photo from the session works, in-app camera or camera roll. Photos prove workouts; videos prove skills.
- Whichever app takes the photo, it attaches to the same workout in both. Nobody is asked twice.
- A workout without its photo stays a draft. Drafts still feed the progression engine (your sets adjust next session's targets) but don't count for the Shadow check-in, streaks or points.
- A skill-unlock video recorded that day doubles as the workout photo.
- Engine benchmarks stay self-reported; only the session they happen in needs its photo.

## Tech build and scaling

Build Shadow Tree as a native Expo (React Native) app on the same Supabase project as the Shadow PWA. Native wins here for camera and video capture, on-device pose estimation, Apple Health import and App Store discovery; the shared backend keeps login, points and sync in one place.

### Stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Expo (React Native), iOS first | Camera, pose models, Health import, store presence like Kinetic |
| Backend | Shared Supabase project with Shadow (Postgres, Auth, Storage, Edge Functions) | One login, one points ledger, sync by trigger |
| Pose check | On-device pose model (MediaPipe or ML Kit via a camera plugin) | Zero server cost per check |
| Workout generator | Rules engine in an Edge Function | Deterministic and testable; an LLM only writes coaching notes, never the plan |
| Code | New repo next to The-Shadow-Routine, built with Claude Code | Same workflow you already use |

### Data model

| Table | Holds |
| --- | --- |
| `skills` | ID, name, domain, ring, mode (BW/WC/FW), metric type (reps, hold, load, time), camera angle, cues |
| `skill_edges` | parent, child, kind (hard, mastery, support), `or_group` for either/or prerequisites |
| `skill_standards` | skill, sex, tier, value, unit |
| `profiles` | sex, track, mode, units, equipment, bodyweight log |
| `user_skill_state` | status (locked, available, claimed, passed, dimmed), tier, best value, last verified |
| `skill_attempts` and `reviews` | video path, auto-check result, reviewer votes, outcome, reason code |
| `workout_sessions`, `workout_sets`, `workout_photos` | sessions, every set logged, the one photo |
| `plans` | generated weeks and targets |
| `rank_rules` | rank ladder stored as JSON, so you tune requirements without a release |
| `points_ledger` | shared with Shadow; every bonus with its source |

Row-level security on every table: users see their own rows; reviewers see only the attempts routed to them.

### Scaling

| Pressure | Plan |
| --- | --- |
| Video storage (the main cost) | Compress on the phone to 720p before upload; 90-second cap; re-records and rejected clips deleted after 30 days. Rough math: 10,000 users x 4 videos a month x 4 MB = about 160 GB of new storage a month |
| Review workload | Automatic for R0–R2, peer review for R3–R4, coaches only for R5, appeals and audits |
| Pose checks | On-device, so cost stays flat as users grow |
| Leaderboards and percentiles | Precomputed nightly, not live queries |
| Database growth | Index by user and date; split `workout_sets` by month once it gets large |
| Content production | 207 skills x men's and women's demos is about 414 clips. Launch with R0–R2 demos only, film the rest in batches as KIR content |

### Build phases

1. **Seed the map:** export Section 3 to a `skills.json` seed file; load skills, edges and standards.
2. **Tree and onboarding:** tree viewer, male/female, track, mode, equipment, placement questions.
3. **Workouts:** logging, the one photo, generator v1, plate math, progression engine.
4. **Skill unlocks:** video capture, review routing, tiers, ranks, rust.
5. **Shadow sync:** shared photo rule, bonus points, cohort feed posts.
6. **Polish:** on-device pose checks, peer review, percentiles, share cards, Health import.

## Feature ideas, open decisions, sources

### Feature ideas

- **Goal path finder:** pick a skill and the app highlights every unpassed skill on the way, across domains.
- **Share cards:** rank-up and unlock cards in KIR branding, the free marketing loop Kinetic uses.
- **Body map:** a front and back body silhouette colored by weekly volume per muscle group, so Tsubasa and Momo users see where work is going.
- **Pain flags:** tap a joint that hurts and the generator swaps in regressions for a week.
- **Equipment filter:** hide skills you can't do with your gear (rings, bar, parallettes, gym).
- **Coach view:** a review queue and progress dashboard for cohort coaches, reusable for your coaching clients.
- **Health import:** pull cardio sessions from Apple Health so logging takes one tap plus the photo.
- **Demo library as content:** film skill demos as KIR shorts; each one doubles as an in-app tutorial.

### Open decisions

- [ ] App name (working name: Shadow Tree)
- [ ] Women's aesthetics track name: Momo 桃, or something stronger such as Kazan 火山 (volcano) or Hō 峰 (peak)
- [ ] Deadlift flexibility gates: keep, or make Deadlift I a support link and gate only Deadlift III
- [ ] Engine cap: at most 2 self-reported cardio skills per rank requirement
- [ ] Women's load standards: confirm the 60–65% upper and 75–85% lower starting defaults
- [ ] Emblem art direction for the tree and cherry blossom ladders
- [ ] Peer review threshold for R3–R4 (3 approvals)

### Sources

- [Ramos-Campo 2024: split vs full-body meta-analysis](https://pubmed.ncbi.nlm.nih.gov/38595233/)
- [Pelland et al. 2024: volume and frequency dose-response](https://sportrxiv.org/index.php/server/preprint/view/460)
- [Thomas 2018: stretching type and duration](https://pubmed.ncbi.nlm.nih.gov/29506306/)
- [Konrad 2024: chronic stretching moderators](https://pubmed.ncbi.nlm.nih.gov/37301370/)
- [Konrad 2025: stretching detraining](https://pmc.ncbi.nlm.nih.gov/articles/PMC12638565)
- [Roberts 2020: sex differences in resistance training](https://pubmed.ncbi.nlm.nih.gov/32218059/)
- [Refalo 2025: sex differences in muscle size change](https://pmc.ncbi.nlm.nih.gov/articles/PMC11869894/)
- [Plotkin 2023: hip thrust vs back squat](https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2023.1279170/full)
- Progressions follow Overcoming Gravity (Steven Low) and the r/bodyweightfitness progression charts.
