-- Shadow Tree: tables, in their own `tree` schema inside the Shadow Supabase project.
-- Nothing here touches Shadow's own tables. Users come from the shared auth.users.
--
-- After applying, add `tree` to the API's exposed schemas
-- (Supabase dashboard > Project Settings > Data API > Exposed schemas).

create schema if not exists tree;
grant usage on schema tree to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The skill map (loaded from the seed files; read-only for everyone)
-- ---------------------------------------------------------------------------
create table tree.skills (
  id          text primary key check (id ~ '^[PHVLCGAFMXE][0-9]+$'),
  name        text not null,
  domain      text not null check (domain in ('P','H','V','L','C','G','A','F','M','X','E')),
  domain_name text not null,
  ring        smallint not null check (ring between 0 and 5),
  mode        text not null check (mode in ('BW','WC','FW')),
  metric      text not null check (metric in ('reps','hold','load','time','distance','range')),
  direction   text not null default 'higher' check (direction in ('higher','lower')),
  pass        text not null,
  mastered    text not null,
  camera      text not null check (camera in ('side','front','front_or_side','none')),
  equipment   jsonb not null default '[]',  -- ["bench", "dumbbell|kettlebell"]: each item needed, "a|b" = either
  inferred    text[] not null default '{}'
);

create table tree.skill_edges (
  parent       text not null references tree.skills (id) on delete cascade,
  child        text not null references tree.skills (id) on delete cascade,
  kind         text not null check (kind in ('hard','mastery','support')),
  or_group     text,           -- edges sharing an or_group are alternatives: any one is enough
  cross_domain boolean not null,
  why          text,
  primary key (parent, child, kind),
  check (parent <> child)
);
create index skill_edges_child_idx on tree.skill_edges (child);

create table tree.skill_standards (
  skill_id text not null references tree.skills (id) on delete cascade,
  sex      text not null check (sex in ('male','female')),
  tier     smallint not null check (tier between 1 and 3),
  text     text,              -- null only while a Tier II value still needs filling in
  parsed   jsonb,
  source   text not null check (source in ('spec','computed','manual','default_tune_later','needs_manual')),
  note     text,
  primary key (skill_id, sex, tier)
);

-- Rank ladder: same requirements for everyone, separate names per sex.
-- Stored as JSON so the ladder can be tuned without an app release.
create table tree.rank_rules (
  rank             smallint primary key check (rank between 1 and 10),
  name_male        text not null,
  kanji_male       text not null,
  meaning_male     text not null,
  name_female      text not null,
  kanji_female     text not null,
  meaning_female   text not null,
  requirement      jsonb not null,
  requirement_text text not null
);

-- ---------------------------------------------------------------------------
-- Members
-- ---------------------------------------------------------------------------
create table tree.profiles (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  sex                     text check (sex in ('male','female')),
  track                   text check (track in ('tsubasa','momo','shinobi','katachi')),
  mode                    text not null default 'hybrid' check (mode in ('hybrid','calisthenics')),
  units                   text not null default 'kg' check (units in ('kg','lb')),
  timezone                text not null default 'UTC',
  equipment               jsonb not null default '{}',
  goal_skills             text[] not null default '{}' check (cardinality(goal_skills) <= 3),
  placement_completed_at  timestamptz,   -- set by tree.complete_placement()
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  -- Tsubasa is the men's aesthetics track, Momo the women's
  check (track is null or track not in ('tsubasa','momo') or (track = 'tsubasa' and sex = 'male') or (track = 'momo' and sex = 'female'))
);

create table tree.bodyweight_log (
  user_id   uuid not null references auth.users (id) on delete cascade,
  logged_on date not null,
  weight_kg numeric(5,2) not null check (weight_kg between 25 and 300),
  primary key (user_id, logged_on)
);

-- One row per skill a member has claimed (onboarding) or passed (approved video).
-- Locked / available / dimmed are worked out live, see tree.skill_tree().
create table tree.user_skill_state (
  user_id          uuid not null references auth.users (id) on delete cascade,
  skill_id         text not null references tree.skills (id) on delete cascade,
  status           text not null check (status in ('claimed','passed')),
  tier             smallint not null check (tier between 1 and 3),
  via              text not null check (via in ('placement','video','implied')),
  best_value       numeric,
  attempt_id       uuid,
  passed_at        timestamptz,
  last_verified_at timestamptz,
  last_trained_at  timestamptz,
  updated_at       timestamptz not null default now(),
  primary key (user_id, skill_id),
  check (status = 'claimed' or (passed_at is not null and last_verified_at is not null))
);

