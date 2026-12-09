-- Pinlesson: dashboard quản trị + đếm sự kiện ẩn danh.
-- Chạy 1 lần trong Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.
-- Sau đó tự thêm mình làm admin (xem cuối file).

/* ---------- Sự kiện ẩn danh: mở app, thấy màn đăng nhập, đăng nhập, cài ra màn hình ---------- */
create table if not exists public.events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  device text not null check (length(device) between 8 and 64), -- mã ngẫu nhiên của trình duyệt, không phải thông tin cá nhân
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (name in ('open', 'gate', 'login', 'installed')),
  src text check (length(src) <= 40) -- nguồn đến: ?src=threads…
);
create index if not exists events_at on public.events (at);
alter table public.events enable row level security;

-- ai cũng chỉ GHI được (không đọc được), và không ghi hộ người khác
drop policy if exists "insert own events" on public.events;
create policy "insert own events" on public.events
  for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));
grant insert on public.events to anon, authenticated;

/* ---------- Admin ---------- */
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admins enable row level security; -- không có policy: API không đọc/ghi được, chỉ SQL Editor

create or replace function public.is_admin() returns boolean
language sql security definer stable set search_path = ''
as $$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Số liệu tổng hợp cho trang /#/admin. Không trả về tên phụ huynh, học sinh hay số tiền của ai.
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
        (select e.src from public.events e where e.user_id = au.id and e.src is not null order by e.at limit 1) as src
      from auth.users au
      left join public.pinlesson_db d on d.user_id = au.id
    ) u),
    'events', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select (e.at at time zone 'Asia/Ho_Chi_Minh')::date as day, e.name, coalesce(e.src, '') as src,
        count(distinct e.device) as devices
      from public.events e
      where e.at > now() - interval '60 days'
      group by 1, 2, 3
    ) x)
  ) into r;
  return r;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

/* ---------- Thêm mình làm admin (sửa email rồi chạy riêng dòng này) ----------
insert into public.admins (user_id)
select id from auth.users where email = 'EMAIL_CUA_BAN@gmail.com'
on conflict do nothing;
*/
