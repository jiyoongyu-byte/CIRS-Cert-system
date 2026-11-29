-- 2026-11 품목 차수별 통화 칸 추가 + 담당자 확인 팝업 답변 기록 표(data_checks)
-- 상태: 적용 완료 (2026-11-29, 조회로 반영 확인). 삭제 작업 없음.

-- 1) 품목 차수별 통화 (billing 금액 배열과 같은 순서). 비어 있으면 화면에서 계약 통화로 간주
alter table public.contract_items add column if not exists billing_currencies jsonb not null default '[]'::jsonb;

update public.contract_items ci set billing_currencies = coalesce(m.billing_currencies, '[]'::jsonb)
from public.med_records m where ci.team = 'med' and ci.id = 'mi_' || m.id;
update public.contract_items ci set billing_currencies = coalesce(c.billing_currencies, '[]'::jsonb)
from public.cert_records c where ci.team = 'cert' and ci.id = 'ci_' || c.id;

-- 2) 확인 팝업 답변 기록. 품목·규칙당 최신 답변 1행
--    fingerprint: 답변 당시 품목 값(금액·차수·날짜·통화) 요약. 값이 바뀌면 다시 물음
create table if not exists public.data_checks (
  item_id     text not null references public.contract_items(id) on delete cascade,
  rule        text not null,
  fingerprint text not null,
  answer      text not null,              -- '정상임' / '수정함' / '기타'
  memo        text not null default '',
  answered_by text not null,
  answered_at timestamptz not null default now(),
  primary key (item_id, rule)
);

alter table public.data_checks enable row level security;
create policy "allow_all_data_checks" on public.data_checks for all using (true) with check (true);
