-- Góp ý của người dùng. Chạy 1 lần trong SQL Editor (chạy lại không sao). Cần chạy events-proxy.sql trước (dùng rl_bump).
--
-- App KHÔNG ghi thẳng vào bảng: gửi qua Edge Function "feedback" (Verify JWT = BẬT, giới hạn theo tài khoản),
-- function dùng service_role để insert. Bảng bật RLS, KHÔNG policy (cố ý, giống events).
-- Admin đọc/đánh dấu qua admin_feedback() / admin_feedback_set().

create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  body text not null check (char_length(body) between 3 and 2000),
  contact text check (contact is null or char_length(contact) <= 100),
  meta jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object' and octet_length(meta::text) < 2000),
  status text not null default 'new' check (status in ('new', 'done'))
);
create index if not exists feedback_at_idx on public.feedback (at desc);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant select, insert, update on public.feedback to service_role;

-- Danh sách góp ý mới nhất (kèm email người gửi để trả lời nếu cần)
create or replace function public.admin_feedback() returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) into r from (
    select f.id, f.at, f.kind, f.body, f.contact, f.meta, f.status, au.email
    from public.feedback f left join auth.users au on au.id = f.user_id
    order by f.at desc limit 300
  ) x;
  return r;
end $$;
revoke all on function public.admin_feedback() from public, anon;
grant execute on function public.admin_feedback() to authenticated;

create or replace function public.admin_feedback_set(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('new', 'done') then raise exception 'bad status'; end if;
  update public.feedback set status = p_status where id = p_id;
end $$;
revoke all on function public.admin_feedback_set(bigint, text) from public, anon;
grant execute on function public.admin_feedback_set(bigint, text) to authenticated;
