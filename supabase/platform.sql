-- Pinlesson: ghi loại thiết bị (ios / android / desktop) cho dashboard. Chạy 1 lần trong SQL Editor.
alter table public.events add column if not exists platform text check (platform in ('ios', 'android', 'desktop'));

create or replace function public.admin_stats() returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select jsonb_build_object(
    'users', (select coalesce(jsonb_agg(u), '[]'::jsonb) from (
      select au.id, au.email, au.created_at, au.last_sign_in_at,
        coalesce(au.raw_app_meta_data->>'provider', 'email') as provider,
        d.updated_at,
        coalesce(jsonb_array_length(d.data->'families'), 0) as families,
        coalesce(jsonb_array_length(d.data->'students'), 0) as students,
        (select count(*) from jsonb_array_elements(coalesce(d.data->'sessions', '[]'::jsonb)) s where s->>'status' = 'done') as done,
        coalesce(jsonb_array_length(d.data->'payments'), 0) as payments,
        (select e.src from public.events e where e.user_id = au.id and e.src is not null order by e.at limit 1) as src,
        (select e.platform from public.events e where e.user_id = au.id and e.platform is not null order by e.at desc limit 1) as platform
      from auth.users au
      left join public.pinlesson_db d on d.user_id = au.id
    ) u),
    'events', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select (e.at at time zone 'Asia/Ho_Chi_Minh')::date as day, e.name, coalesce(e.src, '') as src,
        coalesce(e.platform, '') as platform, count(distinct e.device) as devices
      from public.events e
      where e.at > now() - interval '60 days'
      group by 1, 2, 3, 4
    ) x)
  ) into r;
  return r;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
