-- Shadow Tree: unlocking, implied passes, rust, ranks and bonus points.
-- Every function sets an empty search_path and names schemas in full.

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
create or replace function tree.local_today(p_user uuid)
returns date language sql stable set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from tree.profiles where user_id = p_user), 'UTC'))::date
$$;

-- Rust: a Mastered skill not trained or re-verified in 90 days dims.
-- It keeps its tier and keeps its children unlocked; it just stops counting
-- toward the next rank until it's trained or re-verified.
create or replace function tree.is_dimmed(p_tier smallint, p_verified timestamptz, p_trained timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select p_tier = 3
     and greatest(coalesce(p_verified, '-infinity'), coalesce(p_trained, '-infinity')) < now() - interval '90 days'
$$;

-- Are a skill's prerequisites met? Every group must be met; an either/or group
-- by any one option. A mastery edge needs the parent at Tier III.
-- p_include_claims: placement claims count (for training and filming), or only passes.
create or replace function tree.prereqs_met(p_user uuid, p_skill text, p_include_claims boolean default true)
returns boolean language sql stable set search_path = '' as $$
  select not exists (
    select 1
      from (select coalesce(e.or_group, e.parent) as grp,
                   bool_or(s.tier is not null
                           and s.tier >= case when e.kind = 'mastery' then 3 else 1 end
                           and (p_include_claims or s.status = 'passed')) as ok
              from tree.skill_edges e
              left join tree.user_skill_state s on s.user_id = p_user and s.skill_id = e.parent
             where e.child = p_skill and e.kind in ('hard', 'mastery')
             group by 1) g
     where not g.ok)
$$;

-- Ancestors in the same domain, which a pass on this skill also passes.
-- Tier III where the edge is a mastery gate, else Tier I.
create or replace function tree.implied_ancestors(p_skill text)
returns table (skill_id text, tier smallint) language sql stable set search_path = '' as $$
  with recursive up (skill_id, tier) as (
    select e.parent, case when e.kind = 'mastery' then 3 else 1 end
      from tree.skill_edges e
      join tree.skills c on c.id = e.child
      join tree.skills p on p.id = e.parent
     where e.child = p_skill and e.kind in ('hard', 'mastery') and p.domain = c.domain
    union
    select e.parent, case when e.kind = 'mastery' then 3 else 1 end
      from up
      join tree.skill_edges e on e.child = up.skill_id
      join tree.skills c on c.id = e.child
      join tree.skills p on p.id = e.parent
     where e.kind in ('hard', 'mastery') and p.domain = c.domain
  )
  select up.skill_id, max(up.tier)::smallint from up group by up.skill_id
$$;

-- ---------------------------------------------------------------------------
-- The tree as one member sees it
-- ---------------------------------------------------------------------------
create or replace function tree.skill_tree_for(p_user uuid)
returns table (skill_id text, status text, tier smallint, dimmed boolean)
language sql stable security definer set search_path = '' as $$
  select sk.id,
         case when st.status = 'passed' and tree.is_dimmed(st.tier, st.last_verified_at, st.last_trained_at) then 'dimmed'
              when st.status is not null then st.status
              when tree.prereqs_met(p_user, sk.id, true) then 'available'
              else 'locked' end,
         st.tier,
         coalesce(st.status = 'passed' and tree.is_dimmed(st.tier, st.last_verified_at, st.last_trained_at), false)
    from tree.skills sk
    left join tree.user_skill_state st on st.user_id = p_user and st.skill_id = sk.id
   where not (sk.mode = 'FW'
              and coalesce((select pr.mode from tree.profiles pr where pr.user_id = p_user), 'hybrid') = 'calisthenics')
   order by sk.domain, sk.ring, sk.id
$$;

-- For the app: the signed-in member's tree. Calisthenics-only mode hides FW skills.
create or replace function tree.my_skill_tree()
returns table (skill_id text, status text, tier smallint, dimmed boolean)
language sql stable security definer set search_path = '' as $$
  select * from tree.skill_tree_for(auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Bonus points (Shadow adds them to the weekly score, capped at 25%)
-- ---------------------------------------------------------------------------
create or replace function tree.award_bonus(p_user uuid, p_type text, p_source text, p_points int)
returns void language sql security definer set search_path = '' as $$
  insert into tree.bonus_points (user_id, awarded_on, source_type, source_id, points)
  values (p_user, tree.local_today(p_user), p_type, p_source, p_points)
  on conflict (source_type, source_id) do nothing
$$;

-- ---------------------------------------------------------------------------
-- Placement: claims. Claimed skills open the next skills for training, but
-- earn no points and don't count toward rank until a video verifies them.
-- ---------------------------------------------------------------------------
create or replace function tree.claim_skills_for(p_user uuid, p_claims jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c jsonb;
  v_skill text;
  v_tier smallint;
begin
  for c in select * from jsonb_array_elements(coalesce(p_claims, '[]')) loop
    v_skill := c ->> 'skill';
    v_tier  := coalesce((c ->> 'tier')::smallint, 1);
    if not exists (select 1 from tree.skills where id = v_skill) then raise exception 'UNKNOWN_SKILL %', v_skill; end if;
    if v_tier not in (1, 3) then raise exception 'BAD_TIER'; end if;
    insert into tree.user_skill_state (user_id, skill_id, status, tier, via)
    select p_user, x.skill_id, 'claimed', x.tier, 'placement'
      from (select v_skill as skill_id, v_tier as tier
            union all
            select a.skill_id, a.tier from tree.implied_ancestors(v_skill) a) x
    on conflict (user_id, skill_id) do update
      set tier = greatest(tree.user_skill_state.tier, excluded.tier), updated_at = now()
      where tree.user_skill_state.status = 'claimed';   -- a claim never touches a pass
  end loop;
end $$;

-- Onboarding's last step: record the claims and mark placement done.
-- p_claims: [{"skill": "V4", "tier": 1}, ...]
create or replace function tree.complete_placement(p_claims jsonb)
returns smallint language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'NOT_SIGNED_IN'; end if;
  insert into tree.profiles (user_id) values (v_user) on conflict (user_id) do nothing;
  perform tree.claim_skills_for(v_user, p_claims);
  update tree.profiles set placement_completed_at = coalesce(placement_completed_at, now()), updated_at = now()
   where user_id = v_user;
  return tree.evaluate_rank(v_user);
end $$;

-- ---------------------------------------------------------------------------
-- Passing a skill (approved video)
-- ---------------------------------------------------------------------------
-- Passes the skill and its same-domain ancestors. Never lowers a tier.
create or replace function tree.apply_pass(p_user uuid, p_skill text, p_tier smallint, p_attempt uuid, p_best numeric)
returns void language sql security definer set search_path = '' as $$
  insert into tree.user_skill_state as s
    (user_id, skill_id, status, tier, via, best_value, attempt_id, passed_at, last_verified_at)
  select p_user, x.skill_id, 'passed', x.tier,
         case when x.skill_id = p_skill then 'video' else 'implied' end,
         case when x.skill_id = p_skill then p_best end,
         p_attempt, now(), now()
    from (select p_skill as skill_id, p_tier as tier
          union all
          select a.skill_id, a.tier from tree.implied_ancestors(p_skill) a) x
  on conflict (user_id, skill_id) do update set
    status           = 'passed',
    tier             = case when s.status = 'passed' then greatest(s.tier, excluded.tier) else excluded.tier end,
    via              = case when s.status = 'passed' and excluded.via = 'implied' then s.via else excluded.via end,
    best_value       = coalesce(excluded.best_value, s.best_value),
    attempt_id       = excluded.attempt_id,
    passed_at        = coalesce(s.passed_at, now()),
    last_verified_at = now(),
    updated_at       = now()
$$;

-- A reviewer (or the automatic check) approves a video. Phase 4 calls this
-- from the review flow; only the service role may call it directly.
create or replace function tree.approve_attempt(p_attempt uuid, p_tier smallint default null, p_best numeric default null)
returns smallint language plpgsql security definer set search_path = '' as $$
declare
  a tree.skill_attempts;
  v_tier smallint;
  v_ring smallint;
  v_was_passed boolean;
begin
  select * into a from tree.skill_attempts where id = p_attempt for update;
  if a.id is null then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if a.status <> 'pending' then raise exception 'ATTEMPT_ALREADY_DECIDED'; end if;
  if not tree.prereqs_met(a.user_id, a.skill_id, true) then raise exception 'PREREQUISITES_NOT_MET'; end if;
  v_tier := coalesce(p_tier, a.target_tier);
  if v_tier not between 1 and 3 then raise exception 'BAD_TIER'; end if;

  v_was_passed := exists (select 1 from tree.user_skill_state
                           where user_id = a.user_id and skill_id = a.skill_id and status = 'passed');
  update tree.skill_attempts
     set status = 'approved', tier_awarded = v_tier, best_value = coalesce(p_best, best_value), decided_at = now()
   where id = a.id;
  perform tree.apply_pass(a.user_id, a.skill_id, v_tier, a.id, coalesce(p_best, a.best_value));

  -- Unlock bonus: the filmed skill only (implied passes earn nothing), first pass only
  if not v_was_passed then
    select ring into v_ring from tree.skills where id = a.skill_id;
    perform tree.award_bonus(a.user_id, 'skill_unlock', a.id::text, (array[5, 10, 20, 35, 60, 100])[v_ring + 1]);
  end if;

  perform tree.evaluate_rank(a.user_id);
  return v_tier;
end $$;

-- Re-record (with a reason code) or reject.
create or replace function tree.decline_attempt(p_attempt uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('re_record', 'rejected') then raise exception 'BAD_STATUS'; end if;
  update tree.skill_attempts set status = p_status, reason_code = p_reason, decided_at = now()
   where id = p_attempt and status = 'pending';
  if not found then raise exception 'ATTEMPT_NOT_PENDING'; end if;
end $$;

-- New video: route it by ring and refuse skills the member can't test yet.
create or replace function tree.before_attempt()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ring smallint; v_mode text;
begin
  select ring, mode into v_ring, v_mode from tree.skills where id = new.skill_id;
  if v_mode = 'FW' and coalesce((select mode from tree.profiles where user_id = new.user_id), 'hybrid') = 'calisthenics' then
    raise exception 'SKILL_HIDDEN_IN_CALISTHENICS_MODE';
  end if;
  if not tree.prereqs_met(new.user_id, new.skill_id, true) then raise exception 'SKILL_LOCKED'; end if;
  new.status := 'pending';
  new.route  := case when v_ring <= 2 then 'auto' when v_ring <= 4 then 'peer' else 'coach' end;
  return new;
end $$;
create trigger skill_attempts_before_insert before insert on tree.skill_attempts
  for each row execute function tree.before_attempt();

-- Logging a set of a skill counts as training it (keeps rust away)
create or replace function tree.after_set_logged()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.skill_id is not null then
    update tree.user_skill_state set last_trained_at = now()
     where user_id = new.user_id and skill_id = new.skill_id;
  end if;
  return new;
end $$;
create trigger workout_sets_after_insert after insert on tree.workout_sets
  for each row execute function tree.after_set_logged();

-- A workout's photo can complete rank 1 (placement + first workout with its photo)
create or replace function tree.after_photo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tree.evaluate_rank(new.user_id);
  return new;
end $$;
create trigger workout_photos_after_insert after insert on tree.workout_photos
  for each row execute function tree.after_photo();

-- ---------------------------------------------------------------------------
-- Ranks
-- ---------------------------------------------------------------------------
-- Skills that count toward rank: passed (not just claimed), not dimmed, and
-- not hidden by calisthenics-only mode.
create or replace function tree.counted_skills(p_user uuid)
returns table (skill_id text, domain text, ring smallint, tier smallint)
language sql stable security definer set search_path = '' as $$
  select sk.id, sk.domain, sk.ring, st.tier
    from tree.user_skill_state st
    join tree.skills sk on sk.id = st.skill_id
   where st.user_id = p_user and st.status = 'passed'
     and not tree.is_dimmed(st.tier, st.last_verified_at, st.last_trained_at)
     and not (sk.mode = 'FW'
              and coalesce((select pr.mode from tree.profiles pr where pr.user_id = p_user), 'hybrid') = 'calisthenics')
$$;

-- Does a member meet one rank requirement?
--   rings:       {"1": 8, "2": 3} = 8 R1 + 3 R2 skills, distinct, where a higher-ring
--                skill may fill a lower-ring slot
--   min_domains: the counted skills come from at least this many domains
--   balance:     no domain supplies more than 40% of the ring total (rounded down)
--   engine cap:  self-reported Engine skills count for at most 2
--   mastered:    this many Tier III skills (Engine capped at 2 here too)
--   flex_mob:    this many Flexibility or Mobility skills
--   any_of:      at least one of these skills, e.g. ["F9", "F10"]
--   special "placement_and_first_workout": rank 1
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
       and exists (select 1 from tree.workout_photos ph
                     join tree.workout_sessions s on s.id = ph.session_id
                    where s.user_id = p_user);
  end if;

  select coalesce(sum(value::int), 0), min(key::int) into v_total, v_min_ring
    from jsonb_each_text(coalesce(p_req -> 'rings', '{}'));
  v_cap  := floor(0.4 * v_total);
  v_ecap := least(v_cap, 2);

  -- Ring counts, checked from each ring in the requirement downward:
  -- skills at ring >= r must cover every slot at ring >= r.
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

-- Climb the ladder one rank at a time from the current rank. Ranks already
-- earned are never taken away. Each rank-up earns a bonus.
create or replace function tree.evaluate_rank(p_user uuid)
returns smallint language plpgsql security definer set search_path = '' as $$
declare
  v_rank smallint;
  r tree.rank_rules;
begin
  select coalesce(max(rank), 0) into v_rank from tree.user_ranks where user_id = p_user;
  for r in select * from tree.rank_rules where rank > v_rank order by rank loop
    exit when not tree.rank_requirement_met(p_user, r.requirement);
    insert into tree.user_ranks (user_id, rank) values (p_user, r.rank) on conflict do nothing;
    perform tree.award_bonus(p_user, 'rank_up', p_user::text || ':' || r.rank, 50);
    v_rank := r.rank;
  end loop;
  return v_rank;
end $$;

-- For the app: current rank with the name for the member's ladder
create or replace function tree.my_rank()
returns table (rank smallint, name text, kanji text, meaning text)
language sql stable security definer set search_path = '' as $$
  select r.rank,
         case when p.sex = 'female' then r.name_female else r.name_male end,
         case when p.sex = 'female' then r.kanji_female else r.kanji_male end,
         case when p.sex = 'female' then r.meaning_female else r.meaning_male end
    from tree.user_ranks ur
    join tree.rank_rules r on r.rank = ur.rank
    left join tree.profiles p on p.user_id = ur.user_id
   where ur.user_id = auth.uid()
   order by ur.rank desc
   limit 1
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema tree from public, anon, authenticated;
grant execute on function tree.my_skill_tree(), tree.complete_placement(jsonb), tree.my_rank() to authenticated;
-- RLS policies and the helpers they rely on
grant execute on function tree.local_today(uuid), tree.is_dimmed(smallint, timestamptz, timestamptz) to authenticated;
grant execute on all functions in schema tree to service_role;
alter default privileges in schema tree revoke execute on functions from public;
