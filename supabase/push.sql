-- Pinlesson: thông báo nhắc buổi dạy (Web Push). Chạy 1 lần trong SQL Editor.

/* ---------- Mỗi máy đã bật nhắc = 1 dòng ---------- */
create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) < 1000),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  lead_min int not null default 15 check (lead_min in (5, 10, 15, 30, 60)),
  hide_names boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

-- chỉ chủ tài khoản thêm/sửa/xoá máy của mình
drop policy if exists "own subscriptions" on public.push_subscriptions;
create policy "own subscriptions" on public.push_subscriptions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

/* ---------- Nhật ký đã gửi (chống gửi trùng). Chỉ Edge Function (secret key) đọc/ghi ---------- */
create table if not exists public.push_log (
  endpoint text not null references public.push_subscriptions (endpoint) on delete cascade,
  key text not null,
  kind text not null check (kind in ('before', 'after')),
  at timestamptz not null default now(),
  primary key (endpoint, key, kind)
);
alter table public.push_log enable row level security; -- không có policy: API công khai không đụng được
revoke all on public.push_log from anon, authenticated;

/* ---------- Mỗi máy tối đa 5 dòng/tài khoản (chặn spam) ---------- */
create or replace function public.push_limit() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select count(*) from public.push_subscriptions where user_id = new.user_id) >= 5 then
    delete from public.push_subscriptions where endpoint = (
      select endpoint from public.push_subscriptions where user_id = new.user_id order by created_at limit 1);
  end if;
  return new;
end $$;
drop trigger if exists push_limit on public.push_subscriptions;
create trigger push_limit before insert on public.push_subscriptions for each row execute function public.push_limit();

/* ---------- Quyền cho Edge Function "remind" (chạy bằng service_role) ----------
   Project này không tự cấp quyền cho bảng mới, nên phải cấp tay. */
grant select, insert, update, delete on public.push_subscriptions to service_role;
grant select, insert, update, delete on public.push_log to service_role;
grant select on public.pinlesson_db to service_role;
