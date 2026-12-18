-- 로그인 계정 삭제 기록 (2026-12, 적용 완료)
-- 윤미령: 중국에서 접속이 되지 않아 시스템을 사용하지 않기로 함. 로그인 계정만 삭제하고 구성원(staff) 정보는 유지.
-- 한 번도 로그인하지 않은 계정임을 확인한 뒤 삭제함.

delete from public.user_accounts where name = '윤미령';
delete from auth.users where id = 'ee6846ab-4e45-4d99-a9a7-de95d8633bf5';
