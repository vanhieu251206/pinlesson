-- Pinlesson: gọi Edge Function "remind" 5 phút/lần. Chạy 1 lần trong SQL Editor, SAU KHI đã tạo function.
-- Thay DAN_CRON_SECRET bằng giá trị CRON_SECRET (giống hệt giá trị đã đặt trong Edge Functions → Secrets).

create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.schedule(
  'pinlesson-remind',
  '*/5 * * * *',
  $$ select net.http_post(
       url := 'https://qogbnsurkftertnhjjkr.supabase.co/functions/v1/remind',
       headers := '{"Content-Type": "application/json", "x-cron-secret": "DAN_CRON_SECRET"}'::jsonb,
       body := '{}'::jsonb,
       timeout_milliseconds := 20000
     ) $$
);

-- Xem kết quả mấy lần gọi gần nhất (status 200 + {"sent":…} là chạy tốt):
--   select id, status_code, content, created from net._http_response order by id desc limit 5;
-- Tạm dừng nhắc:  select cron.unschedule('pinlesson-remind');
