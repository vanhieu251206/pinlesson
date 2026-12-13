-- Ủng hộ phát hành app: người dùng tạo lệnh (số tiền + mã riêng) → chuyển khoản → bấm "đã chuyển xong"
-- → Admin đối chiếu sao kê ngân hàng theo mã và bấm Xác nhận → hiện trong danh sách công khai.
-- Chạy 1 lần trong SQL Editor (chạy lại không sao). Cần admin.sql (is_admin) đã chạy trước.
--
-- Bảng bật RLS, KHÔNG policy (cố ý): app chỉ đi qua các hàm bên dưới, không đọc/ghi thẳng bảng.
-- Tên + email lấy từ tài khoản ở phía máy chủ, người dùng không tự gửi được (chống giả tên).

create table if not exists public.donations (
  id bigint generated always as identity primary key,
  code text not null unique,
  user_id uuid references auth.users (id) on delete set null,
  name text,
  email text,
  amount bigint not null check (amount between 10000 and 50000000),
  show_name boolean not null default true,
  status text not null default 'pending' check (status in ('pending', 'sent', 'confirmed', 'rejected')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  confirmed_at timestamptz
);
alter table public.donations add column if not exists avatar text;  -- ảnh Google, chỉ hiện khi công khai
alter table public.donations add column if not exists alias text;   -- mật danh tự đặt khi ẩn danh (trống = "Ẩn danh")
alter table public.donations add column if not exists goal text;    -- nền tảng muốn góp (id mục tiêu trong Admin, vd play/apple); trống = góp chung
alter table public.donations add column if not exists pledged bigint; -- số tiền lúc tạo lệnh, chỉ ghi khi Admin sửa số tiền
alter table public.donations add column if not exists source text;   -- chỉ khoản Admin nhập tay: nhận qua đâu (Momo, tiền mặt…), KHÔNG công khai
-- 'cancelled' = người dùng tự huỷ lệnh; Admin được sửa số tiền về mức chuyển thật (tối thiểu 1.000đ)
alter table public.donations drop constraint if exists donations_status_check;
alter table public.donations add constraint donations_status_check check (status in ('pending', 'sent', 'confirmed', 'rejected', 'cancelled'));
alter table public.donations drop constraint if exists donations_amount_check;
alter table public.donations add constraint donations_amount_check check (amount between 1000 and 50000000);
create index if not exists donations_status_idx on public.donations (status, created_at desc);
create index if not exists donations_user_idx on public.donations (user_id, created_at desc);

alter table public.donations enable row level security;
revoke all on public.donations from anon, authenticated;

-- Người dùng: tạo lệnh ủng hộ. Trả về mã để ghi vào nội dung chuyển khoản.
-- p_show = true (mặc định): công khai tên + ảnh Google. false: ẩn ảnh, hiện mật danh p_alias hoặc "Ẩn danh".
-- p_goal: id mục tiêu muốn góp (vd 'play', 'apple'); null = góp chung, chia lần lượt theo thứ tự mục tiêu.
drop function if exists public.donate_pledge(bigint, boolean);
drop function if exists public.donate_pledge(bigint, boolean, text);
create or replace function public.donate_pledge(p_amount bigint, p_show boolean default true, p_alias text default null, p_goal text default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  c text;
  r public.donations;
begin
  if uid is null then raise exception 'Bạn cần đăng nhập'; end if;
  if p_amount is null or p_amount < 10000 or p_amount > 50000000 then raise exception 'Số tiền từ 10.000đ đến 50.000.000đ'; end if;
  if (select count(*) from public.donations where user_id = uid and status = 'pending' and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Bạn đã tạo nhiều lệnh chưa hoàn thành, thử lại sau nhé';
  end if;
  loop
    c := 'UH' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.donations where code = c);
  end loop;
  insert into public.donations (code, user_id, name, email, avatar, alias, goal, amount, show_name)
  select c, uid,
    left(coalesce(nullif(au.raw_user_meta_data->>'full_name', ''), nullif(au.raw_user_meta_data->>'name', ''), split_part(au.email, '@', 1)), 60),
    au.email,
    nullif(coalesce(au.raw_user_meta_data->>'avatar_url', au.raw_user_meta_data->>'picture'), ''),
    case when coalesce(p_show, true) then null else nullif(left(btrim(regexp_replace(coalesce(p_alias, ''), '\s+', ' ', 'g')), 30), '') end,
    case when p_goal ~ '^[a-z0-9_-]{1,40}$' then p_goal end,
    p_amount, coalesce(p_show, true)
  from auth.users au where au.id = uid
  returning * into r;
  return jsonb_build_object('id', r.id, 'code', r.code, 'amount', r.amount, 'name', r.name, 'status', r.status);
end $$;
revoke all on function public.donate_pledge(bigint, boolean, text, text) from public, anon;
grant execute on function public.donate_pledge(bigint, boolean, text, text) to authenticated;

-- Người dùng: báo "đã chuyển xong" cho lệnh của chính mình
create or replace function public.donate_mark_sent(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.donations set status = 'sent', sent_at = now()
  where id = p_id and user_id = auth.uid() and status = 'pending';
end $$;
revoke all on function public.donate_mark_sent(bigint) from public, anon;
grant execute on function public.donate_mark_sent(bigint) to authenticated;

-- Người dùng: huỷ lệnh của mình khi chưa được xác nhận (kể cả lỡ bấm "đã chuyển xong" khi chưa chuyển)
create or replace function public.donate_cancel(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.donations set status = 'cancelled'
  where id = p_id and user_id = auth.uid() and status in ('pending', 'sent');
  if not found then raise exception 'Lệnh này đã được xác nhận hoặc không còn, không huỷ được'; end if;
end $$;
revoke all on function public.donate_cancel(bigint) from public, anon;
grant execute on function public.donate_cancel(bigint) to authenticated;

-- Người dùng: xem các lệnh gần đây của mình (để biết đang chờ xác nhận hay đã nhận)
create or replace function public.my_donations() returns jsonb
language sql security definer stable set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select id, code, amount, status, created_at from public.donations
    where user_id = auth.uid() and status in ('pending', 'sent', 'confirmed') order by created_at desc limit 10
  ) x
$$;
revoke all on function public.my_donations() from public, anon;
grant execute on function public.my_donations() to authenticated;

-- Công khai: danh sách đã xác nhận (sao kê). KHÔNG trả email.
create or replace function public.donations_public() returns jsonb
language sql security definer stable set search_path = ''
as $$
  select jsonb_build_object(
    'total', coalesce((select sum(amount) from public.donations where status = 'confirmed'), 0),
    'count', (select count(*) from public.donations where status = 'confirmed'),
    'by_goal', coalesce((select jsonb_object_agg(goal, s) from (
      select goal, sum(amount) as s from public.donations where status = 'confirmed' and goal is not null group by goal
    ) g), '{}'::jsonb),
    'list', coalesce((select jsonb_agg(x order by x.at desc) from (
      select case when show_name and coalesce(name, '') <> '' then name else coalesce(nullif(alias, ''), 'Ẩn danh') end as name,
        case when show_name then avatar end as avatar,
        not show_name as anon,
        goal, amount, confirmed_at as at
      from public.donations where status = 'confirmed' order by confirmed_at desc limit 300
    ) x), '[]'::jsonb)
  )
$$;
revoke all on function public.donations_public() from public;
grant execute on function public.donations_public() to anon, authenticated;

-- Admin: toàn bộ lệnh (có email) để đối chiếu sao kê
create or replace function public.admin_donations() returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into r from (
    select id, code, name, email, avatar, alias, goal, amount, pledged, source, show_name, status, created_at, sent_at, confirmed_at
    from public.donations order by created_at desc limit 500
  ) x;
  return r;
end $$;
revoke all on function public.admin_donations() from public, anon;
grant execute on function public.admin_donations() to authenticated;

-- Admin: xác nhận / từ chối / đưa về chờ
create or replace function public.admin_donation_set(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('sent', 'confirmed', 'rejected') then raise exception 'bad status'; end if;
  update public.donations
  set status = p_status, confirmed_at = case when p_status = 'confirmed' then now() else null end
  where id = p_id;
end $$;
revoke all on function public.admin_donation_set(bigint, text) from public, anon;
grant execute on function public.admin_donation_set(bigint, text) to authenticated;

-- Admin: sửa số tiền theo sao kê thật (người dùng chuyển lệch so với lệnh). Giữ số gốc ở cột pledged.
create or replace function public.admin_donation_amount(p_id bigint, p_amount bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_amount is null or p_amount < 1000 or p_amount > 50000000 then raise exception 'Số tiền từ 1.000đ đến 50.000.000đ'; end if;
  update public.donations set pledged = coalesce(pledged, amount), amount = p_amount where id = p_id;
end $$;
revoke all on function public.admin_donation_amount(bigint, bigint) from public, anon;
grant execute on function public.admin_donation_amount(bigint, bigint) to authenticated;

-- Admin: tự thêm người ủng hộ nhận ngoài app (Momo, tiền mặt, nền tảng khác…). Vào thẳng trạng thái đã xác nhận.
-- p_anon = true: ẩn tên, p_name dùng làm mật danh (trống = "Ẩn danh"). p_at = ngày nhận (giờ VN).
create or replace function public.admin_donation_add(p_name text, p_amount bigint, p_anon boolean default false, p_goal text default null, p_at date default null, p_source text default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c text;
  n text := nullif(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 60), '');
  t timestamptz := coalesce((coalesce(p_at, (now() at time zone 'Asia/Ho_Chi_Minh')::date) + time '12:00') at time zone 'Asia/Ho_Chi_Minh', now());
  r public.donations;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_amount is null or p_amount < 1000 or p_amount > 50000000 then raise exception 'Số tiền từ 1.000đ đến 50.000.000đ'; end if;
  if not coalesce(p_anon, false) and n is null then raise exception 'Nhập tên, hoặc chọn Ẩn danh'; end if;
  loop
    c := 'TAY' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));
    exit when not exists (select 1 from public.donations where code = c);
  end loop;
  insert into public.donations (code, name, alias, goal, amount, show_name, status, source, created_at, sent_at, confirmed_at)
  values (c,
    case when coalesce(p_anon, false) then null else n end,
    case when coalesce(p_anon, false) then left(n, 30) end,
    case when p_goal ~ '^[a-z0-9_-]{1,40}$' then p_goal end,
    p_amount, not coalesce(p_anon, false), 'confirmed',
    coalesce(nullif(left(btrim(coalesce(p_source, '')), 60), ''), 'Nhập tay'), t, t, t)
  returning * into r;
  return jsonb_build_object('id', r.id, 'code', r.code);
end $$;
revoke all on function public.admin_donation_add(text, bigint, boolean, text, date, text) from public, anon;
grant execute on function public.admin_donation_add(text, bigint, boolean, text, date, text) to authenticated;

-- Admin: xoá hẳn khoản nhập tay (nhập nhầm). Khoản qua app không xoá được, chỉ Từ chối.
create or replace function public.admin_donation_delete(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  delete from public.donations where id = p_id and source is not null;
  if not found then raise exception 'Chỉ xoá được khoản nhập tay'; end if;
end $$;
revoke all on function public.admin_donation_delete(bigint) from public, anon;
grant execute on function public.admin_donation_delete(bigint) to authenticated;
