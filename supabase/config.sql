-- Cấu hình điều khiển từ trang Admin (công tắc tính năng, banner thông báo, quỹ phát hành…)
-- Chạy 1 lần trong SQL Editor. Chạy lại không sao (idempotent).
--
-- Ai cũng ĐỌC được (nội dung vốn hiển thị công khai trong app), chỉ admin GHI được qua admin_set_config.
-- Bảng này CÓ policy select là chủ ý, khác với admins/events/push_log/rate_limit.

create table if not exists public.app_config (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{0,40}$'),
  value jsonb not null default '{}'::jsonb check (jsonb_typeof(value) = 'object' and octet_length(value::text) < 60000),
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;
drop policy if exists "app_config read" on public.app_config;
create policy "app_config read" on public.app_config for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.app_config from anon, authenticated;
grant select on public.app_config to anon, authenticated;

create or replace function public.admin_set_config(k text, v jsonb) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare t timestamptz := now();
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if jsonb_typeof(v) is distinct from 'object' then raise exception 'value must be a JSON object'; end if;
  insert into public.app_config (key, value, updated_at) values (k, v, t)
  on conflict (key) do update set value = excluded.value, updated_at = t;
  return t;
end $$;
revoke all on function public.admin_set_config(text, jsonb) from public, anon;
grant execute on function public.admin_set_config(text, jsonb) to authenticated;
