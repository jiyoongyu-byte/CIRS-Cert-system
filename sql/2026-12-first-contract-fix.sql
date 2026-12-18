-- 의료기기 최초계약일 정정 (데이터 확인 팝업 답변 기준) — 상태: 초안, 미적용. 적용은 이사님 승인 후.
-- 근거(2026-12-17 조회): first_contract 질문 대상 23건 중 17건 답변(정상임 14, 수정함 3, 기타 0), 미답변 6건(윤미령 담당).
-- '수정함' 3건은 담당자(유재용)가 입력 창의 '계약일'(start_date)만 고쳤고, 최초계약일은 잠금이라 그대로 남음.
-- 이 3건을 현재 start_date 값으로 맞춘다. 잠금 트리거를 이 작업 동안만 끄고 다시 켠다.

begin;
alter table public.med_records disable trigger trg_lock_first_dates;

update public.med_records m set first_contract_date = m.start_date
where m.id in ('dvagztp1mq65kg29',   -- 2026-06-03 → 2026-07-15
               'i4x1itfjmq66hrsh',   -- 2026-05-29 → 2026-10-22
               'yss1tcvmmti3at82')   -- 2026-10-19 → 2026-10-22
  and m.record_type = 'contract' and coalesce(m.start_date, '') <> '';

alter table public.med_records enable trigger trg_lock_first_dates;
commit;

-- 확인 조회: 3건의 first_contract_date = start_date 여야 함
-- select id, client, first_contract_date, start_date from public.med_records
-- where id in ('dvagztp1mq65kg29','i4x1itfjmq66hrsh','yss1tcvmmti3at82');
