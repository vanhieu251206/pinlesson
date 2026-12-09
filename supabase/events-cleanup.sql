-- Pinlesson: mỗi ngày tự xoá sự kiện ẩn danh cũ hơn 90 ngày (dashboard chỉ đọc 60 ngày gần nhất).
-- Giữ bảng events không phình mãi nếu bị spam. Chạy 1 lần trong SQL Editor.

create extension if not exists pg_cron;

-- chạy 03:00 giờ VN (20:00 UTC) mỗi ngày; chạy lại file này chỉ cập nhật lịch cũ, không tạo trùng
select cron.schedule(
  'pinlesson-events-cleanup',
  '0 20 * * *',
  $$ delete from public.events where at < now() - interval '90 days' $$
);

-- Xem lịch: select * from cron.job;
-- Bỏ lịch:  select cron.unschedule('pinlesson-events-cleanup');
