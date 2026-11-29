-- sql/2026-11-drop-legacy-passwords-tasks.sql — 구 방식 잔여 데이터 정리 + 퇴사자 계정 정지 (2026-11-30, 이사님 승인)
-- 상태: 2026-11-30 Supabase 적용, 조회로 확인
-- 1) app_settings: 예전 로그인 방식의 평문 비밀번호 사본(9명). 로그인은 Supabase Auth 사용 → 표 삭제(백업 안 함, 되돌릴 수 없음)
-- 2) revenue_plan.data._tasks: 구 업무지시서 18건(모두 work_orders로 이전 확인) → 백업 표로 옮긴 뒤 제거
-- 3) 퇴사자(박성재) 로그인 정지: 계정·이력·업무지시는 보존, banned_until 해제로 복구 가능

-- 1)
drop table if exists public.app_settings;

-- 2)
create table if not exists public.legacy_tasks_backup (
  id          bigint generated always as identity primary key,
  data        jsonb not null,
  backed_up_at timestamptz not null default now()
);
alter table public.legacy_tasks_backup enable row level security;
drop policy if exists "legacy_tasks_select" on public.legacy_tasks_backup;
create policy "legacy_tasks_select" on public.legacy_tasks_backup for select to authenticated using (true);
insert into public.legacy_tasks_backup (data)
  select data->'_tasks' from public.revenue_plan where id = 'main' and data ? '_tasks';
update public.revenue_plan set data = data - '_tasks' where id = 'main' and data ? '_tasks';

-- 3)
update auth.users set banned_until = 'infinity'
 where id = (select auth_uid from public.user_accounts where name = '박성재');
