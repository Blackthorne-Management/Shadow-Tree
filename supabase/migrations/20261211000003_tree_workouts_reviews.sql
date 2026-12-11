-- Shadow Tree, Phases 3-5: workouts that count, skill videos and their review,
-- Engine benchmarks, and the photo rule shared with Shadow.
-- Everything stays in the `tree` schema. Shadow's tables are only read, never written.

-- ---------------------------------------------------------------------------
-- New columns and tables
-- ---------------------------------------------------------------------------
alter table tree.profiles add column plan_settings jsonb not null default '{}';
grant update (plan_settings) on tree.profiles to authenticated;

alter table tree.skill_attempts
  add column fingerprint text,                 -- file hash, catches reused clips
  add column audit boolean not null default false,  -- picked for the 10% human audit of automatic passes
  add column audited_at timestamptz,
  add column appealed_at timestamptz,
  add column review_note text;
create index skill_attempts_fingerprint_idx on tree.skill_attempts (fingerprint) where fingerprint is not null;
create index skill_attempts_pending_idx on tree.skill_attempts (route, status) where status = 'pending';

-- A workout counts once it has its photo (Tree's own, a Shadow workout photo
-- that day, or an approved skill video that day). counted_at marks that moment.
alter table tree.workout_sessions add column counted_at timestamptz;
alter table tree.workout_sessions add column photo_source text check (photo_source in ('tree', 'shadow', 'video'));

-- Engine benchmarks are reported, not filmed
alter table tree.user_skill_state drop constraint user_skill_state_via_check;
alter table tree.user_skill_state add constraint user_skill_state_via_check check (via in ('placement', 'video', 'implied', 'report'));

create table tree.engine_reports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  session_id  uuid not null references tree.workout_sessions (id) on delete cascade,
  skill_id    text not null references tree.skills (id),
  value       numeric not null check (value > 0),  -- seconds for timed benchmarks, minutes for zone 2, reps for double-unders
  tier        smallint check (tier between 1 and 3), -- what the result met, if anything
  created_at  timestamptz not null default now(),
  check (skill_id like 'E%')
);
create index engine_reports_user_idx on tree.engine_reports (user_id, created_at desc);

-- Coaches and admins review any ring. Managed by the owner (service role). Decision D13.
create table tree.reviewers (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  role     text not null check (role in ('coach', 'admin')),
  added_at timestamptz not null default now()
);

alter table tree.engine_reports enable row level security;
alter table tree.reviewers      enable row level security;
grant select on tree.engine_reports, tree.reviewers to authenticated;
create policy "own reports" on tree.engine_reports for select using (user_id = (select auth.uid()));
create policy "own reviewer row" on tree.reviewers for select using (user_id = (select auth.uid()));

-- Plans: the app may save the plan it built itself when the Edge Function is unreachable (D20)
grant insert, update on tree.plans to authenticated;
create policy "save own plan" on tree.plans for insert with check (user_id = (select auth.uid()));
create policy "update own plan" on tree.plans for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Videos go in through tree.submit_attempt() only, and votes through tree.cast_review()
revoke insert on tree.skill_attempts from authenticated;
revoke insert on tree.reviews from authenticated;

grant all on tree.engine_reports, tree.reviewers to service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function tree.is_coach(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from tree.reviewers where user_id = p_user)
$$;

-- Coaches see every video waiting on a person (peer, coach, audit or appeal)
create policy "coaches see attempts" on tree.skill_attempts for select using (tree.is_coach((select auth.uid())));
create policy "coaches see reviews" on tree.reviews for select using (tree.is_coach((select auth.uid())));

-- Domain rank: the highest ring where the member has passed 3 skills in the
-- domain (2 in domains with fewer than 15 skills). -1 when none yet.
create or replace function tree.domain_rank(p_user uuid, p_domain text)
returns smallint language sql stable security definer set search_path = '' as $$
  with need as (select case when count(*) < 15 then 2 else 3 end as n from tree.skills where domain = p_domain),
       mine as (select cs.ring from tree.counted_skills(p_user) cs where cs.domain = p_domain)
  select coalesce(max(r), -1)::smallint
    from generate_series(0, 5) r
   where (select count(*) from mine where mine.ring >= r) >= (select n from need)
