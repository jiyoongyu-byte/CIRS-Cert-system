-- 의료기기 계약의 본사 몫 % (2026-12)
-- 본사(HQ) 의료기기팀과 나누는 계약의 본사 비율. 한국 몫 = 100 − 본사 몫. 수입실적에는 한국 몫만 집계함.
-- 초기값: 담당자가 윤미령인 계약(중국 등록 건) 70, 그 외 0. 담당자가 수정 창에서 고칠 수 있음.

alter table med_records add column if not exists hq_ratio numeric not null default 0 check (hq_ratio between 0 and 100);
update med_records set hq_ratio = 70 where record_type = 'contract' and manager = '윤미령';
