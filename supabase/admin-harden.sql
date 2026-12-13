-- Pinlesson — Nhóm B: làm 2 hàm quản trị "miễn nhiễm" với JSON rác do người dùng tự nhập.
-- Mỗi gia sư ghi được BẤT KỲ JSON nào vào dòng của mình (RLS chỉ chặn ghi hộ người khác).
-- Nếu ai cố tình lưu families = "x" (không phải mảng) hay lat = "abc" (không phải số),
-- hàm cũ sẽ raise exception → sập trang Quản trị. Bản này bỏ qua dữ liệu hỏng thay vì lỗi.
-- Chạy 1 lần trong SQL Editor, SAU admin.sql / platform.sql / research.sql.

-- Đếm phần tử mảng an toàn: không phải mảng -> 0
create or replace function public.jlen(j jsonb) returns int
language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(j) = 'array' then jsonb_array_length(j) else 0 end $$;

-- Trả về mảng để duyệt an toàn: không phải mảng -> mảng rỗng
create or replace function public.jarr(j jsonb) returns jsonb
language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end $$;

/* ---------- admin_stats: bản an toàn (thay bản ở platform.sql) ---------- */
-- Nhanh: nguồn + thiết bị của mọi người dùng tính 1 lượt (DISTINCT ON) thay vì quét events 2 lần cho mỗi người
create index if not exists events_user_at on public.events (user_id, at) where user_id is not null;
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
        public.jlen(d.data->'families') as families,
        public.jlen(d.data->'students') as students,
        (select count(*) from jsonb_array_elements(public.jarr(d.data->'sessions')) s where s->>'status' = 'done') as done,
        public.jlen(d.data->'payments') as payments,
        fs.src, lp.platform
      from auth.users au
      left join public.pinlesson_db d on d.user_id = au.id
      left join (select distinct on (e.user_id) e.user_id, e.src from public.events e
        where e.user_id is not null and e.src is not null order by e.user_id, e.at) fs on fs.user_id = au.id
      left join (select distinct on (e.user_id) e.user_id, e.platform from public.events e
        where e.user_id is not null and e.platform is not null order by e.user_id, e.at desc) lp on lp.user_id = au.id
    ) u),
    'events', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select (e.at at time zone 'Asia/Ho_Chi_Minh')::date as day, e.name, coalesce(e.src, '') as src,
        coalesce(e.platform, '') as platform, count(distinct e.device) as devices
      from public.events e
      where e.at > now() - interval '60 days'
      group by 1, 2, 3, 4
    ) x)
  ) into r;
  return r;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

/* ---------- admin_research: bản an toàn (thay bản ở research.sql) ---------- */
create or replace function public.admin_research() returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;

  select jsonb_build_object(
    'tutors', coalesce((
      select jsonb_agg(x.t order by x.k)
      from (
        select random() as k, jsonb_build_object(
          'bank', coalesce(d.data #>> '{settings,bankAcc}', '') <> '',
          'families', (select coalesce(jsonb_agg(jsonb_build_object(
              'id', f->>'id', 'billing', f->>'billing',
              'archived', coalesce(f->>'archived', 'false') = 'true',
              'located', coalesce(f->>'lat', '') <> '',
              'notice', f #> '{policy,noticeHours}', 'late', f #> '{policy,lateChargePct}', 'makeup', f #> '{policy,makeupOnNotice}',
              'packageSize', f->'packageSize', 'monthlyFee', f->'monthlyFee'
            )), '[]'::jsonb) from jsonb_array_elements(public.jarr(d.data->'families')) f),
          'students', (select coalesce(jsonb_agg(jsonb_build_object(
              'fid', s->>'familyId', 'grade', s->>'grade', 'subject', s->>'subject', 'fee', s->'fee', 'status', s->>'status'
            )), '[]'::jsonb) from jsonb_array_elements(public.jarr(d.data->'students')) s),
          'slots', (select coalesce(jsonb_agg(jsonb_build_object(
              'fid', l->>'familyId', 'weekday', l->'weekday', 'start', l->>'start', 'minutes', l->'minutes',
              'members', public.jlen(l->'members'),
              'active', coalesce(l->>'until', '') = ''
            )), '[]'::jsonb) from jsonb_array_elements(public.jarr(d.data->'slots')) l),
          'sessions', (select coalesce(jsonb_agg(jsonb_build_object(
              'fid', e->>'familyId', 'date', e->>'date', 'start', e->>'start', 'minutes', e->'minutes',
              'kind', e->>'kind', 'status', e->>'status', 'reason', e->>'cancelReason',
              'owes', coalesce(e->>'owesMakeup', 'false') = 'true', 'cancelFee', e->'cancelFee',
              'checkin', e #>> '{checkIn,method}',
              'att', (select coalesce(jsonb_agg(jsonb_build_object(
                  'present', a->'present', 'fee', a->'fee', 'absentFee', a->'absentFee',
                  'log', coalesce(a->>'taught', '') <> '' or coalesce(a->>'homework', '') <> '',
                  'hw', a->>'hwDone', 'tags', public.jlen(a->'tags')
                )), '[]'::jsonb) from jsonb_array_elements(public.jarr(e->'attendees')) a)
            )), '[]'::jsonb) from jsonb_array_elements(public.jarr(d.data->'sessions')) e),
          'payments', (select coalesce(jsonb_agg(jsonb_build_object(
              'fid', p->>'familyId', 'date', p->>'date', 'amount', p->'amount', 'method', p->>'method'
            )), '[]'::jsonb) from jsonb_array_elements(public.jarr(d.data->'payments')) p)
        ) as t
        from public.pinlesson_db d
      ) x
    ), '[]'::jsonb),

    'cells', coalesce((
      select jsonb_agg(c order by c.families desc)
      from (
        select round((f->>'lat')::numeric * 50) / 50 as lat, round((f->>'lng')::numeric * 50) / 50 as lng,
          count(*) as families, count(distinct d.user_id) as tutors
        from public.pinlesson_db d, jsonb_array_elements(public.jarr(d.data->'families')) f
        -- chỉ lấy toạ độ ĐÚNG là số thập phân (chặn 'abc' làm lỗi phép ép kiểu)
        where f->>'lat' ~ '^-?[0-9]{1,3}(\.[0-9]+)?$' and f->>'lng' ~ '^-?[0-9]{1,3}(\.[0-9]+)?$'
        group by 1, 2
        having count(distinct d.user_id) >= 3
      ) c
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.admin_research() from public, anon;
grant execute on function public.admin_research() to authenticated;
