-- 2026-12 로그인 계정이 연결된 구성원 이름 목록 함수 — 구성원 관리 창의 '계정 생성' 버튼 표시용
-- user_accounts는 본인 행만 읽을 수 있으므로(RLS), 최고 관리자(role='super')가 호출할 때만 이름 목록을 돌려준다. 그 외에는 빈 결과.
create or replace function public.account_names()
returns setof text
language sql
security definer
set search_path = public
stable
as $$
  select a.name from user_accounts a
  where exists (select 1 from user_accounts me where me.auth_uid = auth.uid() and me.role = 'super');
$$;
revoke all on function public.account_names() from public, anon;
grant execute on function public.account_names() to authenticated;
