-- 2026-11 말풍선 진행 흐름 · 협조 요청 · 실시간 알림 테이블
-- 적용 후 sql/ 폴더에 보관. 재촉 알림 발송 로직은 앱에서 처리(DB 트리거 아님).

-- 1) 진행 단계 말풍선 (계약 건 단위)
create table if not exists public.stage_bubbles (
  id uuid primary key default gen_random_uuid(),
  record_table text not null check (record_table in ('cert_records', 'med_records')),
  record_id text not null,
  seq integer not null default 1,
  track text not null default '순차' check (track in ('순차', '병렬')),
  stage_name text not null check (length(btrim(stage_name)) > 0),
  owner text not null default '',
  status text not null default '대기' check (status in ('대기', '진행', '완료')),
  due_date date,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) 말풍선의 숙제(체크 항목)는 기존 project_items를 재활용 — 말풍선 연결 칸만 추가
alter table public.project_items add column if not exists bubble_id uuid references public.stage_bubbles(id) on delete cascade;

-- 3) 협조 요청 (요청 → 수락 → 수행 → 확인)
create table if not exists public.bubble_requests (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references public.stage_bubbles(id) on delete cascade,
  requester text not null,
  assignee text not null,
  content text not null check (length(btrim(content)) > 0),
  status text not null default '요청' check (status in ('요청', '수락', '수행', '확인')),
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  done_at timestamptz,
  confirmed_at timestamptz,
  last_reminded_at timestamptz
);

-- 4) 실시간 알림 (확인 버튼을 누르기 전까지 acknowledged_at 이 비어 있음)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient text not null,
  kind text not null check (kind in ('상담추가', '지시확인', '지시갱신', '협조요청', '재촉')),
  ref_table text,
  ref_id text,
  title text not null default '',
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz
);
create index if not exists notifications_open_idx on public.notifications (recipient) where acknowledged_at is null;

-- 5) RLS: 기존 테이블과 같은 방식(허용 전체). 열람 제한은 앱에서 처리, DB 보완은 별도 과제.
alter table public.stage_bubbles enable row level security;
alter table public.bubble_requests enable row level security;
alter table public.notifications enable row level security;
create policy "allow_all_stage_bubbles" on public.stage_bubbles for all using (true) with check (true);
create policy "allow_all_bubble_requests" on public.bubble_requests for all using (true) with check (true);
create policy "allow_all_notifications" on public.notifications for all using (true) with check (true);

-- 6) 실시간 구독 대상 등록 (이미 등록되어 있으면 건너뜀)
do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then
  null;
end $$;