-- Ranks earned, newest is current. Never taken away.
create table tree.user_ranks (
  user_id     uuid not null references auth.users (id) on delete cascade,
  rank        smallint not null references tree.rank_rules (rank),
  achieved_at timestamptz not null default now(),
  primary key (user_id, rank)
);

-- ---------------------------------------------------------------------------
-- Skill videos and reviews
-- ---------------------------------------------------------------------------
create table tree.skill_attempts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  skill_id      text not null references tree.skills (id),
  target_tier   smallint not null default 1 check (target_tier in (1, 3)),
  video_path    text not null,
  recorded_at   timestamptz not null,
  route         text not null default 'auto' check (route in ('auto','peer','coach')),
  auto_check    jsonb,
  status        text not null default 'pending' check (status in ('pending','approved','re_record','rejected')),
  reason_code   text check (reason_code in ('out_of_frame','short_of_standard','form_fault','wrong_angle','suspected_fake','reused_clip')),
  tier_awarded  smallint check (tier_awarded between 1 and 3),
  best_value    numeric,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);
create index skill_attempts_user_idx on tree.skill_attempts (user_id, created_at desc);

create table tree.review_assignments (
  attempt_id  uuid not null references tree.skill_attempts (id) on delete cascade,
  reviewer_id uuid not null references auth.users (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (attempt_id, reviewer_id)
);
create index review_assignments_reviewer_idx on tree.review_assignments (reviewer_id);

create table tree.reviews (
  attempt_id  uuid not null references tree.skill_attempts (id) on delete cascade,
  reviewer_id uuid not null references auth.users (id) on delete cascade,
  vote        text not null check (vote in ('approve','re_record','reject')),
  reason_code text,
  created_at  timestamptz not null default now(),
  primary key (attempt_id, reviewer_id)
);

-- ---------------------------------------------------------------------------
-- Workouts
-- ---------------------------------------------------------------------------
create table tree.workout_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  local_date   date not null,
  kind         text not null default 'strength' check (kind in ('strength','cardio','class','skill','mobility')),
  activity     text,                 -- "spin class", "zone 2 walk", ...
  plan_id      uuid,
  started_at   timestamptz,
  ended_at     timestamptz,
  minutes      int check (minutes between 0 and 600),
  intensity    text check (intensity in ('moderate','vigorous')),
  completed_at timestamptz,          -- every programmed set logged
  created_at   timestamptz not null default now()
);
create index workout_sessions_user_idx on tree.workout_sessions (user_id, local_date desc);

