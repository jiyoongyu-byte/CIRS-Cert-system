-- 계약 품목 테이블 신설 (업체 1건 : 품목 N건) + 한국지사 비율 자동 계산 + 공동 지출 배분
-- 원칙: 기존 med_records / cert_records 행은 업체 정보로 유지. 품목은 하위 테이블에 둔다.
-- 비율: 실무 수행 70% + 영업 수행 30% (둘 다 100%, 둘 다 아님 0%) — 체크값에서 자동 계산
-- 정산 방향: collected_by='kr'이면 본사 몫(금액 − 한국 몫)을 중국 본사로 송금예정,
--           collected_by='cn'이면 중국이 수금하고 한국 몫(kr_amount)을 한국이 정산받음.
-- 적용 전 검토용 파일 — 승인 후에만 Supabase에 적용할 것.

-- ── 1. 품목 ──────────────────────────────────────────────────────
create table if not exists public.contract_items (
  id              text primary key,
  team            text not null check (team in ('med','cert')),
  record_id       text not null,                       -- 업체 행 (med_records.id 또는 cert_records.id)
  item_name       text not null default '',            -- 품목 / 모델명
  do_work         boolean not null default true,       -- 실무 수행 (한국지사)
  do_sales        boolean not null default true,       -- 영업 수행 (한국지사)
  kr_ratio        int generated always as (
                    (case when do_work then 70 else 0 end) + (case when do_sales then 30 else 0 end)
                  ) stored,                            -- 한국지사 비율 (%)
  stages          jsonb not null default '[]'::jsonb,  -- 진행 단계 (복수)
  target_date     text,                                -- 완료 목표일
  done_date       text,                                -- 완료일/인증서발급일
  renew_cycle     text,                                -- 허가증 갱신 주기
  expire_date     text,                                -- 인증 만료일
  amount          numeric not null default 0,          -- 품목 계약금액
  amount_currency text not null default 'KRW',
  collected_by    text not null default 'kr' check (collected_by in ('kr','cn')),
                                                       -- 수금 주체: kr=한국 수금 후 본사 송금 / cn=중국 수금 후 한국에 정산
                                                       -- cn이면 한국 몫(kr_amount)은 정산 수령 예정(외화 → 정산일 환율로 원화 환산)
  kr_amount       numeric generated always as (amount * (case when do_work then 70 else 0 end + case when do_sales then 30 else 0 end) / 100) stored,
  remit_amount    numeric generated always as (amount - amount * (case when do_work then 70 else 0 end + case when do_sales then 30 else 0 end) / 100) stored,
  billing         jsonb not null default '[]'::jsonb,  -- 수입 분할 (차수별 금액·일자)
  expense         numeric not null default 0,          -- 품목 직접 지출 합계
  expense_detail  jsonb not null default '[]'::jsonb,  -- 지출 상세 (심사·시험·출장·기타)
  remit_done_date text,                                -- 본사 송금 완료일 (분기 정산 시 기록)
  created_at      timestamptz not null default now()
);
create index if not exists contract_items_record_idx on public.contract_items(team, record_id);

-- ── 2. 공동 지출 (여러 품목에 걸친 비용) ───────────────────────────
create table if not exists public.shared_costs (
  id          text primary key,
  team        text not null check (team in ('med','cert')),
  record_id   text not null,
  label       text not null default '',
  amount      numeric not null default 0,
  cost_date   text,
  alloc_mode  text not null default 'equal' check (alloc_mode in ('equal','ratio')),
  created_at  timestamptz not null default now()
);
create table if not exists public.shared_cost_alloc (
  cost_id  text not null references public.shared_costs(id) on delete cascade,
  item_id  text not null references public.contract_items(id) on delete cascade,
  amount   numeric not null default 0,                 -- 이 품목에 배분된 금액
  primary key (cost_id, item_id)
);

-- ── 3. 기존 데이터 이관: 업체 행 → 품목 1건 (비율 100%, 금액 변동 없음) ──
insert into public.contract_items (id, team, record_id, item_name, do_work, do_sales, stages,
  target_date, done_date, renew_cycle, expire_date, amount, amount_currency, billing,
  expense, expense_detail)
select 'mi_' || id, 'med', id, coalesce(product, ''), true, true, coalesce(stages, '[]'::jsonb),
  due_date, issue_date, renew_cycle, expire_date, coalesce(amount, 0), coalesce(amount_currency, 'KRW'),
  coalesce(billing, '[]'::jsonb), coalesce(expense, 0), coalesce(expense_detail, '[]'::jsonb)
from public.med_records
where record_type = 'contract'
on conflict (id) do nothing;

insert into public.contract_items (id, team, record_id, item_name, do_work, do_sales, stages,
  target_date, done_date, renew_cycle, expire_date, amount, amount_currency, billing,
  expense, expense_detail)
select 'ci_' || id, 'cert', id, coalesce(product, ''), true, true,
  coalesce(to_jsonb(string_to_array(nullif(stage, ''), ', ')), '[]'::jsonb),
  due_date, issue_date, renew_cycle, expire_date, coalesce(amount, 0), coalesce(amount_currency, 'KRW'),
  coalesce(billing, '[]'::jsonb), coalesce(expense, 0), coalesce(expense_detail, '[]'::jsonb)
from public.cert_records
where record_type = 'contract'
on conflict (id) do nothing;

-- 참고: 이관 후 검증 쿼리 (금액 합계가 기존과 같은지 확인)
-- select team, sum(amount) from public.contract_items group by team;
-- select team, sum(amount) from public.med_records where record_type='contract' group by team;
