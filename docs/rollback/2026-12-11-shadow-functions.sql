-- Rollback backup: live definitions of the 8 Shadow functions that the Shadow
-- migration 20261211000065_tree_bonus_points.sql patches, taken from the live
-- database on 2026-12-11 (refreshed after mentor_badges was merged into Shadow main),
-- before the Shadow change was applied.
--
-- To roll back: paste this whole file into the Supabase SQL editor and run it.
-- Then drop the column: alter table public.weekly_scores drop column tree_bonus_points;
--
-- Verified: md5 of string_agg(pg_get_functiondef(oid) || E';\n', E'\n' order by proname)
-- for these 8 functions on live = 4b264d61e1d5d10814a44e841894c977 (34,933 bytes),
-- identical to the body below. The first 7 are unchanged since the first backup
-- (md5 2f1fd05d949528f203a457ff7124d660); mentor_digests was added.
-- Live already includes Shadow migration 64 (mentor_badges), now merged into main.

CREATE OR REPLACE FUNCTION public.award_badges(p_user uuid, p_full boolean DEFAULT false, p_silent boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_p       public.profiles;
  v_start   date := public.program_start();
  v_cycle   text;
  v_today   date;
  v_n       int := 0;
  v_cnt     int;
  v_arr     text[];
  v_done    boolean;
  v_winner  uuid;
  v_top_all boolean;
  v_cohort  int;
  rd        record;
  rm        record;
  rc        record;
  v_red     constant numeric := 0.6 * 1049;
  v_green   constant numeric := 0.8 * 1049;
begin
  if not public.badge_eligible(p_user) then return 0; end if;
  select * into v_p from public.profiles where id = p_user;
  v_cycle := 'cycle:' || v_start;
  v_today := public.local_today(p_user);

  if exists (select 1 from public.daily_entries where user_id = p_user) then
    v_n := v_n + public.badge_give(p_user, 'first_steps', array['ever'], p_silent);
  end if;
  if exists (select 1 from (select distinct entry_date d from public.daily_entries where user_id = p_user) x
              where exists (select 1 from public.daily_entries e where e.user_id = p_user and e.entry_date = x.d - 1)
                and exists (select 1 from public.daily_entries e where e.user_id = p_user and e.entry_date = x.d - 2)) then
    v_n := v_n + public.badge_give(p_user, 'streak_starter', array['ever'], p_silent);
  end if;
  select array_agg('day:' || d) into v_arr from (
    select e.entry_date d from public.daily_entries e join public.goals g on g.id = e.goal_id
     where e.user_id = p_user and g.category in ('gym', 'refraining', 'custom_1', 'custom_2', 'custom_3')
       and g.category_point_max > 0 and e.value_reported > 0
     group by e.entry_date having count(distinct g.category) = 5) x;
  v_n := v_n + public.badge_give(p_user, 'perfect_day', v_arr, p_silent);
  select array_agg('day:' || entry_date) into v_arr from (
    select entry_date from public.workouts
     where user_id = p_user and status in ('approved', 'exception_accepted')
     group by entry_date having count(*) >= 2) x;
  v_n := v_n + public.badge_give(p_user, 'two_a_day', v_arr, p_silent);
  v_n := v_n + public.badge_give(p_user, 'bonus_hunter', public.badge_day_runs(array(
    select ch.challenge_date from public.bonus_completions c
      join public.bonus_challenges ch on ch.id = c.bonus_challenge_id
     where c.user_id = p_user and c.completed), 7), p_silent);
  if v_start is not null and exists (select 1 from public.daily_entries where user_id = p_user and entry_date = v_start) then
    v_n := v_n + public.badge_give(p_user, 'fresh_start', array[v_cycle], p_silent);
  end if;

  select count(*) into v_cnt from public.messages where user_id = p_user and channel in ('cohort', 'global');
  if v_cnt >= 1 then v_n := v_n + public.badge_give(p_user, 'chatterbox', array['ever'], p_silent); end if;
  if v_cnt >= 10 then v_n := v_n + public.badge_give(p_user, 'team_player', array['ever'], p_silent); end if;
  if v_cnt >= 50 then v_n := v_n + public.badge_give(p_user, 'brotherhood', array['ever'], p_silent); end if;

  if v_start is not null and exists (select 1 from public.goals where user_id = p_user and status = 'approved') then
    v_n := v_n + public.badge_give(p_user, 'goal_setter', array[v_cycle], p_silent);
  end if;
  if exists (select 1 from public.punishments where user_id = p_user and proof_status = 'accepted') then
    v_n := v_n + public.badge_give(p_user, 'proof_in_hand', array['ever'], p_silent);
  end if;

  for rd in
    select distinct e.entry_date d from public.daily_entries e
     where e.user_id = p_user and (p_full or e.entry_date = v_today)
  loop
    select count(*) into v_cohort from public.profiles mm
     where mm.cohort_id = v_p.cohort_id and mm.mode = 'cohort' and (mm.role = 'participant' or (mm.role = 'admin' and mm.mentor_participates)) and mm.status = 'active'
       and not mm.is_test
       and (mm.activated_at at time zone mm.timezone)::date <= rd.d;
    continue when v_cohort < 3;
    continue when exists (
      select 1 from public.profiles mm
       where mm.cohort_id = v_p.cohort_id and mm.mode = 'cohort' and (mm.role = 'participant' or (mm.role = 'admin' and mm.mentor_participates)) and mm.status = 'active'
       and not mm.is_test
         and (mm.activated_at at time zone mm.timezone)::date <= rd.d
         and not exists (select 1 from public.daily_entries e where e.user_id = mm.id and e.entry_date = rd.d));
    v_n := v_n + public.badge_give(p_user, 'squad_goals', array['week:' || public.week_start(rd.d)], p_silent);
    if not p_full then
      for rm in
        select mm.id from public.profiles mm
         where mm.cohort_id = v_p.cohort_id and mm.id <> p_user and public.badge_eligible(mm.id)
      loop
        if public.badge_give(rm.id, 'squad_goals', array['week:' || public.week_start(rd.d)], p_silent) > 0
           and not p_silent then
          perform public.badge_notify(rm.id);
        end if;
      end loop;
    end if;
  end loop;

  if p_full then
    create temp table if not exists badge_weeks (w date primary key, tp numeric, cs jsonb, days int) on commit drop;
    truncate badge_weeks;
    insert into badge_weeks
    select ws.week_start_date, ws.total_points, ws.category_scores,
           (select count(distinct e.entry_date)::int from public.daily_entries e
             where e.user_id = p_user and e.entry_date between ws.week_start_date and ws.week_start_date + 6)
      from public.weekly_scores ws
     where ws.user_id = p_user and ws.finalized;

    v_n := v_n + public.badge_give(p_user, 'full_week', array(select 'week:' || w from badge_weeks where days = 7), p_silent);
    v_n := v_n + public.badge_give(p_user, 'green_week', array(select 'week:' || w from badge_weeks where tp >= v_green), p_silent);
    v_n := v_n + public.badge_give(p_user, 'perfect_week', array(select 'week:' || w from badge_weeks where tp >= 1049), p_silent);
    v_n := v_n + public.badge_give(p_user, 'gym_rat', array(select 'week:' || w from badge_weeks where public.badge_full(cs, 'gym')), p_silent);
    v_n := v_n + public.badge_give(p_user, 'clean_week', array(select 'week:' || w from badge_weeks where public.badge_full(cs, 'refraining')), p_silent);
    v_n := v_n + public.badge_give(p_user, 'bookworm', array(select 'week:' || w from badge_weeks where public.badge_full(cs, 'custom_1')), p_silent);
    for rc in select k, n from (values ('goal_crusher', 1), ('double_crusher', 2), ('triple_threat', 3)) v(k, n) loop
      v_n := v_n + public.badge_give(p_user, rc.k, array(
        select 'week:' || w from badge_weeks
         where public.badge_full(cs, 'custom_1')::int + public.badge_full(cs, 'custom_2')::int
               + public.badge_full(cs, 'custom_3')::int >= rc.n), p_silent);
    end loop;
    v_n := v_n + public.badge_give(p_user, 'comeback_kid', array(
      select 'week:' || b.w from badge_weeks b join badge_weeks prev on prev.w = b.w - 7
       where b.tp >= v_green and prev.tp < v_red), p_silent);
    v_n := v_n + public.badge_give(p_user, 'gym_beast',
      public.badge_week_runs(array(select w from badge_weeks where public.badge_full(cs, 'gym')), 4), p_silent);
    v_n := v_n + public.badge_give(p_user, 'unshakeable',
      public.badge_week_runs(array(select w from badge_weeks where tp >= v_green), 4), p_silent);
    v_n := v_n + public.badge_give(p_user, 'clean_plate',
      public.badge_week_runs(array(select w from badge_weeks where public.badge_full(cs, 'custom_2')), 4), p_silent);
    v_n := v_n + public.badge_give(p_user, 'clean_sweep',
      public.badge_week_runs(array(select w from badge_weeks
        where public.badge_full(cs, 'gym') and public.badge_full(cs, 'refraining') and public.badge_full(cs, 'custom_1')
          and public.badge_full(cs, 'custom_2') and public.badge_full(cs, 'custom_3')), 4), p_silent);

    v_n := v_n + public.badge_give(p_user, 'clean_slate', array(
      select distinct 'week:' || (select min(b.w) from badge_weeks b
                                   where b.w > (i.created_at at time zone v_p.timezone)::date
                                     and not exists (select 1 from public.punishments pu
                                                      where pu.user_id = p_user and pu.week_start_date = b.w))
        from public.infractions i where i.user_id = p_user), p_silent);

    v_n := v_n + public.badge_give(p_user, 'no_excuses', array(
      select 'week:' || b.w from badge_weeks b join badge_weeks prev on prev.w = b.w - 7
       where prev.tp < v_red and b.days = 7
         and exists (select 1 from public.punishments pu where pu.user_id = p_user and pu.week_start_date = prev.w)
         and not exists (select 1 from public.punishments pu
                          where pu.user_id = p_user and pu.week_start_date = prev.w
                            and (pu.proof_submitted_at is null
                                 or pu.proof_submitted_at >= (b.w + 7)::timestamp at time zone v_p.timezone))), p_silent);

    if v_start is not null then
      if v_p.rank_level >= 2 then v_n := v_n + public.badge_give(p_user, 'level_up', array[v_cycle], p_silent); end if;
      if v_p.rank_level >= 3 then v_n := v_n + public.badge_give(p_user, 'getting_serious', array[v_cycle], p_silent); end if;
      if v_p.rank_level >= 5 then v_n := v_n + public.badge_give(p_user, 'halfway_there', array[v_cycle], p_silent); end if;
      if v_p.rank_level >= 6 then v_n := v_n + public.badge_give(p_user, 'level_6', array[v_cycle], p_silent); end if;
      if v_p.rank_level >= 7 then v_n := v_n + public.badge_give(p_user, 'level_7', array[v_cycle], p_silent); end if;
      if v_p.rank_level >= 8 then v_n := v_n + public.badge_give(p_user, 'level_8', array[v_cycle], p_silent); end if;
      if v_p.rank_level >= 9 then v_n := v_n + public.badge_give(p_user, 'level_9', array[v_cycle], p_silent); end if;
      if v_p.rank_level >= 10 then
        v_n := v_n + public.badge_give(p_user, 'the_eclipse', array[v_cycle], p_silent);
        v_n := v_n + public.badge_give(p_user, 'first_eclipse', array['global'], p_silent);
      end if;

      if (select count(*) from badge_weeks where w in (v_start, v_start + 7) and tp >= v_red) = 2 then
        v_n := v_n + public.badge_give(p_user, 'consistent_starter', array[v_cycle], p_silent);
      end if;
      if exists (select 1 from badge_weeks where w = v_start + 28)
         and (select coalesce(sum(tp), 0) from badge_weeks where w between v_start and v_start + 28) >= v_green * 5 then
        v_n := v_n + public.badge_give(p_user, 'halfway_hero', array[v_cycle], p_silent);
      end if;
      if (select count(distinct ch.challenge_date) from public.bonus_completions c
            join public.bonus_challenges ch on ch.id = c.bonus_challenge_id
           where c.user_id = p_user and c.completed and ch.challenge_date between v_start and v_start + 69) >= 20 then
        v_n := v_n + public.badge_give(p_user, 'bonus_streak', array[v_cycle], p_silent);
      end if;
      if (select count(*) from badge_weeks where w between v_start and v_start + 63
            and public.badge_full(cs, 'gym') and public.badge_full(cs, 'refraining') and public.badge_full(cs, 'custom_1')
            and public.badge_full(cs, 'custom_2') and public.badge_full(cs, 'custom_3')) >= 2 then
        v_n := v_n + public.badge_give(p_user, 'all_rounder', array[v_cycle], p_silent);
      end if;
      if (select count(*) from badge_weeks where w between v_start and v_start + 63
            and public.badge_cohort_top(p_user, w)) >= 3 then
        v_n := v_n + public.badge_give(p_user, 'cohort_mvp', array[v_cycle], p_silent);
      end if;

      for rc in select * from public.ultimate_cuts() loop
        if rc.cut_week = 6 and p_user = any(rc.survivors) then
          v_n := v_n + public.badge_give(p_user, 'bracket_survivor', array[v_cycle], p_silent);
        end if;
      end loop;
      select (p_user = any(survivors)) into v_done from public.ultimate_cuts() where keep_target <= 4 order by cut_week limit 1;
      if v_done then v_n := v_n + public.badge_give(p_user, 'final_four', array[v_cycle], p_silent); end if;
      select (p_user = any(survivors)) into v_done from public.ultimate_cuts() where keep_target <= 2 order by cut_week limit 1;
      if v_done then v_n := v_n + public.badge_give(p_user, 'finalist', array[v_cycle], p_silent); end if;
      select ultimate_winner into v_winner from public.program_settings where id = 1 and ultimate_winner_start = v_start;
      if v_winner = p_user then
        v_n := v_n + public.badge_give(p_user, 'champion', array[v_cycle], p_silent);
      end if;

      v_done := exists (select 1 from public.weekly_scores where week_start_date = v_start + 63 and finalized);
      if v_done then
        if (select count(*) from badge_weeks where w between v_start and v_start + 63 and tp >= v_red) = 10 then
          v_n := v_n + public.badge_give(p_user, 'iron_will', array[v_cycle], p_silent);
        end if;
        if (select count(*) from badge_weeks where w between v_start and v_start + 63 and tp >= 1049) = 10 then
          v_n := v_n + public.badge_give(p_user, 'perfect_ten', array[v_cycle], p_silent);
        end if;
        v_top_all := (select count(*) from badge_weeks where w between v_start and v_start + 63
                        and public.badge_cohort_top(p_user, w)) = 10;
        if v_top_all then
          v_n := v_n + public.badge_give(p_user, 'untouchable', array[v_cycle], p_silent);
          if v_winner = p_user then
            v_n := v_n + public.badge_give(p_user, 'undefeated', array[v_cycle], p_silent);
          end if;
        end if;
        if (select count(distinct e.entry_date) from public.daily_entries e
             where e.user_id = p_user and e.entry_date between v_start and v_start + 69) = 70 then
          v_n := v_n + public.badge_give(p_user, 'mentors_favorite', array[v_cycle], p_silent);
        end if;
        if (select count(distinct e.entry_date) from public.daily_entries e join public.goals g on g.id = e.goal_id
             where e.user_id = p_user and g.category = 'refraining' and e.value_reported > 0
               and e.entry_date between v_start and v_start + 69) = 70 then
          v_n := v_n + public.badge_give(p_user, 'silent_discipline', array[v_cycle], p_silent);
        end if;
        select count(*) into v_cnt from public.infractions i join public.punishments pu on pu.id = i.punishment_id
         where i.user_id = p_user and pu.week_start_date between v_start and v_start + 63;
        if v_cnt = 1 then
          v_n := v_n + public.badge_give(p_user, 'redemption_arc', array[v_cycle], p_silent);
        end if;
        if v_cnt = 0 and (select rnk from (
              select o.user_id, rank() over (order by sum(o.total_points) desc) as rnk
                from public.weekly_scores o join public.profiles op on op.id = o.user_id
               where op.cohort_id = v_p.cohort_id and op.mode = 'cohort' and (op.role = 'participant' or (op.role = 'admin' and op.mentor_participates))
                 and o.week_start_date between v_start and v_start + 63
               group by o.user_id) t where t.user_id = p_user) <= 3 then
          v_n := v_n + public.badge_give(p_user, 'mentor_material', array[v_cycle], p_silent);
        end if;
        if (select count(*) >= 2
                   and bool_and(pu.proof_status = 'accepted'
                                and pu.proof_submitted_at <= pu.created_at + interval '24 hours'
                                and not exists (select 1 from public.infractions i where i.punishment_id = pu.id))
              from public.punishments pu
             where pu.user_id = p_user and pu.week_start_date between v_start and v_start + 63) then
          v_n := v_n + public.badge_give(p_user, 'proof_positive', array[v_cycle], p_silent);
        end if;
      end if;
    end if;
  end if;

  if v_n > 0 and not p_silent then perform public.badge_notify(p_user); end if;
  return v_n;
end $function$
;

CREATE OR REPLACE FUNCTION public.badge_cohort_top(p_user uuid, p_week date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select me.total_points > 0
           and me.total_points >= (select max(o.total_points)
                                     from public.weekly_scores o join public.profiles op on op.id = o.user_id
                                    where o.week_start_date = p_week and op.cohort_id = p.cohort_id
                                      and op.mode = 'cohort' and (op.role = 'participant' or (op.role = 'admin' and op.mentor_participates)))
      from public.weekly_scores me join public.profiles p on p.id = me.user_id
     where me.user_id = p_user and me.week_start_date = p_week and me.finalized), false);
