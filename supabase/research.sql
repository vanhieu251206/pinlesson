-- Pinlesson: dữ liệu nghiên cứu cho trang Quản trị → tab Nghiên cứu. Chạy 1 lần trong SQL Editor.
-- Chỉ trả về dữ liệu ĐÃ BỎ THÔNG TIN NHẬN DIỆN: không tên, không SĐT, không địa chỉ, không email, không ghi chú,
-- không nội dung bài dạy, không số tài khoản. Gia sư được xáo thứ tự ngẫu nhiên, không kèm mã tài khoản.
-- Vị trí chỉ trả về theo ô ~2km và chỉ những ô có từ 3 gia sư trở lên.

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
            )), '[]'::jsonb) from jsonb_array_elements(coalesce(d.data->'families', '[]'::jsonb)) f),
          'students', (select coalesce(jsonb_agg(jsonb_build_object(
              'fid', s->>'familyId', 'grade', s->>'grade', 'subject', s->>'subject', 'fee', s->'fee', 'status', s->>'status'
            )), '[]'::jsonb) from jsonb_array_elements(coalesce(d.data->'students', '[]'::jsonb)) s),
          'slots', (select coalesce(jsonb_agg(jsonb_build_object(
              'fid', l->>'familyId', 'weekday', l->'weekday', 'start', l->>'start', 'minutes', l->'minutes',
              'members', jsonb_array_length(coalesce(l->'members', '[]'::jsonb)),
              'active', coalesce(l->>'until', '') = ''
            )), '[]'::jsonb) from jsonb_array_elements(coalesce(d.data->'slots', '[]'::jsonb)) l),
          'sessions', (select coalesce(jsonb_agg(jsonb_build_object(
              'fid', e->>'familyId', 'date', e->>'date', 'start', e->>'start', 'minutes', e->'minutes',
              'kind', e->>'kind', 'status', e->>'status', 'reason', e->>'cancelReason',
              'owes', coalesce(e->>'owesMakeup', 'false') = 'true', 'cancelFee', e->'cancelFee',
              'checkin', e #>> '{checkIn,method}',
              'att', (select coalesce(jsonb_agg(jsonb_build_object(
                  'present', a->'present', 'fee', a->'fee', 'absentFee', a->'absentFee',
                  'log', coalesce(a->>'taught', '') <> '' or coalesce(a->>'homework', '') <> '',
                  'hw', a->>'hwDone', 'tags', jsonb_array_length(coalesce(a->'tags', '[]'::jsonb))
                )), '[]'::jsonb) from jsonb_array_elements(coalesce(e->'attendees', '[]'::jsonb)) a)
            )), '[]'::jsonb) from jsonb_array_elements(coalesce(d.data->'sessions', '[]'::jsonb)) e),
          'payments', (select coalesce(jsonb_agg(jsonb_build_object(
              'fid', p->>'familyId', 'date', p->>'date', 'amount', p->'amount', 'method', p->>'method'
            )), '[]'::jsonb) from jsonb_array_elements(coalesce(d.data->'payments', '[]'::jsonb)) p)
        ) as t
        from public.pinlesson_db d
      ) x
    ), '[]'::jsonb),

    'cells', coalesce((
      select jsonb_agg(c order by c.families desc)
      from (
        select round((f->>'lat')::numeric * 50) / 50 as lat, round((f->>'lng')::numeric * 50) / 50 as lng,
          count(*) as families, count(distinct d.user_id) as tutors
        from public.pinlesson_db d, jsonb_array_elements(coalesce(d.data->'families', '[]'::jsonb)) f
        where coalesce(f->>'lat', '') <> '' and coalesce(f->>'lng', '') <> ''
        group by 1, 2
        having count(distinct d.user_id) >= 3
      ) c
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.admin_research() from public, anon;
grant execute on function public.admin_research() to authenticated;
