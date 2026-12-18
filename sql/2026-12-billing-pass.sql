-- 수입 차수 '대납' 표시 (2026-12)
-- 고객 대신 받아 그대로 내보내는 돈(심사비 등)을 수입실적·잔액 계산에서 빼기 위한 표시.
-- 입금 기록(금액·날짜)은 그대로 두고, 차수별 true/false만 추가로 저장함.

alter table med_records  add column if not exists billing_pass jsonb not null default '[]'::jsonb;
alter table cert_records add column if not exists billing_pass jsonb not null default '[]'::jsonb;

-- 품목 표(contract_items)로 복사할 때 대납 차수는 금액 0으로 넣음 (내 일정·잔금·월별 수입 계산에서 제외)
create or replace function public.sync_contract_item_row(p_team text, r jsonb)
 returns void
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_dates jsonb := coalesce(nullif(r->'billing_dates', 'null'::jsonb), '[]'::jsonb);
  v_paid  jsonb := coalesce(nullif(r->'billing_paid', 'null'::jsonb), '[]'::jsonb);
  v_pass  jsonb := coalesce(nullif(r->'billing_pass', 'null'::jsonb), '[]'::jsonb);
  v_bill  jsonb;
  v_recv  jsonb;
begin
  if coalesce(nullif(r->>'record_type', ''), 'contract') <> 'contract' then return; end if;
  if (select count(*) from public.contract_items where team = p_team and record_id = r->>'id') > 1 then return; end if;
  select coalesce(jsonb_agg(case when coalesce((v_paid->>(ord - 1)::int)::boolean, false)
                                  and d ~ '^\d{4}-\d{2}-\d{2}$' and d::date <= (now() at time zone 'Asia/Seoul')::date
                                 then to_jsonb(d) else '""'::jsonb end order by ord), '[]'::jsonb)
    into v_recv from jsonb_array_elements_text(v_dates) with ordinality as t(d, ord);
  select coalesce(jsonb_agg(case when coalesce((v_pass->>(ord - 1)::int)::boolean, false) then '0'::jsonb else b end order by ord), '[]'::jsonb)
    into v_bill from jsonb_array_elements(coalesce(nullif(r->'billing', 'null'::jsonb), '[]'::jsonb)) with ordinality as t(b, ord);
  insert into public.contract_items (id, team, record_id, item_name, stages, target_date, done_date, renew_cycle, expire_date,
      amount, amount_currency, billing, billing_dates, billing_currencies, billing_received, expense, expense_detail)
  values (
      case p_team when 'med' then 'mi_' else 'ci_' end || (r->>'id'), p_team, r->>'id', coalesce(r->>'product', ''),
      case p_team when 'med' then coalesce(nullif(r->'stages', 'null'::jsonb), '[]'::jsonb)
                  else coalesce(to_jsonb(string_to_array(nullif(r->>'stage', ''), ', ')), '[]'::jsonb) end,
      r->>'due_date', r->>'issue_date', r->>'renew_cycle', r->>'expire_date',
      coalesce((r->>'amount')::numeric, 0), coalesce(nullif(r->>'amount_currency', ''), 'KRW'),
      v_bill, v_dates,
      coalesce(nullif(r->'billing_currencies', 'null'::jsonb), '[]'::jsonb), v_recv,
      coalesce((r->>'expense')::numeric, 0), coalesce(nullif(r->'expense_detail', 'null'::jsonb), '[]'::jsonb))
  on conflict (id) do update set
      amount = excluded.amount, amount_currency = excluded.amount_currency, billing = excluded.billing,
      billing_dates = excluded.billing_dates, billing_currencies = excluded.billing_currencies,
      billing_received = excluded.billing_received;
end $function$;