create table tree.workout_sets (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references tree.workout_sessions (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  skill_id   text references tree.skills (id),
  exercise   text,
  set_no     smallint not null check (set_no > 0),
  prescribed jsonb,
  reps       int check (reps >= 0),
  seconds    int check (seconds >= 0),
  load_kg    numeric(6,2),
  effort     text check (effort in ('easy','right','hard','failed')),
  created_at timestamptz not null default now(),
  check (skill_id is not null or exercise is not null)
);
create index workout_sets_session_idx on tree.workout_sets (session_id);
create index workout_sets_user_skill_idx on tree.workout_sets (user_id, skill_id);

-- The one photo that makes a workout count. A session without it is a draft.
create table tree.workout_photos (
  session_id   uuid primary key references tree.workout_sessions (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  storage_path text not null,
  source_app   text not null default 'tree' check (source_app in ('tree','shadow')),
  created_at   timestamptz not null default now()
);

create table tree.plans (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  week_start   date not null,
  inputs       jsonb not null,
  sessions     jsonb not null,
  generated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

-- ---------------------------------------------------------------------------
-- Bonus points, read by Shadow's weekly score (capped there at 25%)
-- ---------------------------------------------------------------------------
create table tree.bonus_points (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  awarded_on  date not null,          -- the member's local date
  source_type text not null check (source_type in ('workout','full_session','skill_unlock','rank_up','engine_benchmark')),
  source_id   text not null,          -- the session, attempt or rank it came from
  points      int not null check (points > 0),
  created_at  timestamptz not null default now(),
  -- one bonus per source: a workout can never earn twice. Keyed with the type
  -- because a session earns both "workout" and "full_session".
  unique (source_type, source_id)
);
create index bonus_points_user_day_idx on tree.bonus_points (user_id, awarded_on);

-- ---------------------------------------------------------------------------
-- Row-level security: on for every table
-- ---------------------------------------------------------------------------
alter table tree.skills             enable row level security;
alter table tree.skill_edges        enable row level security;
alter table tree.skill_standards    enable row level security;
alter table tree.rank_rules         enable row level security;
alter table tree.profiles           enable row level security;
alter table tree.bodyweight_log     enable row level security;
alter table tree.user_skill_state   enable row level security;
alter table tree.user_ranks         enable row level security;
alter table tree.skill_attempts     enable row level security;
alter table tree.review_assignments enable row level security;
alter table tree.reviews            enable row level security;
alter table tree.workout_sessions   enable row level security;
alter table tree.workout_sets       enable row level security;
alter table tree.workout_photos     enable row level security;
alter table tree.plans              enable row level security;
alter table tree.bonus_points       enable row level security;

-- The map: anyone can read; only the seed loader (service role) writes
grant select on tree.skills, tree.skill_edges, tree.skill_standards, tree.rank_rules to anon, authenticated;
create policy "map is public" on tree.skills          for select using (true);
create policy "map is public" on tree.skill_edges     for select using (true);
create policy "map is public" on tree.skill_standards for select using (true);
create policy "map is public" on tree.rank_rules      for select using (true);

-- Own profile, own weigh-ins
grant select, insert, update on tree.profiles to authenticated;
-- placement_completed_at is only set through tree.complete_placement()
revoke update on tree.profiles from authenticated;
grant update (sex, track, mode, units, timezone, equipment, goal_skills, updated_at) on tree.profiles to authenticated;
create policy "own profile" on tree.profiles for select using (user_id = (select auth.uid()));
create policy "own profile insert" on tree.profiles for insert with check (user_id = (select auth.uid()) and placement_completed_at is null);
create policy "own profile update" on tree.profiles for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete on tree.bodyweight_log to authenticated;
create policy "own weigh-ins" on tree.bodyweight_log for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Skill state, ranks, bonuses: read your own; written only by the app's functions
grant select on tree.user_skill_state, tree.user_ranks, tree.bonus_points to authenticated;
create policy "own skills"  on tree.user_skill_state for select using (user_id = (select auth.uid()));
create policy "own ranks"   on tree.user_ranks       for select using (user_id = (select auth.uid()));
create policy "own bonuses" on tree.bonus_points     for select using (user_id = (select auth.uid()));

-- Videos: you submit your own (always pending); reviewers see only what's routed to them
grant select on tree.skill_attempts to authenticated;
grant insert (user_id, skill_id, target_tier, video_path, recorded_at, best_value) on tree.skill_attempts to authenticated;
create policy "own attempts" on tree.skill_attempts for select using (user_id = (select auth.uid()));
create policy "assigned attempts" on tree.skill_attempts for select using (
  exists (select 1 from tree.review_assignments ra where ra.attempt_id = tree.skill_attempts.id and ra.reviewer_id = (select auth.uid())));
create policy "submit own attempt" on tree.skill_attempts for insert with check (
  user_id = (select auth.uid()) and status = 'pending' and recorded_at > now() - interval '7 days');

grant select on tree.review_assignments to authenticated;
create policy "own assignments" on tree.review_assignments for select using (reviewer_id = (select auth.uid()));

grant select, insert on tree.reviews to authenticated;
create policy "own reviews" on tree.reviews for select using (reviewer_id = (select auth.uid()));
create policy "reviews of my attempts" on tree.reviews for select using (
  exists (select 1 from tree.skill_attempts a where a.id = tree.reviews.attempt_id and a.user_id = (select auth.uid())));
create policy "review when assigned" on tree.reviews for insert with check (
  reviewer_id = (select auth.uid())
  and exists (select 1 from tree.review_assignments ra where ra.attempt_id = tree.reviews.attempt_id and ra.reviewer_id = (select auth.uid())));

-- Workouts: your own
grant select, insert, update, delete on tree.workout_sessions, tree.workout_sets, tree.workout_photos to authenticated;
create policy "own sessions" on tree.workout_sessions for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own sets" on tree.workout_sets for all using (user_id = (select auth.uid())) with check (
  user_id = (select auth.uid())
  and exists (select 1 from tree.workout_sessions s where s.id = session_id and s.user_id = (select auth.uid())));
create policy "own photos" on tree.workout_photos for all using (user_id = (select auth.uid())) with check (
  user_id = (select auth.uid())
  and exists (select 1 from tree.workout_sessions s where s.id = session_id and s.user_id = (select auth.uid())));

-- Plans: read your own; written by the generator (service role)
grant select on tree.plans to authenticated;
create policy "own plans" on tree.plans for select using (user_id = (select auth.uid()));

grant all on all tables in schema tree to service_role;
