-- 계약 1건에 품목 여러 개 (2026-12)
-- 업체 행(med_records·cert_records)에 품목 목록(items)과 차수별 품목 번호(billing_item)를 저장하고,
-- 저장할 때 품목 표(contract_items)를 품목 수만큼 나눠 맞춤. 품목이 1개 이하인 계약은 지금까지와 같음.
-- items: [{ id, name, amount }] (2개 이상일 때만 값이 있음), billing_item: [차수별 품목 번호(0부터)]

alter table med_records  add column if not exists items jsonb not null default '[]'::jsonb;
alter table med_records  add column if not exists billing_item jsonb not null default '[]'::jsonb;
alter table cert_records add column if not exists items jsonb not null default '[]'::jsonb;
alter table cert_records add column if not exists billing_item jsonb not null default '[]'::jsonb;

create or replace function public.sync_contract_item_row(p_team text, r jsonb)
 returns void
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_dates jsonb := coalesce(nullif(r->'billing_dates', 'null'::jsonb), '[]'::jsonb);
  v_paid  jsonb := coalesce(nullif(r->'billing_paid', 'null'::jsonb), '[]'::jsonb);
  v_pass  jsonb := coalesce(nullif(r->'billing_pass', 'null'::jsonb), '[]'::jsonb);
  v_curs  jsonb := coalesce(nullif(r->'billing_currencies', 'null'::jsonb), '[]'::jsonb);
  v_items jsonb := coalesce(nullif(r->'items', 'null'::jsonb), '[]'::jsonb);
  v_bi    jsonb := coalesce(nullif(r->'billing_item', 'null'::jsonb), '[]'::jsonb);
  v_base  text  := case p_team when 'med' then 'mi_' else 'ci_' end || (r->>'id');
  v_cur   text  := coalesce(nullif(r->>'amount_currency', ''), 'KRW');
  v_keep  text[];
  v_bill  jsonb;
  v_recv  jsonb;
  it      record;
begin
  if coalesce(nullif(r->>'record_type', ''), 'contract') <> 'contract' then return; end if;
  select coalesce(jsonb_agg(case when coalesce((v_paid->>(ord - 1)::int)::boolean, false)
                                  and d ~ '^\d{4}-\d{2}-\d{2}$' and d::date <= (now() at time zone 'Asia/Seoul')::date
                                 then to_jsonb(d) else '""'::jsonb end order by ord), '[]'::jsonb)
    into v_recv from jsonb_array_elements_text(v_dates) with ordinality as t(d, ord);
  select coalesce(jsonb_agg(case when coalesce((v_pass->>(ord - 1)::int)::boolean, false) then '0'::jsonb else b end order by ord), '[]'::jsonb)
    into v_bill from jsonb_array_elements(coalesce(nullif(r->'billing', 'null'::jsonb), '[]'::jsonb)) with ordinality as t(b, ord);

  -- 이 계약에 남길 품목 id (품목 2개 이상이면 목록의 id들, 아니면 기본 품목 하나)
  if jsonb_typeof(v_items) = 'array' and jsonb_array_length(v_items) >= 2 then
    select array_agg(e->>'id') into v_keep from jsonb_array_elements(v_items) e;
  else
    v_keep := array[v_base];
  end if;
  -- 목록에서 빠진 품목 삭제. 진행 단계나 확인 답변이 달린 품목은 막음
  if exists (select 1 from public.contract_items ci
              where ci.team = p_team and ci.record_id = r->>'id' and not (ci.id = any(v_keep))
                and (exists (select 1 from public.stage_bubbles b where b.item_id = ci.id)
                  or exists (select 1 from public.data_checks d where d.item_id = ci.id))) then
    raise exception '진행 단계나 확인 답변이 달린 품목은 삭제할 수 없습니다';
  end if;
  delete from public.contract_items ci where ci.team = p_team and ci.record_id = r->>'id' and not (ci.id = any(v_keep));

  -- 품목 2개 이상: 품목마다 금액과 그 품목에 속한 차수만 넣음
  if array_length(v_keep, 1) >= 2 then
    for it in select e, (ord - 1)::int as k from jsonb_array_elements(v_items) with ordinality as t(e, ord) loop
      insert into public.contract_items (id, team, record_id, item_name, stages, target_date, done_date, renew_cycle, expire_date,
          amount, amount_currency, billing, billing_dates, billing_currencies, billing_received)
      select it.e->>'id', p_team, r->>'id', coalesce(it.e->>'name', ''), '[]'::jsonb,
             r->>'due_date', r->>'issue_date', r->>'renew_cycle', r->>'expire_date',
             coalesce((it.e->>'amount')::numeric, 0), v_cur,
             coalesce(jsonb_agg(v_bill->i order by i), '[]'::jsonb),
             coalesce(jsonb_agg(coalesce(v_dates->i, '""'::jsonb) order by i), '[]'::jsonb),
             coalesce(jsonb_agg(coalesce(v_curs->i, to_jsonb(v_cur)) order by i), '[]'::jsonb),
             coalesce(jsonb_agg(coalesce(v_recv->i, '""'::jsonb) order by i), '[]'::jsonb)
        from generate_series(0, jsonb_array_length(v_bill) - 1) i
       where coalesce((v_bi->>i)::int, 0) = it.k
      on conflict (id) do update set
          item_name = excluded.item_name, amount = excluded.amount, amount_currency = excluded.amount_currency,
          billing = excluded.billing, billing_dates = excluded.billing_dates,
          billing_currencies = excluded.billing_currencies, billing_received = excluded.billing_received
        where contract_items.team = excluded.team and contract_items.record_id = excluded.record_id;
    end loop;
    return;
  end if;

  -- 품목 1개 (지금까지와 같음)
  insert into public.contract_items (id, team, record_id, item_name, stages, target_date, done_date, renew_cycle, expire_date,
      amount, amount_currency, billing, billing_dates, billing_currencies, billing_received, expense, expense_detail)
  values (
      v_base, p_team, r->>'id', coalesce(r->>'product', ''),
      case p_team when 'med' then coalesce(nullif(r->'stages', 'null'::jsonb), '[]'::jsonb)
                  else coalesce(to_jsonb(string_to_array(nullif(r->>'stage', ''), ', ')), '[]'::jsonb) end,
      r->>'due_date', r->>'issue_date', r->>'renew_cycle', r->>'expire_date',
      coalesce((r->>'amount')::numeric, 0), v_cur,
      v_bill, v_dates, v_curs, v_recv,
      coalesce((r->>'expense')::numeric, 0), coalesce(nullif(r->'expense_detail', 'null'::jsonb), '[]'::jsonb))
  on conflict (id) do update set
      amount = excluded.amount, amount_currency = excluded.amount_currency, billing = excluded.billing,
      billing_dates = excluded.billing_dates, billing_currencies = excluded.billing_currencies,
      billing_received = excluded.billing_received;
end $function$;
