-- sql/2026-12-delete-orphan-item.sql — 업체 기록 없이 남은 품목 1건 삭제 (데이터 정리)
-- 상태: 2026-12-04 지윤규 승인, Supabase 적용 후 조회로 삭제 확인
-- 대상: 제품환경인증팀 품목, 업체(cert_records) 없음, 품목명 없음, 계약금액 1,090,000 KRW, 입금·입금일 없음, 2026-11-23 생성
-- 연결 데이터: data_checks·stage_bubbles·shared_cost_alloc 0건 (on delete cascade)
delete from public.contract_items
 where id = 'ci_saqt6rmumwocd3as'
   and not exists (select 1 from public.cert_records c where c.id = 'saqt6rmumwocd3as');
