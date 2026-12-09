-- Pinlesson: chặn spam bảng events (ai cũng ghi được, kể cả chưa đăng nhập). Chạy 1 lần trong SQL Editor.
-- Dòng vượt giới hạn bị BỎ QUA trong im lặng (không báo lỗi), để kẻ spam không biết mình bị chặn
-- và app thật không bị lỗi.
--   1. Giờ ghi do server đặt (không cho gửi giờ giả để lách giới hạn / lách lịch dọn 90 ngày).
--   2. Mỗi máy, mỗi loại sự kiện: tối đa 1 dòng mỗi ngày (giờ VN). App vốn chỉ gửi 1 lần/ngày.
--   3. Toàn hệ thống: tối đa 5.000 dòng trong 24 giờ. Bị spam thì cùng lắm mất số liệu hôm đó, DB vẫn an toàn.

create index if not exists events_device_name_at on public.events (device, name, at);

create or replace function public.events_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.at := now();
  if exists (
    select 1 from public.events
    where device = new.device and name = new.name
      and at >= (date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')
  ) then
    return null;
  end if;
  if (select count(*) from public.events where at > now() - interval '24 hours') >= 5000 then
    return null;
  end if;
  return new;
end $$;
-- hàm chỉ chạy qua trigger, không cho gọi qua API
revoke all on function public.events_guard() from public, anon, authenticated;

drop trigger if exists events_guard on public.events;
create trigger events_guard before insert on public.events for each row execute function public.events_guard();

-- Kiểm tra: số sự kiện 24 giờ qua (bình thường chỉ vài chục)
--   select count(*) from public.events where at > now() - interval '24 hours';
