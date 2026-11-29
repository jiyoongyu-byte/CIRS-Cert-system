-- 2026-11 말풍선을 품목(contract_items) 단위로 연결 + 품목 분할 수입에 예정일·입금일 보강
-- 상태: 미적용 (승인 후 적용). 삭제 작업 없음. revenue_items 삭제는 보류.

-- 1) 말풍선: 품목 연결 칸 추가, 기존 업체 연결 칸은 비워 둘 수 있게만 변경 (stage_bubbles 0건)
alter table public.stage_bubbles add column if not exists item_id text references public.contract_items(id) on delete cascade;
alter table public.stage_bubbles alter column record_table drop not null;
alter table public.stage_bubbles alter column record_id drop not null;
create index if not exists stage_bubbles_item_idx on public.stage_bubbles (item_id);

-- 2) 품목 분할 수입 날짜 (billing 금액 배열과 같은 순서)
--    billing_dates: 차수별 예정일 / billing_received: 차수별 실제 입금일(비면 잔금 예정)
alter table public.contract_items add column if not exists billing_dates jsonb not null default '[]'::jsonb;
alter table public.contract_items add column if not exists billing_received jsonb not null default '[]'::jsonb;

update public.contract_items ci set billing_dates = coalesce(m.billing_dates, '[]'::jsonb)
from public.med_records m where ci.team = 'med' and ci.id = 'mi_' || m.id;
update public.contract_items ci set billing_dates = coalesce(c.billing_dates, '[]'::jsonb)
from public.cert_records c where ci.team = 'cert' and ci.id = 'ci_' || c.id;

-- 오늘 이전 날짜는 입금된 것으로 간주(현행 실적 계산과 동일), 미래 날짜는 입금 전
update public.contract_items set billing_received = (
  select coalesce(jsonb_agg(case when d ~ '^\d{4}-\d{2}-\d{2}$' and d::date <= current_date then to_jsonb(d) else '""'::jsonb end order by ord), '[]'::jsonb)
  from jsonb_array_elements_text(billing_dates) with ordinality as t(d, ord)
) where jsonb_array_length(billing_dates) > 0;
