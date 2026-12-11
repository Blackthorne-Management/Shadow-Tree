# Shadow Tree

A native skill-tree app for calisthenics, mobility and strength that syncs with The Shadow Routine. The product spec is [`docs/shadow-tree-spec.md`](docs/shadow-tree-spec.md).

## Status

- **Phase 1, seed the map:** done. The skill map is turned into seed data and checked.
- **Phase 2, database:** built and tested locally. **Not applied to the live database yet.** See [`docs/database.md`](docs/database.md).
- Phase 3 (app shell) has not started.

## How the seed works

1. Edit the skill tables in `docs/shadow-tree-spec.md`.
2. Run `npm run seed`. It writes `seed/skills.json`, `seed/edges.json` and `seed/standards.json`.
3. Run `npm run validate`. It checks the map and writes `seed/REPORT.md`, and fails on any error.

Camera angle, equipment and hand-filled Tier II values aren't in the spec tables. They live in `seed/source/inferred-fields.json`.

| File | Holds |
| --- | --- |
| `seed/skills.json` | Every skill: ID, name, domain, ring, mode (BW/WC/FW), metric, Pass and Mastered text, camera angle, equipment. `inferred` lists the fields that were guessed. |
| `seed/edges.json` | Prerequisites (`hard`, `mastery`) and `support` links. Edges with the same `or_group` are either/or. |
| `seed/standards.json` | One row per skill, sex and tier (I, II, III). `source` is `spec`, `computed` (Tier II midpoint), `manual`, `default_tune_later` (women's loads) or `needs_manual`. |
| `seed/rank_rules.json` | The rank ladder: names from the spec, requirements from `seed/source/rank-requirements.json`. |
| `seed/REPORT.md` | Counts, errors, warnings and everything that needs a human look. |
| `supabase/seed/tree_seed.sql` | The same map as one SQL file that loads it into the database. Safe to run again. |

## Commands

```bash
npm ci
```

```bash
npm run check
```

`npm run check` runs the type check, rebuilds the seed, validates it and runs every test, including the database tests (in-memory Postgres; no keys needed).
