-- 2026-11 타임라인 v2: 준비·진행 항목, 개인 비고, 수입·잔금 내역, 갱신 차수 연결
-- 적용 후 sql/ 폴더에 보관.

-- 1) 계약업체별 준비사항·진행사항
create table if not exists public.project_items (
  id uuid primary key default gen_random_uuid(),
  record_table text not null check (record_table in ('cert_records', 'med_records')),
  record_id text not null,
  kind text not null check (kind in ('준비', '진행')),
  content text not null check (length(btrim(content)) > 0),
  assignee text not null default '',
  due_date date,
  done boolean not null default false,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) 개인 비고 (작성자 본인만 수정·삭제는 앱에서 제한)
create table if not exists public.personal_notes (
  id uuid primary key default gen_random_uuid(),
  record_table text not null check (record_table in ('cert_records', 'med_records')),
  record_id text not null,
  author text not null,
  content text not null check (length(btrim(content)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3) 수입·잔금 내역 (분납 건별)
--    planned_date: 예정일 (잔금 예정 표시용)
--    received_date: 실제 입금일 (없으면 아직 예정 상태). 실적은 이 날짜 기준.
create table if not exists public.revenue_items (
  id uuid primary key default gen_random_uuid(),
  record_table text not null check (record_table in ('cert_records', 'med_records')),
  record_id text not null,
  planned_date date,
  received_date date,
  amount numeric not null,
  currency text not null default 'KRW',
  memo text not null default '',
  created_at timestamptz not null default now()
);

-- 4) 갱신 계약의 이전 차수 연결 (최초계약일은 계열 첫 계약일을 복사해 고정)
alter table public.cert_records add column if not exists prev_record_id text;
alter table public.med_records add column if not exists prev_record_id text;

-- 5) RLS: 기존 테이블과 같은 방식(허용 전체). 화면 제한은 앱에서 처리, DB 보완은 별도 과제.
alter table public.project_items enable row level security;
alter table public.personal_notes enable row level security;
alter table public.revenue_items enable row level security;
create policy "allow_all_project_items" on public.project_items for all using (true) with check (true);
create policy "allow_all_personal_notes" on public.personal_notes for all using (true) with check (true);
create policy "allow_all_revenue_items" on public.revenue_items for all using (true) with check (true);
