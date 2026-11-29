-- sql/2026-11-audit-logs.sql — 수정 이력(감사 기록) 표. 코드의 logAudit()가 이미 이 표에 기록하도록 되어 있으나 표가 없어 누락되던 문제 해결
-- 상태: 2026-11-29 Supabase 적용
-- 기록은 로그인 사용자만 추가·조회 가능, 수정·삭제 불가(이력 보존)

create table if not exists public.audit_logs (
  id         bigint generated always as identity primary key,
  "user"     text not null default '',
  action     text not null default '',
  detail     text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);

alter table public.audit_logs enable row level security;
drop policy if exists "audit_logs_insert" on public.audit_logs;
create policy "audit_logs_insert" on public.audit_logs for insert to authenticated with check (true);
drop policy if exists "audit_logs_select" on public.audit_logs;
create policy "audit_logs_select" on public.audit_logs for select to authenticated using (true);
