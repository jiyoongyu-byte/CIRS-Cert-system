-- sql/2026-11-billing-paid.sql — 차수별 '입금 확인' 칸 추가 (수입 실적 = 입금 확인된 차수, 입금일 기준, 오늘까지)
-- 상태: 2026-11-30 Supabase 적용 (이사님 승인), 조회로 입금됨 70개 확인
-- 1) med_records·cert_records.billing_paid (jsonb, 차수별 true/false)
-- 2) 기존 값: 금액이 있고 날짜가 오늘(한국 시간) 이하인 차수 = 입금됨(true) → 적용 시점의 실적 숫자 그대로 유지
-- 3) 품목 동기화 트리거: contract_items.billing_received = 입금 확인된 차수의 날짜(오늘 이하)만
-- 4) 품목 1회 재동기화

alter table public.med_records  add column if not exists billing_paid jsonb not null default '[]'::jsonb;
alter table public.cert_records add column if not exists billing_paid jsonb not null default '[]'::jsonb;

update public.med_records r set billing_paid = coalesce((
  select jsonb_agg(coalesce(nullif(b.v, '')::numeric, 0) > 0 and coalesce(r.billing_dates->>(b.o - 1)::int, '') ~ '^\d{4}-\d{2}-\d{2}$'
                   and (r.billing_dates->>(b.o - 1)::int)::date <= (now() at time zone 'Asia/Seoul')::date order by b.o)
    from jsonb_array_elements_text(coalesce(r.billing, '[]'::jsonb)) with ordinality as b(v, o)), '[]'::jsonb)
 where r.record_type = 'contract';
update public.cert_records r set billing_paid = coalesce((
  select jsonb_agg(coalesce(nullif(b.v, '')::numeric, 0) > 0 and coalesce(r.billing_dates->>(b.o - 1)::int, '') ~ '^\d{4}-\d{2}-\d{2}$'
                   and (r.billing_dates->>(b.o - 1)::int)::date <= (now() at time zone 'Asia/Seoul')::date order by b.o)
    from jsonb_array_elements_text(coalesce(r.billing, '[]'::jsonb)) with ordinality as b(v, o)), '[]'::jsonb)
 where r.record_type = 'contract';

create or replace function public.sync_contract_item_row(p_team text, r jsonb)
returns void language plpgsql set search_path = public as $$
declare
  v_dates jsonb := coalesce(nullif(r->'billing_dates', 'null'::jsonb), '[]'::jsonb);
  v_paid  jsonb := coalesce(nullif(r->'billing_paid', 'null'::jsonb), '[]'::jsonb);
  v_recv  jsonb;
begin
  if coalesce(nullif(r->>'record_type', ''), 'contract') <> 'contract' then return; end if;
  if (select count(*) from public.contract_items where team = p_team and record_id = r->>'id') > 1 then return; end if;

  -- 입금일 = 입금 확인(true)된 차수의 날짜, 오늘 이하만
  select coalesce(jsonb_agg(case when coalesce((v_paid->>(ord - 1)::int)::boolean, false)
                                  and d ~ '^\d{4}-\d{2}-\d{2}$' and d::date <= (now() at time zone 'Asia/Seoul')::date
                                 then to_jsonb(d) else '""'::jsonb end order by ord), '[]'::jsonb)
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

-- 4) 재동기화
select public.sync_contract_item_row('med',  to_jsonb(m)) from public.med_records  m where m.record_type = 'contract';
select public.sync_contract_item_row('cert', to_jsonb(c)) from public.cert_records c where c.record_type = 'contract';
