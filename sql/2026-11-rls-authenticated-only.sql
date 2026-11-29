-- sql/2026-11-rls-authenticated-only.sql — '모두 허용(로그인 없이도)' 접근 정책을 로그인 사용자 전용으로 변경 (2026-11-30)
-- 상태: 2026-11-30 Supabase 적용 (되돌림 테스트 후 적용, 실제 사이트 13개 화면·실시간 알림 정상 확인)
-- 정책 내용(조건)은 그대로 두고 적용 대상만 public → authenticated 로 바꿈.
-- 예외: staff 조회(로그인 화면 이름 목록용)는 공개 유지, staff 추가·수정만 로그인 사용자로.
-- 예약 작업(postgres)·보안 정의 트리거는 정책과 무관하게 동작.

alter policy "allow all"                 on public.med_records       to authenticated;
alter policy "allow all"                 on public.cert_records      to authenticated;
alter policy "allow all"                 on public.revenue_plan      to authenticated;
alter policy "allow all"                 on public.exchange_rates    to authenticated;
alter policy "allow_all_data_checks"     on public.data_checks       to authenticated;
alter policy "allow_all_notifications"   on public.notifications     to authenticated;
alter policy "allow_all_personal_notes"  on public.personal_notes    to authenticated;
alter policy "allow_all_project_items"   on public.project_items     to authenticated;
alter policy "allow_all_stage_bubbles"   on public.stage_bubbles     to authenticated;
alter policy "allow_all_bubble_requests" on public.bubble_requests   to authenticated;
alter policy "allow_all_revenue_items"   on public.revenue_items     to authenticated;
alter policy "mr select"                 on public.monthly_reports   to authenticated;
alter policy "mr insert"                 on public.monthly_reports   to authenticated;
alter policy "mr update"                 on public.monthly_reports   to authenticated;
alter policy "staff insert"              on public.staff             to authenticated;
alter policy "staff update"              on public.staff             to authenticated;
-- app_settings 는 2026-11-drop-legacy-passwords-tasks.sql 에서 표 자체를 삭제
