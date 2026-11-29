-- sql/2026-11-notify-triggers.sql — 알림 자동 생성 트리거 (업무지시서 처리 이력 → 상대방, 새 상담 등록 → 지윤규)
-- 상태: 2026-11-29 Supabase 적용, 조회로 트리거 3개 확인 (적용 전 되돌림 테스트로 동작 확인)
-- 기존 표 변경 없음. notifications 표에 행을 넣는 트리거 2종만 추가.

-- 1) 업무지시서: 처리 이력(work_order_events)이 생기면 처리한 본인을 뺀 지시자·수신자에게 알림
create or replace function public.notify_wo_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  w   record;
  who text;
begin
  select from_name, to_name, content into w from public.work_orders where id = new.order_id;
  if not found then return new; end if;
  for who in
    select distinct x from unnest(array[w.from_name, w.to_name]) x
    where coalesce(x, '') <> '' and x is distinct from new.actor_name
  loop
    insert into public.notifications (recipient, kind, ref_table, ref_id, title)
    values (who, case when new.action = '지시' then '지시확인' else '지시갱신' end,   -- kind는 기존 check 제약 값 사용
            'work_orders', new.order_id::text,
            format('[업무지시 %s] %s · %s', new.action, coalesce(new.actor_name, ''),
                   left(split_part(coalesce(w.content, ''), E'\n', 1), 40)));
  end loop;
  return new;
end $$;

drop trigger if exists trg_notify_wo_event on public.work_order_events;
create trigger trg_notify_wo_event after insert on public.work_order_events
  for each row execute function public.notify_wo_event();

-- 2) 새 상담 등록: 지윤규에게 알림 (지윤규 본인이 등록한 건 제외)
create or replace function public.notify_new_consult()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor text := (select name from public.user_accounts where auth_uid = auth.uid());
  r     jsonb := to_jsonb(new);
begin
  if new.record_type is distinct from 'consult' or actor = '지윤규' then return new; end if;
  insert into public.notifications (recipient, kind, ref_table, ref_id, title)
  values ('지윤규', '상담추가', tg_table_name, new.id::text,
          format('[새 상담·%s] %s · %s (%s)',
                 case tg_table_name when 'med_records' then '의료기기' else '인증' end,
                 coalesce(r->>'client', ''), coalesce(nullif(r->>'product', ''), r->>'cert_type', ''),
                 coalesce(actor, r->>'manager', '')));
  return new;
end $$;

drop trigger if exists trg_notify_new_consult on public.med_records;
create trigger trg_notify_new_consult after insert on public.med_records
  for each row execute function public.notify_new_consult();
drop trigger if exists trg_notify_new_consult on public.cert_records;
create trigger trg_notify_new_consult after insert on public.cert_records
  for each row execute function public.notify_new_consult();