$$;

-- Did the member take a Shadow workout photo that day? (Read-only look at
-- Shadow's workouts table; absent in test databases, so looked up by name.)
create or replace function tree.shadow_photo_on(p_user uuid, p_date date)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v boolean := false;
begin
  if to_regclass('public.workouts') is null then return false; end if;
  execute 'select exists (select 1 from public.workouts where user_id = $1 and entry_date = $2
                            and media_path is not null and status <> ''rejected'')'
     into v using p_user, p_date;
  return v;
end $$;

-- An approved skill video recorded that day doubles as the workout photo
create or replace function tree.video_on(p_user uuid, p_date date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from tree.skill_attempts a
                  where a.user_id = p_user and a.status = 'approved'
                    and (a.recorded_at at time zone coalesce((select timezone from tree.profiles where user_id = p_user), 'UTC'))::date = p_date)
$$;

-- ---------------------------------------------------------------------------
-- Workouts: settle a session once it has its photo
-- ---------------------------------------------------------------------------
-- Marks the session counted and pays the Tree bonuses:
--   +5 for a workout done through Tree, +5 more when every programmed set was logged,
--   one of each per local day (decision D22), and the Engine benchmark bonus (+5, max 2 a week).
create or replace function tree.settle_session(p_session uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  s tree.workout_sessions;
  v_source text;
  v_week date;
  r record;
begin
  select * into s from tree.workout_sessions where id = p_session for update;
  if s.id is null then return false; end if;

  if exists (select 1 from tree.workout_photos where session_id = s.id) then v_source := 'tree';
  elsif tree.shadow_photo_on(s.user_id, s.local_date) then v_source := 'shadow';
  elsif tree.video_on(s.user_id, s.local_date) then v_source := 'video';
  else return false;  -- still a draft
  end if;

  if s.counted_at is null then
    update tree.workout_sessions set counted_at = now(), photo_source = v_source where id = s.id;
  end if;

  -- Only sessions with at least one logged set (or cardio/class minutes) earn the bonus
  if exists (select 1 from tree.workout_sets ws where ws.session_id = s.id
               and (ws.reps is not null or ws.seconds is not null or ws.load_kg is not null))
     or coalesce(s.minutes, 0) > 0 then
    perform tree.award_bonus(s.user_id, 'workout', s.user_id::text || ':' || s.local_date, 5);
    if s.completed_at is not null then
      perform tree.award_bonus(s.user_id, 'full_session', s.user_id::text || ':' || s.local_date, 5);
    end if;
  end if;

  -- Engine benchmarks reported in this session: +5 each, at most 2 per week (Monday start)
  v_week := s.local_date - ((extract(isodow from s.local_date)::int - 1));
  for r in select er.id from tree.engine_reports er where er.session_id = s.id order by er.created_at loop
    if (select count(*) from tree.bonus_points b
          where b.user_id = s.user_id and b.source_type = 'engine_benchmark'
            and b.awarded_on >= v_week and b.awarded_on < v_week + 7) < 2 then
      insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points)
      values (s.user_id, s.local_date, 'engine_benchmark', r.id::text, 5)
      on conflict (source_type, source_id) do nothing;
    end if;
  end loop;

  perform tree.evaluate_rank(s.user_id);
  return true;
end $$;

