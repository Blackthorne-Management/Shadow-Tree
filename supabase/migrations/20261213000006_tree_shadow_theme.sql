-- Shadow Tree wears the member's Shadow Routine theme (Washi by default).
-- Read-only look at Shadow's profiles.theme; absent in test databases, so looked up by name.
create or replace function tree.my_shadow_theme()
returns text language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if auth.uid() is null then return 'washi'; end if;
  if to_regclass('public.profiles') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'profiles' and column_name = 'theme') then
    return 'washi';
  end if;
  execute 'select theme from public.profiles where id = $1' into v using auth.uid();
  return coalesce(v, 'washi');
end $$;

revoke execute on function tree.my_shadow_theme() from public, anon;
grant execute on function tree.my_shadow_theme() to authenticated, service_role;
