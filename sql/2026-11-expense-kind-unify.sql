-- 정산 재설계(2026-11-30): 지출 기타 행(exp_extra)의 종류를 '비용' / '본사정산' 두 가지로 통일
-- 대상(인증 업체 행 2건 예상): 종류 '정산' → '본사정산', 종류 '비용'이면서 항목명이 '본사정산비용' → '본사정산'
-- 금액·날짜·항목명은 바꾸지 않음. 의료기기 행은 이미 '본사정산'이라 변경 없음.
-- 상태: 2026-11-30 적용(사용자 승인). 인증 2행 변경, 조회 확인: 옛 '정산' 0건, 인증 본사정산 2건, 금액 합계 불변(₩33,257,947)

update public.cert_records c
set exp_extra = (
  select jsonb_agg(
           case when e->>'kind' = '정산'
                  or (e->>'kind' = '비용' and replace(e->>'label', ' ', '') = '본사정산비용')
                then jsonb_set(e, '{kind}', '"본사정산"')
                else e end
           order by o)
  from jsonb_array_elements(c.exp_extra) with ordinality as t(e, o)
)
where exists (
  select 1 from jsonb_array_elements(c.exp_extra) e
  where e->>'kind' = '정산'
     or (e->>'kind' = '비용' and replace(e->>'label', ' ', '') = '본사정산비용')
);

-- 확인: 남은 '정산' 0건, '본사정산' 인증 2건
-- select count(*) filter (where e->>'kind'='정산') old_kind, count(*) filter (where e->>'kind'='본사정산') hq
-- from public.cert_records c, jsonb_array_elements(c.exp_extra) e;