-- Finish a session: ended, and "completed" when every programmed set was logged
create or replace function tree.finish_session(p_session uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s tree.workout_sessions;
  v_full boolean;
  v_counted boolean;
begin
  select * into s from tree.workout_sessions where id = p_session;
  if s.id is null or s.user_id is distinct from auth.uid() then raise exception 'SESSION_NOT_FOUND'; end if;
  v_full := exists (select 1 from tree.workout_sets where session_id = s.id and prescribed is not null)
        and not exists (select 1 from tree.workout_sets where session_id = s.id and prescribed is not null
                          and reps is null and seconds is null and load_kg is null);
  update tree.workout_sessions
     set ended_at = coalesce(ended_at, now()),
         completed_at = case when v_full then coalesce(completed_at, now()) else completed_at end
   where id = s.id;
  v_counted := tree.settle_session(s.id);
  return jsonb_build_object('completed', v_full, 'counted', v_counted);
end $$;

-- The app calls this on open: sessions whose photo was taken in Shadow later now count too
create or replace function tree.sync_my_sessions()
returns int language plpgsql security definer set search_path = '' as $$
declare v int := 0; r record;
begin
  for r in select id from tree.workout_sessions
            where user_id = auth.uid() and counted_at is null and local_date >= tree.local_today(auth.uid()) - 14 loop
    if tree.settle_session(r.id) then v := v + 1; end if;
  end loop;
  return v;
end $$;

-- Replace the photo trigger: a photo settles its session (and so can complete rank 1)
create or replace function tree.after_photo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tree.settle_session(new.session_id);
  return new;
end $$;

-- An approved skill video settles that day's sessions (it doubles as the photo)
create or replace function tree.after_attempt_approved()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select s.id from tree.workout_sessions s
            where s.user_id = new.user_id and s.counted_at is null
              and s.local_date = (new.recorded_at at time zone coalesce((select timezone from tree.profiles where user_id = new.user_id), 'UTC'))::date loop
    perform tree.settle_session(r.id);
  end loop;
  return new;
end $$;
create trigger skill_attempts_after_approved after update of status on tree.skill_attempts
  for each row when (new.status = 'approved' and old.status is distinct from 'approved')
  execute function tree.after_attempt_approved();

-- Rank 1 counts any counted session (a photo from either app, or a skill video that day)
create or replace function tree.rank_requirement_met(p_user uuid, p_req jsonb)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_total int;
  v_cap int;
  v_ecap int;
  v_min_ring int;
  v_ring int;
  v_need int;
  v_have int;
begin
  if p_req ->> 'special' = 'placement_and_first_workout' then
    return exists (select 1 from tree.profiles where user_id = p_user and placement_completed_at is not null)
       and (exists (select 1 from tree.workout_sessions s where s.user_id = p_user and s.counted_at is not null)
            or exists (select 1 from tree.workout_photos ph
                         join tree.workout_sessions s on s.id = ph.session_id
                        where s.user_id = p_user));
  end if;

  select coalesce(sum(value::int), 0), min(key::int) into v_total, v_min_ring
    from jsonb_each_text(coalesce(p_req -> 'rings', '{}'));
  v_cap  := floor(0.4 * v_total);
  v_ecap := least(v_cap, 2);

  for v_ring in select key::int from jsonb_each_text(coalesce(p_req -> 'rings', '{}')) loop
    select coalesce(sum(value::int), 0) into v_need
      from jsonb_each_text(p_req -> 'rings') where key::int >= v_ring;
    select coalesce(sum(least(case when c.domain = 'E' then v_ecap else v_cap end, c.n)), 0) into v_have
      from (select cs.domain, count(*) as n from tree.counted_skills(p_user) cs
             where cs.ring >= v_ring group by cs.domain) c;
    if v_have < v_need then return false; end if;
  end loop;

  if (p_req ->> 'min_domains') is not null and
     (select count(distinct cs.domain) from tree.counted_skills(p_user) cs where cs.ring >= coalesce(v_min_ring, 0))
       < (p_req ->> 'min_domains')::int then
    return false;
  end if;

  if (p_req ->> 'mastered') is not null and
     (select count(*) filter (where cs.domain <> 'E') + least(count(*) filter (where cs.domain = 'E'), 2)
        from tree.counted_skills(p_user) cs where cs.tier = 3) < (p_req ->> 'mastered')::int then
    return false;
  end if;

  if (p_req ->> 'flex_mob') is not null and
     (select count(*) from tree.counted_skills(p_user) cs where cs.domain in ('F', 'M')) < (p_req ->> 'flex_mob')::int then
    return false;
  end if;

  if p_req ? 'any_of' and not exists (
       select 1 from tree.counted_skills(p_user) cs
        where cs.skill_id in (select jsonb_array_elements_text(p_req -> 'any_of'))) then
    return false;
  end if;

  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Engine benchmarks (self-reported; the session they happen in needs its photo)
-- ---------------------------------------------------------------------------
-- p_value: seconds for timed benchmarks (runs, rows, burpees), minutes for zone 2
-- and jump rope, reps for double-unders, 1 for a finished 4x4 interval session.
-- The result is checked against the member's own standard, Tier III down to I:
--   timed: at or under the time; minutes or reps: at or over;
--   zone 2 "N times in one week": that many qualifying reports in the last 7 days;
--   4x4 intervals "N weeks in a row": a report in each of the last N weeks.
create or replace function tree.report_benchmark(p_session uuid, p_skill text, p_value numeric)
returns smallint language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_sex text;
  v_tier smallint;
  v_id uuid;
  std record;
  v_ok boolean;
  v_n int;
begin
  if v_user is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_skill not like 'E%' or not exists (select 1 from tree.skills where id = p_skill) then raise exception 'NOT_A_BENCHMARK'; end if;
  if not exists (select 1 from tree.workout_sessions where id = p_session and user_id = v_user) then raise exception 'SESSION_NOT_FOUND'; end if;
  if not tree.prereqs_met(v_user, p_skill, true) then raise exception 'SKILL_LOCKED'; end if;
  select coalesce(sex, 'male') into v_sex from tree.profiles where user_id = v_user;

  insert into tree.engine_reports (user_id, session_id, skill_id, value)
  values (v_user, p_session, p_skill, p_value) returning id into v_id;

  for std in select tier, parsed from tree.skill_standards
              where skill_id = p_skill and sex = coalesce(v_sex, 'male') and parsed is not null
              order by tier desc loop
    if p_skill in ('E1', 'E2', 'E3') then
      select count(*) into v_n from tree.engine_reports
       where user_id = v_user and skill_id = p_skill and created_at > now() - interval '7 days'
         and value >= (std.parsed ->> 'minutes')::numeric;
      v_ok := p_value >= (std.parsed ->> 'minutes')::numeric and v_n >= coalesce((std.parsed ->> 'reps')::int, 1);
    elsif p_skill = 'E6' then
      -- weeks in a row (ending this week) with a finished session
      select count(*) into v_n from generate_series(0, 11) w
       where exists (select 1 from tree.engine_reports
                      where user_id = v_user and skill_id = 'E6'
                        and created_at >= date_trunc('week', now()) - make_interval(weeks => w)
                        and created_at <  date_trunc('week', now()) - make_interval(weeks => w - 1))
         and w < coalesce((select min(w2) from generate_series(0, 11) w2
                             where not exists (select 1 from tree.engine_reports
                                                where user_id = v_user and skill_id = 'E6'
                                                  and created_at >= date_trunc('week', now()) - make_interval(weeks => w2)
                                                  and created_at <  date_trunc('week', now()) - make_interval(weeks => w2 - 1))), 12);
      v_ok := v_n >= case when std.tier = 1 then 1 else coalesce((std.parsed ->> 'reps')::int, 1) end;
    elsif std.parsed ? 'time_s' then
      v_ok := p_value <= (std.parsed ->> 'time_s')::numeric;   -- faster is better
    elsif std.parsed ? 'minutes' then
      v_ok := p_value >= (std.parsed ->> 'minutes')::numeric;
    elsif std.parsed ? 'reps' then
      v_ok := p_value >= (std.parsed ->> 'reps')::numeric;
    else
      v_ok := false;
    end if;
    if v_ok then v_tier := std.tier; exit; end if;
  end loop;

  update tree.engine_reports set tier = v_tier where id = v_id;

  if v_tier is not null then
    insert into tree.user_skill_state as s (user_id, skill_id, status, tier, via, best_value, passed_at, last_verified_at)
    values (v_user, p_skill, 'passed', v_tier, 'report', p_value, now(), now())
    on conflict (user_id, skill_id) do update set
      status = 'passed', via = 'report',
      tier = case when s.status = 'passed' then greatest(s.tier, excluded.tier) else excluded.tier end,
      best_value = excluded.best_value, passed_at = coalesce(s.passed_at, now()), last_verified_at = now(), updated_at = now();
  end if;

  perform tree.settle_session(p_session);  -- pays the benchmark bonus if the session has its photo
  perform tree.evaluate_rank(v_user);
  return v_tier;
end $$;

-- ---------------------------------------------------------------------------
-- Skill videos: submit, route, review
-- ---------------------------------------------------------------------------
-- Approve, and pass the skill. The audit sample of automatic passes is picked
-- from the attempt id, so it's random but repeatable (10%).
create or replace function tree.pick_audit(p_attempt uuid)
returns boolean language sql immutable as $$
  select (('x' || substr(md5(p_attempt::text), 1, 8))::bit(32)::int & 2147483647) % 10 = 0
$$;

-- Ask up to 5 peers: members whose domain rank is at the skill's ring or higher. Decision D12.
create or replace function tree.assign_peers(p_attempt uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  a tree.skill_attempts;
  sk tree.skills;
  v int;
begin
  select * into a from tree.skill_attempts where id = p_attempt;
  select * into sk from tree.skills where id = a.skill_id;
  insert into tree.review_assignments (attempt_id, reviewer_id)
  select a.id, p.user_id
    from tree.profiles p
   where p.user_id <> a.user_id
     and tree.domain_rank(p.user_id, sk.domain) >= sk.ring
   order by md5(p.user_id::text || a.id::text)
   limit 5
  on conflict do nothing;
  get diagnostics v = row_count;
  return v;
end $$;

-- Submit a video. Checks: skill open, recorded in the last 7 days, file in the
-- member's own folder, a weigh-in within 14 days for bodyweight-ratio standards,
-- and no reused clip. R0-R2 pass right away (D11), R3-R4 go to peers, R5 to a coach.
create or replace function tree.submit_attempt(
  p_skill text, p_target_tier smallint, p_video_path text, p_recorded_at timestamptz,
  p_best numeric default null, p_fingerprint text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  a tree.skill_attempts;
  v_needs_weight boolean;
begin
  if v_user is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_target_tier not in (1, 3) then raise exception 'BAD_TIER'; end if;
  if p_recorded_at < now() - interval '7 days' or p_recorded_at > now() + interval '5 minutes' then raise exception 'VIDEO_TOO_OLD'; end if;
  if split_part(p_video_path, '/', 1) <> v_user::text then raise exception 'VIDEO_NOT_YOURS'; end if;

  select exists (select 1 from tree.skill_standards st
                  join tree.profiles p on p.user_id = v_user and st.sex = coalesce(p.sex, 'male')
                 where st.skill_id = p_skill and st.parsed ? 'load_bw')
    into v_needs_weight;
  if v_needs_weight and not exists (
       select 1 from tree.bodyweight_log
        where user_id = v_user and logged_on between (p_recorded_at::date - 14) and (p_recorded_at::date + 1)) then
    raise exception 'WEIGH_IN_NEEDED';
  end if;

  insert into tree.skill_attempts (user_id, skill_id, target_tier, video_path, recorded_at, best_value, fingerprint)
  values (v_user, p_skill, p_target_tier, p_video_path, p_recorded_at, p_best, p_fingerprint)
  returning id into v_id;   -- the before-insert trigger routes it and refuses locked skills

  if p_fingerprint is not null and exists (
       select 1 from tree.skill_attempts where fingerprint = p_fingerprint and id <> v_id) then
    update tree.skill_attempts set status = 'rejected', reason_code = 'reused_clip', decided_at = now() where id = v_id;
  else
    select * into a from tree.skill_attempts where id = v_id;
    if a.route = 'auto' then
      update tree.skill_attempts set audit = tree.pick_audit(v_id) where id = v_id;
      perform tree.approve_attempt(v_id, p_target_tier, p_best);
    elsif a.route = 'peer' then
      perform tree.assign_peers(v_id);
    end if;
  end if;

  select * into a from tree.skill_attempts where id = v_id;
  return jsonb_build_object('id', a.id, 'status', a.status, 'route', a.route, 'tier', a.tier_awarded, 'reason', a.reason_code);
end $$;

-- A vote from an assigned peer or a coach.
--   A coach's vote decides. Peers: 3 approvals approve, 2 re-record votes send it back,
--   2 rejects reject it. Audits and appeals take a coach.
create or replace function tree.cast_review(p_attempt uuid, p_vote text, p_reason text default null, p_tier smallint default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  a tree.skill_attempts;
  v_coach boolean;
  v_ok int; v_rr int; v_rj int;
begin
  if v_me is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_vote not in ('approve', 're_record', 'reject') then raise exception 'BAD_VOTE'; end if;
  if p_vote <> 'approve' and p_reason is null then raise exception 'REASON_NEEDED'; end if;
  select * into a from tree.skill_attempts where id = p_attempt for update;
  if a.id is null then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if a.user_id = v_me then raise exception 'OWN_VIDEO'; end if;
  v_coach := tree.is_coach(v_me);

  -- Audit of an automatic pass: a coach confirms it or takes it back
  if a.status = 'approved' and a.audit and a.audited_at is null then
    if not v_coach then raise exception 'COACH_ONLY'; end if;
    insert into tree.reviews (attempt_id, reviewer_id, vote, reason_code) values (a.id, v_me, p_vote, p_reason)
    on conflict (attempt_id, reviewer_id) do update set vote = excluded.vote, reason_code = excluded.reason_code;
    update tree.skill_attempts set audited_at = now() where id = a.id;
    if p_vote <> 'approve' then perform tree.revoke_attempt(a.id, coalesce(p_reason, 'form_fault')); return 'revoked'; end if;
    return 'confirmed';
  end if;

  if a.status <> 'pending' then raise exception 'ATTEMPT_ALREADY_DECIDED'; end if;
  if not v_coach then
    if a.route <> 'peer' or a.appealed_at is not null then raise exception 'COACH_ONLY'; end if;
    if not exists (select 1 from tree.review_assignments where attempt_id = a.id and reviewer_id = v_me) then raise exception 'NOT_ASSIGNED'; end if;
  end if;

  insert into tree.reviews (attempt_id, reviewer_id, vote, reason_code) values (a.id, v_me, p_vote, p_reason)
  on conflict (attempt_id, reviewer_id) do update set vote = excluded.vote, reason_code = excluded.reason_code, created_at = now();

  if v_coach then
    if p_vote = 'approve' then perform tree.approve_attempt(a.id, coalesce(p_tier, a.target_tier)); return 'approved'; end if;
    perform tree.decline_attempt(a.id, case when p_vote = 'reject' then 'rejected' else 're_record' end, p_reason);
    return case when p_vote = 'reject' then 'rejected' else 're_record' end;
  end if;

  select count(*) filter (where vote = 'approve'), count(*) filter (where vote = 're_record'), count(*) filter (where vote = 'reject')
    into v_ok, v_rr, v_rj from tree.reviews where attempt_id = a.id;
  if v_ok >= 3 then perform tree.approve_attempt(a.id, a.target_tier); return 'approved'; end if;
  if v_rj >= 2 then perform tree.decline_attempt(a.id, 'rejected', p_reason); return 'rejected'; end if;
  if v_rr >= 2 then perform tree.decline_attempt(a.id, 're_record', p_reason); return 're_record'; end if;
  return 'pending';
end $$;

-- Take back an automatic pass after a failed audit: the skill (and the passes it
-- implied) go back to "claimed" so training stays open, and its unlock bonus is
-- removed. Ranks already earned stay (ranks are never taken away).
create or replace function tree.revoke_attempt(p_attempt uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare a tree.skill_attempts;
begin
  select * into a from tree.skill_attempts where id = p_attempt for update;
  update tree.skill_attempts set status = 'rejected', reason_code = p_reason, decided_at = now() where id = a.id;
  update tree.user_skill_state
     set status = 'claimed', tier = 1, via = 'placement', passed_at = null, last_verified_at = null, updated_at = now()
   where user_id = a.user_id and attempt_id = a.id;
  delete from tree.bonus_points where source_type = 'skill_unlock' and source_id = a.id::text;
end $$;

-- One appeal per rejected video; it goes to a coach
create or replace function tree.appeal_attempt(p_attempt uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update tree.skill_attempts
     set status = 'pending', route = 'coach', appealed_at = now(), decided_at = null
   where id = p_attempt and user_id = auth.uid() and status = 'rejected' and appealed_at is null
     and coalesce(reason_code, '') <> 'reused_clip';
  if not found then raise exception 'CANNOT_APPEAL'; end if;
end $$;

-- What a reviewer should look at: assigned peer videos, plus for coaches every
-- video waiting on a person (R5, appeals) and automatic passes picked for audit.
create or replace function tree.review_queue()
returns table (attempt_id uuid, skill_id text, skill_name text, ring smallint, target_tier smallint,
               video_path text, recorded_at timestamptz, kind text, my_vote text, camera text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.skill_id, sk.name, sk.ring, a.target_tier, a.video_path, a.recorded_at,
         case when a.status = 'approved' then 'audit' when a.appealed_at is not null then 'appeal' else a.route end,
         (select r.vote from tree.reviews r where r.attempt_id = a.id and r.reviewer_id = auth.uid()),
         sk.camera
    from tree.skill_attempts a
    join tree.skills sk on sk.id = a.skill_id
   where a.user_id <> auth.uid()
     and ((a.status = 'pending' and (
             exists (select 1 from tree.review_assignments ra where ra.attempt_id = a.id and ra.reviewer_id = auth.uid())
             or (tree.is_coach(auth.uid()) and a.route in ('peer', 'coach'))))
          or (a.status = 'approved' and a.audit and a.audited_at is null and tree.is_coach(auth.uid())))
   order by a.created_at
$$;

-- ---------------------------------------------------------------------------
-- One call for the app's home screen
-- ---------------------------------------------------------------------------
create or replace function tree.my_overview()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'rank', (select coalesce(max(rank), 0) from tree.user_ranks where user_id = auth.uid()),
    'domain_ranks', (select jsonb_object_agg(d, tree.domain_rank(auth.uid(), d))
                       from unnest(array['P','H','V','L','C','G','A','F','M','X','E']) d),
    'bonus_this_week', (select coalesce(sum(points), 0) from tree.bonus_points
                         where user_id = auth.uid()
                           and awarded_on >= tree.local_today(auth.uid()) - (extract(isodow from tree.local_today(auth.uid()))::int - 1)),
    'placement_done', (select placement_completed_at is not null from tree.profiles where user_id = auth.uid()),
    'counted_sessions', (select count(*) from tree.workout_sessions where user_id = auth.uid() and counted_at is not null),
    'is_coach', tree.is_coach(auth.uid())
  )
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema tree from public, anon, authenticated;
grant execute on function
  tree.my_skill_tree(), tree.complete_placement(jsonb), tree.my_rank(), tree.my_overview(),
  tree.finish_session(uuid), tree.sync_my_sessions(), tree.report_benchmark(uuid, text, numeric),
  tree.submit_attempt(text, smallint, text, timestamptz, numeric, text),
  tree.cast_review(uuid, text, text, smallint), tree.appeal_attempt(uuid), tree.review_queue()
  to authenticated;
-- RLS policies and the helpers they rely on
grant execute on function tree.local_today(uuid), tree.is_dimmed(smallint, timestamptz, timestamptz), tree.is_coach(uuid) to authenticated;
grant execute on all functions in schema tree to service_role;
