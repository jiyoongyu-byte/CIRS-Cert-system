// js/core/schedule.js — 타임라인 v2 데이터 계산 (연도 판정, 종결·이월, 잔금, 월별 달성률, 일정 항목). DB 호출 없음.
// 수입·잔금은 contract_items 행(billing / billing_dates / billing_received / billing_currencies) 기준

import { toKRW } from './utils.js';

// 날짜 문자열을 YYYY-MM-DD로 정규화. 해석 불가면 ''
export function ymd(s) {
    const m = String(s || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}

// 기준 연도 = 최초계약일 연도 (최초계약일 없으면 계약일 연도)
export function baseYear(rec) {
    const d = ymd(rec.first_contract_date) || ymd(rec.contract_date) || ymd(rec.start_date);
    return d ? Number(d.slice(0, 4)) : null;
}

// 종결 = 발급일 있음 / 단계(인증 stage·의료기기 progress) '완료' / 의료기기 status 완료·취소·보류 / 아카이브됨 (DB 행 기준)
const CLOSED_STATUS = ['완료', '취소', '보류'];
export function isClosed(rec) {
    return !!ymd(rec.issue_date) || rec.stage === '완료' || rec.progress === '완료'
        || CLOSED_STATUS.includes(rec.status) || rec.archived === true;
}

// 이월 = 진행 중이고 기준 연도가 현재 연도보다 이전
export function isCarriedOver(rec, nowYear) {
    const y = baseYear(rec);
    return !isClosed(rec) && y !== null && y < nowYear;
}

// 품목 분납 차수 목록 { amount, currency, planned, received }. 차수 통화가 비면 계약 통화
// 입금일이 비어 있어도 예정일이 오늘 이전이면 입금으로 봄 (현행 실적 계산과 동일, 실제 입금일 입력 화면이 생기기 전까지)
export function installments(item) {
    const cur = item.amount_currency || 'KRW';
    const today = localToday();
    return (item.billing || []).map((amt, i) => {
        const planned = ymd((item.billing_dates || [])[i]);
        return {
            amount: Number(amt || 0),
            currency: (item.billing_currencies || [])[i] || cur,
            planned,
            received: ymd((item.billing_received || [])[i]) || (planned && planned <= today ? planned : ''),
        };
    });
}

// 오늘 날짜 YYYY-MM-DD (사용자 PC 시간대 기준)
export function localToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 잔금 = 계약금액 − 입금 완료 차수 합계 → { currency, value }
// 차수 통화가 모두 계약 통화면 그 통화로, 섞여 있으면 원화(입금일 분기 환율)로 계산
export function balanceOf(item) {
    const cur = item.amount_currency || 'KRW';
    const list = installments(item).filter(b => b.amount);
    const paid = list.filter(b => b.received);
    if (list.every(b => b.currency === cur)) {
        return { currency: cur, value: Number(item.amount || 0) - paid.reduce((s, b) => s + b.amount, 0) };
    }
    const ref = list.find(b => b.planned)?.planned || '';
    return { currency: 'KRW', value: toKRW(Number(item.amount || 0), cur, ref) - paid.reduce((s, b) => s + toKRW(b.amount, b.currency, b.received), 0) };
}

// 월별 계획·실적 집계 (12개월, 원화). 계획 = 차수 예정일 기준, 실적 = 차수 입금일 기준
// 누적 달성률 = 누적 실적 / 누적 계획 (계획이 0이면 null)
export function monthlyRevenue(items, year) {
    const rows = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, plan: 0, actual: 0 }));
    for (const it of items) {
        for (const b of installments(it)) {
            if (b.planned && Number(b.planned.slice(0, 4)) === year) rows[Number(b.planned.slice(5, 7)) - 1].plan += toKRW(b.amount, b.currency, b.planned);
            if (b.received && Number(b.received.slice(0, 4)) === year) rows[Number(b.received.slice(5, 7)) - 1].actual += toKRW(b.amount, b.currency, b.received);
        }
    }
    let cumPlan = 0, cumActual = 0;
    for (const r of rows) {
        cumPlan += r.plan;
        cumActual += r.actual;
        r.cumRate = cumPlan ? cumActual / cumPlan : null;
    }
    return rows;
}

// 스케줄러 항목 생성: 준비·진행 기한, 입금(초록), 예정 잔금(테두리), 기한 지남 표시
// owner 필터는 호출 측에서 처리. tasks = project_items, items = contract_items
// 반환 항목: { date, kind, label, recordId, itemId, overdue }
export function scheduleEvents(tasks, items, today) {
    const events = [];
    for (const p of tasks) {
        const d = ymd(p.due_date);
        if (d && !p.done) events.push({ date: d, kind: 'task', label: p.content, recordId: p.record_id, owner: p.assignee, overdue: d < today });
    }
    for (const it of items) {
        for (const b of installments(it)) {
            if (!b.amount) continue;
            const amt = `${b.amount.toLocaleString()} ${b.currency}`;
            if (b.received) events.push({ date: b.received, kind: 'received', label: `입금 ${amt}`, recordId: it.record_id, itemId: it.id, overdue: false });
            else if (b.planned) events.push({ date: b.planned, kind: 'balance', label: `잔금 예정 ${amt}`, recordId: it.record_id, itemId: it.id, overdue: b.planned < today });
        }
    }
    return events.sort((a, b) => a.date.localeCompare(b.date));
}
