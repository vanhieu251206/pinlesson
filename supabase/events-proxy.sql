-- Pinlesson — Nhóm A: đưa việc ghi sự kiện ẩn danh qua Edge Function "track" + chặn spam theo IP.
-- Chạy 1 lần trong Supabase → SQL Editor, SAU KHI đã deploy Edge Function "track" (Verify JWT = TẮT).
-- Trước đây ai cũng INSERT thẳng vào events bằng anon key → kẻ đổi "device" liên tục nhét được rác,
-- và khi chạm trần cũ 5.000/ngày thì số liệu THẬT bị bỏ im lặng. Sau bản vá: chỉ Edge Function ghi được.

/* 1) Bảng đếm theo IP (đã băm) để chặn spam. Chỉ Edge Function (service_role) đụng tới. */
create table if not exists public.rate_limit (
  bucket text primary key,              -- "<ip_đã_băm>:<mốc_phút>"
  n int not null default 0,
  at timestamptz not null default now()
);
alter table public.rate_limit enable row level security; -- không có policy: API công khai không đụng được
revoke all on public.rate_limit from anon, authenticated;
grant select, insert, update, delete on public.rate_limit to service_role;

-- Tăng bộ đếm 1 đơn vị cho 1 bucket, trả về số mới (dùng trong Edge Function).
create or replace function public.rl_bump(p_bucket text) returns int
language plpgsql security definer set search_path = ''
as $$
declare c int;
begin
  insert into public.rate_limit (bucket, n) values (p_bucket, 1)
  on conflict (bucket) do update set n = public.rate_limit.n + 1
  returning n into c;
  return c;
end $$;
revoke all on function public.rl_bump(text) from public, anon, authenticated;
grant execute on function public.rl_bump(text) to service_role;

/* 2) Thu hồi quyền ghi trực tiếp của app: từ nay CHỈ Edge Function (service_role) mới ghi được events. */
drop policy if exists "insert own events" on public.events;
revoke insert on public.events from anon, authenticated;
grant insert, select on public.events to service_role;

/* 3) Guard: BỎ "trần 5.000/ngày" (chính nó làm mất số liệu thật khi bị spam).
      Giữ chống trùng 1 dòng/máy/loại/ngày; thêm trần an toàn RẤT CAO chỉ để chặn phình DB nếu có sự cố. */
create or replace function public.events_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.at := now(); -- giờ do server đặt (không cho gửi giờ giả)
  if exists (
    select 1 from public.events
    where device = new.device and name = new.name
      and at >= (date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')
  ) then
    return null; -- đã có sự kiện cùng máy + cùng loại trong hôm nay (giờ VN)
  end if;
  if (select count(*) from public.events where at > now() - interval '24 hours') >= 50000 then
    return null; -- trần an toàn cuối cùng; app thật không bao giờ chạm tới
  end if;
  return new;
end $$;
-- Trigger cũ (events_guard trên bảng events) vẫn trỏ vào hàm này, không cần tạo lại.

-- Dọn rate_limit cũ cũng được làm tự động trong Edge Function; nếu muốn chắc, có thể thêm cron:
--   select cron.schedule('pinlesson-rl-cleanup','*/30 * * * *', $$ delete from public.rate_limit where at < now() - interval '10 minutes' $$);
