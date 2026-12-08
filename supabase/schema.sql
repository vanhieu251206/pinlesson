-- Pinlesson: mỗi tài khoản 1 dòng chứa toàn bộ dữ liệu (jsonb).
-- Chạy 1 lần trong Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.

create table if not exists public.pinlesson_db (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Chỉ chủ tài khoản đọc/ghi được dòng của mình
alter table public.pinlesson_db enable row level security;

drop policy if exists "own row" on public.pinlesson_db;
create policy "own row" on public.pinlesson_db
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Cho phép Data API truy cập (chỉ người đã đăng nhập, không cấp cho anon)
revoke all on public.pinlesson_db from anon;
grant select, insert, update, delete on public.pinlesson_db to authenticated;
