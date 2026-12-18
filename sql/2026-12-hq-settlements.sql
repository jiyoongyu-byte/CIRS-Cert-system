-- sql/2026-12-hq-settlements.sql — 본사 정산을 업체 행(exp_extra)에서 별도 표(hq_settlements)로 분리
-- 상태: 2026-12-18 이사님 승인, Supabase 적용(마이그레이션 hq_settlements). 조회 확인: 19행·₩90,624,217·완료 7·업체 행 잔여 0·기타 비용 10행 유지·정책 4개.
-- 설계: docs/plan-settlement-v1.md (데이터 B · 인증 A · 연결 A · 화면 A)
-- 이전 대상(2026-12-18 조회): exp_extra 안의 kind '본사정산'·'정산' 19행 (의료기기 17, 인증 2). 금액은 모두 원화로 입력돼 있어 통화 KRW로 옮김.
-- 상태값: 정산일이 오늘 이전이면 '완료', 이후면 '예정' (지금 계산 기준과 같음).

begin;

-- 1) 표
create table if not exists public.hq_settlements (
  id          uuid primary key default gen_random_uuid(),
  team        text not null check (team in ('med', 'cert')),
  record_id   text not null,                                   -- med_records.id / cert_records.id
  label       text not null default '',
  amount      numeric not null check (amount > 0),             -- 원래 통화 금액
  currency    text not null default 'KRW' check (currency in ('KRW', 'RMB', 'USD')),
  settle_date text not null default '',                        -- YYYY-MM-DD
  status      text not null default '예정' check (status in ('예정', '완료')),
  memo        text not null default '',
  created_by  text not null default coalesce(public.wo_me_name(), ''),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists hq_settlements_record on public.hq_settlements (team, record_id);

-- 2) 권한: 조회는 로그인 사용자 전체, 작성·수정은 업체 담당자 + 지윤규, 삭제는 지윤규만
alter table public.hq_settlements enable row level security;

create or replace function public.hq_can_edit(p_team text, p_record text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wo_me_name() = '지윤규'
      or public.wo_me_name() = case p_team
           when 'med'  then (select manager from public.med_records  where id = p_record)
           when 'cert' then (select manager from public.cert_records where id = p_record) end
$$;
revoke all on function public.hq_can_edit(text, text) from public, anon;
grant execute on function public.hq_can_edit(text, text) to authenticated;

create policy hq_select on public.hq_settlements for select to authenticated using (true);
create policy hq_insert on public.hq_settlements for insert to authenticated with check (public.hq_can_edit(team, record_id));
create policy hq_update on public.hq_settlements for update to authenticated
  using (public.hq_can_edit(team, record_id)) with check (public.hq_can_edit(team, record_id));
create policy hq_delete on public.hq_settlements for delete to authenticated using (public.wo_me_name() = '지윤규');

-- 3) 기존 19행 이전
insert into public.hq_settlements (team, record_id, label, amount, currency, settle_date, status, created_by)
select x.team, x.id, coalesce(e->>'label', ''), (e->>'amount')::numeric, 'KRW', coalesce(e->>'date', ''),
       case when coalesce(e->>'date', '') <> '' and (e->>'date') <= to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD') then '완료' else '예정' end,
       '이전(2026-12)'
from (select 'med' team, id, exp_extra from public.med_records
      union all select 'cert', id, exp_extra from public.cert_records) x,
     jsonb_array_elements(coalesce(x.exp_extra, '[]'::jsonb)) e
where e->>'kind' in ('본사정산', '정산') and coalesce((e->>'amount')::numeric, 0) > 0;

-- 4) 업체 행에서 본사 정산 항목 제거 (기타 비용은 그대로)
update public.med_records set exp_extra = coalesce((select jsonb_agg(e) from jsonb_array_elements(exp_extra) e
  where coalesce(e->>'kind', '') not in ('본사정산', '정산')), '[]'::jsonb)
where exp_extra @> '[{"kind":"본사정산"}]' or exp_extra @> '[{"kind":"정산"}]';
update public.cert_records set exp_extra = coalesce((select jsonb_agg(e) from jsonb_array_elements(exp_extra) e
  where coalesce(e->>'kind', '') not in ('본사정산', '정산')), '[]'::jsonb)
where exp_extra @> '[{"kind":"본사정산"}]' or exp_extra @> '[{"kind":"정산"}]';

commit;

-- 확인 조회 (적용 후): 19행 / 합계 ₩90,624,217 (완료 7·예정 12) / 업체 행에 남은 본사 정산 0
-- select count(*), sum(amount) from public.hq_settlements;
-- select count(*) from (select jsonb_array_elements(exp_extra) e from public.med_records
--   union all select jsonb_array_elements(exp_extra) from public.cert_records) x where e->>'kind' in ('본사정산','정산');
