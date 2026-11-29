-- 2026-11 업체 행(med_records / cert_records) 저장 시 품목(contract_items) 자동 동기화 트리거 + 기존 계약 1회 재동기화
-- 상태: 적용 완료 (2026-11-29). 재동기화 후 업체 행과 차이 0건, 트리거 동작·2건 이상 시 미동기화를 되돌리는 테스트로 확인. 삭제 작업 없음.
-- 대상: 계약 건(record_type이 'contract' 또는 비어 있음). 품목 id = 'mi_' / 'ci_' + 업체 id (업체 1건 : 품목 1건 전제)
-- 동기화 칸: 계약금액·통화·차수 금액·예정일·차수 통화, 입금일(오늘 이전 예정일 = 입금, 현행 실적 계산과 동일)
-- 품목이 없으면 새로 만든다(최초 이관 SQL과 같은 값). 품목명·단계·지출 등 다른 칸은 기존 품목이면 건드리지 않는다.
-- 업체 행 하나에 품목이 2건 이상이면(의료기기 한 계약에 품목별 비용을 나눈 경우) 동기화하지 않는다. 품목별 금액은 품목에서 직접 관리.
-- 인증은 계약 1건 = 품목 1건(돈은 계약 단위), 결과물은 품목의 단계로 관리하는 것을 전제로 한다.

create or replace function public.sync_contract_item_row(p_team text, r jsonb) returns void
language plpgsql as $$
declare
  v_dates jsonb := coalesce(nullif(r->'billing_dates', 'null'::jsonb), '[]'::jsonb);
  v_recv  jsonb;
begin
  if coalesce(nullif(r->>'record_type', ''), 'contract') <> 'contract' then return; end if;
  if (select count(*) from public.contract_items where team = p_team and record_id = r->>'id') > 1 then return; end if;

  select coalesce(jsonb_agg(case when d ~ '^\d{4}-\d{2}-\d{2}$' and d::date <= current_date then to_jsonb(d) else '""'::jsonb end order by ord), '[]'::jsonb)
    into v_recv from jsonb_array_elements_text(v_dates) with ordinality as t(d, ord);

  insert into public.contract_items (id, team, record_id, item_name, stages, target_date, done_date, renew_cycle, expire_date,
      amount, amount_currency, billing, billing_dates, billing_currencies, billing_received, expense, expense_detail)
  values (
      case p_team when 'med' then 'mi_' else 'ci_' end || (r->>'id'), p_team, r->>'id', coalesce(r->>'product', ''),
      case p_team when 'med' then coalesce(nullif(r->'stages', 'null'::jsonb), '[]'::jsonb)
                  else coalesce(to_jsonb(string_to_array(nullif(r->>'stage', ''), ', ')), '[]'::jsonb) end,
      r->>'due_date', r->>'issue_date', r->>'renew_cycle', r->>'expire_date',
      coalesce((r->>'amount')::numeric, 0), coalesce(nullif(r->>'amount_currency', ''), 'KRW'),
      coalesce(nullif(r->'billing', 'null'::jsonb), '[]'::jsonb), v_dates,
      coalesce(nullif(r->'billing_currencies', 'null'::jsonb), '[]'::jsonb), v_recv,
      coalesce((r->>'expense')::numeric, 0), coalesce(nullif(r->'expense_detail', 'null'::jsonb), '[]'::jsonb))
  on conflict (id) do update set
      amount = excluded.amount, amount_currency = excluded.amount_currency, billing = excluded.billing,
      billing_dates = excluded.billing_dates, billing_currencies = excluded.billing_currencies,
      billing_received = excluded.billing_received;
end $$;

create or replace function public.trg_sync_contract_item() returns trigger
language plpgsql as $$
begin
  perform public.sync_contract_item_row(case tg_table_name when 'med_records' then 'med' else 'cert' end, to_jsonb(new));
  return new;
end $$;

drop trigger if exists trg_sync_contract_item on public.med_records;
create trigger trg_sync_contract_item after insert or update on public.med_records
  for each row execute function public.trg_sync_contract_item();
drop trigger if exists trg_sync_contract_item on public.cert_records;
create trigger trg_sync_contract_item after insert or update on public.cert_records
  for each row execute function public.trg_sync_contract_item();

-- 기존 계약 1회 재동기화 (11-23 이관 이후 바뀐 금액·새 계약 반영)
select public.sync_contract_item_row('med', to_jsonb(m)) from public.med_records m;
select public.sync_contract_item_row('cert', to_jsonb(c)) from public.cert_records c;
