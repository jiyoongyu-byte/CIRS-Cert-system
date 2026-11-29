-- sql/2026-11-collab-bubble-remind.sql — 협조요청 ↔ 단계 말풍선 연결 + 미수락 협조요청 재촉 예약 작업
-- 상태: 2026-11-29 Supabase 적용, 조회로 칸·함수·예약 작업 확인 (적용 전 되돌림 테스트로 재촉 규칙 확인)
-- 1) work_orders.bubble_id 칸 추가(비워 둘 수 있음)  2) 연결 함수  3) 재촉 함수  4) 평일 09:00(KST) 예약 실행

-- 1) 협조요청이 어느 단계 말풍선에서 나왔는지 (말풍선 삭제 시 연결만 해제)
alter table public.work_orders add column if not exists bubble_id uuid references public.stage_bubbles(id) on delete set null;

-- 2) 연결: 요청자 본인(또는 지윤규)만, 협조요청 건만
create or replace function public.wo_link_bubble(p_id uuid, p_bubble uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.work_orders set bubble_id = p_bubble
   where id = p_id and type = 'collab'
     and (from_name = public.wo_me_name() or public.wo_me_name() = '지윤규');
  if not found then raise exception '연결 권한이 없거나 협조요청이 아닙니다.'; end if;
end $$;
grant execute on function public.wo_link_bubble(uuid, uuid) to authenticated;

-- 3) 재촉: 요청 후 1영업일이 지나도 수락(확인) 전인 협조요청 → 수신자에게 하루 1회, 기한 전날까지
create or replace function public.collab_remind()
returns integer language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  n     integer;
begin
  insert into public.notifications (recipient, kind, ref_table, ref_id, title)
  select w.to_name, '재촉', 'work_orders', w.id::text,
         format('[재촉] 협조요청 수락 대기 · %s → %s · %s', w.from_name, w.to_name,
                left(split_part(coalesce(w.content, ''), E'\n', 1), 40))
    from public.work_orders w
   where w.type = 'collab' and w.status = '지시' and w.deleted_at is null and coalesce(w.to_name, '') <> ''
     and (select count(*) from generate_series(w.order_date + 1, today, interval '1 day') d
           where extract(isodow from d) < 6) >= 1                      -- 요청일 다음 날부터 평일 1일 이상 경과
     and (w.due is null or today <= w.due - 1)                          -- 기한 전날까지
     and not exists (select 1 from public.notifications x               -- 오늘 이미 보냈으면 제외
                      where x.kind = '재촉' and x.ref_id = w.id::text
                        and (x.created_at at time zone 'Asia/Seoul')::date = today);
  get diagnostics n = row_count;
  return n;
end $$;

-- 4) 예약 실행: 월~금 00:00 UTC = 09:00 KST (공휴일은 구분하지 않음)
create extension if not exists pg_cron;
select cron.unschedule('collab-remind') where exists (select 1 from cron.job where jobname = 'collab-remind');
select cron.schedule('collab-remind', '0 0 * * 1-5', 'select public.collab_remind()');