$function$
;

CREATE OR REPLACE FUNCTION public.compute_week(p_week date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  p_week := public.week_start(p_week);
  -- One scoring run per week at a time; others wait their turn
  perform pg_advisory_xact_lock(7331, p_week - date '2000-01-01');
  insert into public.score_refresh (week_start, computed_at) values (p_week, now())
  on conflict (week_start) do update set computed_at = excluded.computed_at;

  with participants as (
    select p.id,
           (p.role = 'admin' or p.mode = 'solo') as is_mentor,
           t.today <= p_week + 6 as week_open,
           case when t.today > p_week + 6 then (p_week + 7) - t.pace_start
                when t.today < t.pace_start then 0
                else (t.today - t.pace_start)
                     + (exists (select 1 from public.daily_entries d
                                where d.user_id = p.id and d.entry_date = t.today))::int
           end as elapsed
      from public.profiles p
      cross join lateral (
        select public.local_today(p.id) as today,
               greatest(p_week, coalesce((p.activated_at at time zone p.timezone)::date, p_week)) as pace_start
      ) t
     where p.status = 'active' and (p.role = 'participant' or (p.role = 'admin' and p.mentor_participates))
  ),
  per_goal as (
    select g.user_id, g.category, g.goal_type, g.target_value, g.category_point_max, p.elapsed, p.week_open, p.is_mentor,
           coalesce(max(adj.floor_points), 0) as floor_pts,
           coalesce(sum(case when g.goal_type = 'percentage' then e.value_reported
                             when e.value_reported > 0 then 1
                             else 0 end), 0) as actual
      from public.goals g
      join participants p on p.id = g.user_id
      left join public.goal_week_adjust adj
             on adj.user_id = g.user_id and adj.category = g.category and adj.week_start = p_week
      left join public.daily_entries e
             on e.goal_id = g.id and e.entry_date between greatest(p_week, coalesce(adj.count_from, p_week)) and p_week + 6
     where g.status = 'approved' and g.category_point_max > 0
     group by g.id, p.elapsed, p.week_open, p.is_mentor
  ),
  paced as (
    select *,
           public.pace_band(actual, target_value,
                            case when category = 'gym' then 'binary'::public.goal_type else goal_type end,
                            elapsed) as raw_pace
      from per_goal
  ),
  banded as (
    select *,
           greatest(round(least(actual / target_value, 1.0) * category_point_max, 2), least(floor_pts, category_point_max)) as points,
           greatest(least(actual / target_value, 1.0), least(floor_pts / category_point_max, 1.0)) as ratio,
           public.band_for(greatest(least(actual / target_value, 1.0), least(floor_pts / category_point_max, 1.0))) as band,
           case when week_open and raw_pace = 'red' then 'gray' else raw_pace end as pace
      from paced
  ),
  cat as (
    select user_id,
           jsonb_object_agg(category, jsonb_build_object(
             'points', points, 'actual', actual, 'target', target_value,
             'pct', round(ratio * 100), 'max', category_point_max,
             'band', band, 'pace_band', pace
           )) as category_scores,
           jsonb_object_agg(category, band) as bands,
           jsonb_object_agg(category, pace) as pace_bands,
           sum(points) as total_cat,
           count(*) filter (where band = 'green') as greens,
           bool_or(is_mentor) as is_mentor
      from banded
     group by user_id
  ),
  bonus as (
    select c.user_id, least(sum(ch.point_value), 49)::int as pts
      from public.bonus_completions c
      join public.bonus_challenges ch on ch.id = c.bonus_challenge_id
     where c.completed and ch.challenge_date between p_week and p_week + 6
     group by c.user_id
  ),
  ranked as (
    select cat.*, coalesce(b.pts, 0) as bonus_pts,
           cat.total_cat + coalesce(b.pts, 0) as total,
           case when not cat.is_mentor then
             rank() over (partition by cat.is_mentor order by cat.total_cat + coalesce(b.pts, 0) desc, cat.greens desc)
           end as rnk
      from cat left join bonus b on b.user_id = cat.user_id
  )
  insert into public.weekly_scores as ws
    (user_id, week_start_date, category_scores, total_category_points, bonus_points,
     total_points, band_per_category, pace_band_per_category, consistency_rank, is_top_this_week, updated_at)
  select user_id, p_week, category_scores, total_cat, bonus_pts,
         total, bands, pace_bands, rnk, coalesce(rnk = 1 and total > 0, false), now()
    from ranked
  on conflict (user_id, week_start_date) do update set
    category_scores        = excluded.category_scores,
    total_category_points  = excluded.total_category_points,
    bonus_points           = excluded.bonus_points,
    total_points           = excluded.total_points,
    band_per_category      = excluded.band_per_category,
    pace_band_per_category = excluded.pace_band_per_category,
    consistency_rank       = excluded.consistency_rank,
    is_top_this_week       = excluded.is_top_this_week,
    updated_at             = now()
  where not ws.finalized
    and (ws.category_scores, ws.bonus_points, ws.pace_band_per_category, ws.consistency_rank, ws.is_top_this_week)
        is distinct from
        (excluded.category_scores, excluded.bonus_points, excluded.pace_band_per_category, excluded.consistency_rank, excluded.is_top_this_week);

  delete from public.weekly_scores ws
   where ws.week_start_date = p_week and not ws.finalized
     and not exists (select 1 from public.profiles p
                     where p.id = ws.user_id and p.status = 'active'
                       and (p.role = 'participant' or (p.role = 'admin' and p.mentor_participates)));
end $function$
;

CREATE OR REPLACE FUNCTION public.crown_ultimate()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_start  date := public.program_start();
  v_field  uuid[];
  v_ids    uuid[];
  v_wins   bigint[];
  v_pts    numeric[];
  v_n      int;
  v_keep   int;
  w        int;
  v_winner uuid;
  v_prev   uuid;
begin
  if v_start is null then return null; end if;
  if not exists (select 1 from public.weekly_scores where week_start_date = v_start + 63 and finalized) then
    return null;
  end if;
  select array_agg(id) into v_field from public.profiles
   where mode = 'cohort' and role = 'participant' and status = 'active';
  if coalesce(array_length(v_field, 1), 0) > 1 then
    foreach w in array array[2, 4, 6, 7, 8, 9, 10] loop
      v_n := array_length(v_field, 1);
      exit when v_n <= 1;
      select array_agg(t.id order by t.wins desc, t.pts desc, t.name),
             array_agg(t.wins order by t.wins desc, t.pts desc, t.name),
             array_agg(t.pts order by t.wins desc, t.pts desc, t.name)
        into v_ids, v_wins, v_pts
        from (select p.id, p.display_name as name,
                     count(ws.*) filter (where ws.total_points >= 0.8 * 1049) as wins,
                     coalesce(sum(ws.total_points), 0) as pts
                from public.profiles p
                left join public.weekly_scores ws
                  on ws.user_id = p.id and ws.week_start_date between v_start and v_start + 7 * (w - 1)
               where p.id = any(v_field)
               group by p.id, p.display_name) t;
      v_keep := ceil(v_n / 2.0);
      while v_keep < v_n and v_wins[v_keep + 1] = v_wins[v_keep] and v_pts[v_keep + 1] = v_pts[v_keep] loop
        v_keep := v_keep + 1;
      end loop;
      v_field := v_ids[1:v_keep];
    end loop;
    if array_length(v_field, 1) = 1 then v_winner := v_field[1]; end if;
  end if;

  select case when ultimate_winner_start = v_start then ultimate_winner end into v_prev
    from public.program_settings where id = 1;
  if v_winner is distinct from v_prev then
    update public.program_settings set ultimate_winner = v_winner, ultimate_winner_start = v_start where id = 1;
    if v_prev is not null then perform public.refresh_cumulative(v_prev); end if;
    if v_winner is not null then
      perform public.refresh_cumulative(v_winner);
      perform public.notify(v_winner, 'rewards', 'You are The Ultimate Shadow',
        'Last one standing out of everyone. The Eclipse, rank 10, is yours.', '/ultimate', 'ultimate:' || v_start);
    end if;
  end if;
  return v_winner;
end $function$
;

CREATE OR REPLACE FUNCTION public.mentor_digests(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m       record;
  v_week  date;
  v_today date;
  v_n     int;
  v_green int;
  v_gray  int;
  v_red   int;
  v_flags text;
  v_more  int;
  v_body  text;
  v_sent  int := 0;
begin
  for m in
    select pr.id, pr.is_super_admin, (p_now at time zone pr.timezone) as local_at
      from public.profiles pr
     where pr.role = 'admin' and pr.status = 'active' and pr.is_mentor
  loop
    continue when extract(isodow from m.local_at) not in (1, 2)
               or extract(hour from m.local_at) not between 9 and 20;
    v_today := m.local_at::date;
    v_week  := public.week_start(v_today) - 7;

    with people as (
      select u.id, u.display_name,
             coalesce(ws.total_points, 0) as total,
             (select count(*) from jsonb_each_text(coalesce(ws.band_per_category, '{}'::jsonb)) b where b.value = 'red') as reds,
             v_today - (select max(e.entry_date) from public.daily_entries e where e.user_id = u.id) as idle
        from public.profiles u
        left join public.weekly_scores ws on ws.user_id = u.id and ws.week_start_date = v_week
       where u.role = 'participant' and u.status = 'active' and u.mode = 'cohort'
         and (m.is_super_admin
              or exists (select 1 from public.cohort_mentors cm where cm.user_id = m.id and cm.cohort_id = u.cohort_id))
    ), flagged as (
      select display_name, total,
             case when idle is null then 'no check-ins yet'
                  when idle >= 3 then 'no check-in for ' || idle || ' days'
                  when total = 0 then 'nothing logged last week'
                  when total < 0.6 * 1049 then 'red week'
                  else reds || ' red goals' end as why
        from people
       where idle is null or idle >= 3 or total < 0.6 * 1049 or reds >= 2
    )
    select (select count(*) from people),
           (select count(*) from people where total >= 0.8 * 1049),
           (select count(*) from people where total >= 0.6 * 1049 and total < 0.8 * 1049),
           (select count(*) from people where total < 0.6 * 1049),
           (select string_agg(f.display_name || ' (' || f.why || ')', ', ' order by f.total)
              from (select * from flagged order by total limit 3) f),
           (select greatest(count(*) - 3, 0) from flagged)
      into v_n, v_green, v_gray, v_red, v_flags, v_more;
    continue when v_n = 0;

    v_body := 'Last week: ' || v_green || ' green, ' || v_gray || ' gray, ' || v_red || ' red.'
      || case when v_flags is null then ' Everyone is on track.'
              else ' Check in on: ' || v_flags || case when v_more > 0 then ' and ' || v_more || ' more' else '' end || '.' end;
    perform public.notify(m.id, 'admin_digest',
      'Weekly digest: ' || v_n || case when v_n = 1 then ' person' else ' people' end,
      v_body, '/admin/people', 'digest:' || v_week);
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end $function$
;

CREATE OR REPLACE FUNCTION public.refresh_cumulative(p_user uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_start date := public.program_start();
  v_winner uuid := (select ps.ultimate_winner from public.program_settings ps
                     where ps.id = 1 and ps.ultimate_winner_start = public.program_start());
begin
  update public.profiles p set
    cumulative_cycle_points = t.cycle,
    rank_level              = case when t.id = v_winner then 10 else public.rank_for(t.cycle) end,
    solo_points             = t.solo,
    lifetime_points         = t.life
  from (
    select pr.id,
           case when pr.mode = 'cohort' then
             coalesce((select sum(ws.total_points) from public.weekly_scores ws
                        where ws.user_id = pr.id
                          and (v_start is null or ws.week_start_date between v_start and v_start + 63)
                          and (pr.cohort_joined_at is null
                               or ws.week_start_date >= public.week_start((pr.cohort_joined_at at time zone pr.timezone)::date))), 0)
           else 0 end as cycle,
           coalesce((select sum(ws.total_points) from public.weekly_scores ws
                      where ws.user_id = pr.id
                        and ws.week_start_date >= public.week_start(coalesce(pr.solo_started_on, '1970-01-01'))
                        and (pr.solo_started_on is null or pr.solo_plan is null or pr.solo_plan not in ('12_week', 'year')
                             or ws.week_start_date < pr.solo_started_on + case pr.solo_plan when '12_week' then 84 else 364 end)), 0) as solo,
           coalesce((select sum(ws.total_points) from public.weekly_scores ws where ws.user_id = pr.id), 0) as life
      from public.profiles pr
     where (pr.role = 'participant' or (pr.role = 'admin' and pr.mentor_participates))
       and (p_user is null or pr.id = p_user)
  ) t
  where p.id = t.id
    and (p.cumulative_cycle_points, p.rank_level, p.solo_points, p.lifetime_points)
        is distinct from (t.cycle, case when t.id = v_winner then 10 else public.rank_for(t.cycle) end, t.solo, t.life);
end $function$
;

CREATE OR REPLACE FUNCTION public.ultimate_cuts()
 RETURNS TABLE(cut_week integer, keep_target integer, survivors uuid[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_start date := public.program_start();
  v_field uuid[];
  v_ids   uuid[];
  v_wins  bigint[];
  v_pts   numeric[];
  v_n     int;
  v_keep  int;
  w       int;
begin
  if v_start is null then return; end if;
  select array_agg(id) into v_field from public.profiles
   where mode = 'cohort' and role = 'participant' and status = 'active';
  if coalesce(array_length(v_field, 1), 0) <= 1 then return; end if;
  foreach w in array array[2, 4, 6, 7, 8, 9, 10] loop
    exit when not exists (select 1 from public.weekly_scores
                           where week_start_date = v_start + 7 * (w - 1) and finalized);
    v_n := array_length(v_field, 1);
    exit when v_n <= 1;
    select array_agg(t.id order by t.wins desc, t.pts desc, t.name),
           array_agg(t.wins order by t.wins desc, t.pts desc, t.name),
           array_agg(t.pts order by t.wins desc, t.pts desc, t.name)
      into v_ids, v_wins, v_pts
      from (select p.id, p.display_name as name,
                   count(ws.*) filter (where ws.total_points >= 0.8 * 1049) as wins,
                   coalesce(sum(ws.total_points), 0) as pts
              from public.profiles p
              left join public.weekly_scores ws
                on ws.user_id = p.id and ws.week_start_date between v_start and v_start + 7 * (w - 1)
             where p.id = any(v_field)
             group by p.id, p.display_name) t;
    v_keep := ceil(v_n / 2.0);
    keep_target := v_keep;
    while v_keep < v_n and v_wins[v_keep + 1] = v_wins[v_keep] and v_pts[v_keep + 1] = v_pts[v_keep] loop
      v_keep := v_keep + 1;
    end loop;
    v_field := v_ids[1:v_keep];
    cut_week := w;
    survivors := v_field;
    return next;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION public.weekly_recaps(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p       record;
  s       public.weekly_scores;
  v_green constant numeric := 0.8 * 1049;
  v_total numeric;
  v_color text;
  v_run   int;
  v_w     date;
  v_days  int;
  v_goals int;
  v_gg    int;
  v_body  text;
  v_sent  int := 0;
begin
  for p in
    select pr.id, (p_now at time zone pr.timezone) as local_at
      from public.profiles pr
     where pr.status = 'active' and (pr.role = 'participant' or pr.mentor_participates)
  loop
    continue when extract(isodow from p.local_at) not in (1, 2)
               or extract(hour from p.local_at) not between 9 and 20;
    select * into s from public.weekly_scores
     where user_id = p.id and finalized
       and week_start_date = public.week_start(p.local_at::date) - 7;
    continue when not found;

    v_total := round(s.total_points);
    v_color := case when s.total_points >= v_green then 'Green'
                    when s.total_points >= 0.6 * 1049 then 'Gray' else 'Red' end;
    v_run := 0; v_w := s.week_start_date;
    while exists (select 1 from public.weekly_scores
                   where user_id = p.id and week_start_date = v_w and finalized and total_points >= v_green) loop
      v_run := v_run + 1; v_w := v_w - 7;
    end loop;
    select count(distinct entry_date) into v_days from public.daily_entries
     where user_id = p.id and entry_date between s.week_start_date and s.week_start_date + 6;
    select count(*), count(*) filter (where value = '"green"') into v_goals, v_gg
      from jsonb_each(s.band_per_category);

    v_body := v_color || ' week'
      || case when v_run > 1 then ', ' || v_run || ' in a row' when v_color = 'Green' then '' else ' (green is 840+)' end
      || '. Checked in ' || v_days || ' of 7 days'
      || case when v_goals > 0 then '. ' || v_gg || ' of ' || v_goals || ' goals green' else '' end
      || '.' || case when v_color = 'Green' then '' else ' New week, fresh start.' end;

    perform public.notify(p.id, 'weekly_recap', 'Last week: ' || to_char(v_total, 'FM9,999') || ' points',
      v_body, '/journey', 'recap:' || s.week_start_date);
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end $function$
;
