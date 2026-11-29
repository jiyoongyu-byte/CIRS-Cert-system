-- sql/2026-11-security-hardening.sql — Supabase 보안 자문 보완 (2026-11-30)
-- 상태: 2026-11-30 Supabase 적용 (적용 전 되돌림 테스트 9항목 확인, 적용 후 보안 자문 재조회)
-- 1) RLS 꺼진 표 3개: RLS 켜고 로그인 사용자만 읽기·쓰기 (로그인 없이 접근 차단)
-- 2) 내부용 함수(재촉·알림 트리거)는 API 호출 차단, 말풍선 연결 함수는 로그인 사용자만
-- 3) search_path 미고정 함수 4개 고정
-- ※ '유출 비밀번호 차단'은 SQL이 아닌 Supabase 대시보드(Authentication → 설정)에서 켜야 함

-- 1) RLS
alter table public.contract_items    enable row level security;
alter table public.shared_costs      enable row level security;
alter table public.shared_cost_alloc enable row level security;
drop policy if exists "auth_all_contract_items" on public.contract_items;
create policy "auth_all_contract_items" on public.contract_items for all to authenticated using (true) with check (true);
drop policy if exists "auth_all_shared_costs" on public.shared_costs;
create policy "auth_all_shared_costs" on public.shared_costs for all to authenticated using (true) with check (true);
drop policy if exists "auth_all_shared_cost_alloc" on public.shared_cost_alloc;
create policy "auth_all_shared_cost_alloc" on public.shared_cost_alloc for all to authenticated using (true) with check (true);

-- 2) 함수 실행 권한 (예약 작업은 postgres 권한으로 실행되어 영향 없음, 트리거는 권한과 무관하게 동작)
revoke execute on function public.collab_remind()       from public, anon, authenticated;
revoke execute on function public.notify_wo_event()     from public, anon, authenticated;
revoke execute on function public.notify_new_consult()  from public, anon, authenticated;
revoke execute on function public.wo_link_bubble(uuid, uuid) from public, anon;
grant  execute on function public.wo_link_bubble(uuid, uuid) to authenticated;

-- 3) search_path 고정
alter function public.wo_events_immutable()                set search_path = public;
alter function public.lock_first_dates()                   set search_path = public;
alter function public.sync_contract_item_row(text, jsonb)  set search_path = public;
alter function public.trg_sync_contract_item()             set search_path = public;
