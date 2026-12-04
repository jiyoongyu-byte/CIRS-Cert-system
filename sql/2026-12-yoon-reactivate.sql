-- sql/2026-12-yoon-reactivate.sql — 윤미령 업무 재개: 상태 '본사 전출' → '재직' (로그인·담당 배정·확인 팝업 대상 복귀, 이관 팝업 제외)
-- 상태: 2026-12-04 지윤규 지시, Supabase 적용 후 조회로 확인
-- 이전 값: team '의료기기팀', status '본사 전출', status_date 2026-07-31
-- 팀은 당분간 '의료기기팀' 유지 ('본사의료기기팀' 분리는 수익 배분 작업과 함께 코드 변경 후 진행)
update public.staff set status = '재직', status_date = '2026-12-04' where name = '윤미령';
insert into public.audit_logs ("user", action, detail) values ('지윤규', '구성원 수정', '윤미령: 의료기기팀/본사 전출 → 의료기기팀/재직 (업무 재개)');
