-- 2026-12 조직도 표시 팀(org_group) 칸 추가 — 윤미령을 조직도 'HQ 의료기기(중국)' 칸에 표시
-- 소속 팀(team)은 '의료기기팀' 그대로 두어 메뉴·담당 배정·확인 팝업은 변함없음. org_group이 비어 있으면 소속 팀 칸에 표시.
alter table staff add column if not exists org_group text;
update staff set org_group = 'HQ 의료기기(중국)' where name = '윤미령';
-- 확인
select name, team, org_group, status from staff order by team, sort_order;
