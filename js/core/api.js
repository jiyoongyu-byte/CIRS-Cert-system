// js/core/api.js — Supabase 통신 전담 (기존 테이블 구조 유지)
// 테이블: med_records, cert_records, revenue_plan (로그인은 Supabase Auth)

const SUPABASE_URL = 'https://dbbpyrrxgpphfdqvpsva.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRiYnB5cnJ4Z3BwaGZkcXZwc3ZhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAzNjU2MTgsImV4cCI6MjA5NTk0MTYxOH0.R3SGiIuHsvlJC293141oSmbbV47nkrEitDVBMBFkdbg';

import { maskPass } from './utils.js';

export let sb = null;
export function initSb() {
    if (window.supabase && !sb) {
        sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    }
    return sb;
}

// ── med_records 저장 ──────────────────────────────────────────────
export async function saveMedRecord(record) {
    const client = initSb(); if (!client) return;
    try {
        const { error } = await client.from('med_records').upsert({
            id: record.id, year: record.year,
            record_type: record.recordType, client: record.client,
            product: record.product || '', grade: record.grade || '',
            biztype: record.biztype || '', stage: record.stage || '',
            stages: record.stages || [], progress: record.progress || '',
            manager: record.manager || '',
            start_date: record.startdate || null, due_date: record.duedate || null, issue_date: record.issuedate || null,
            status: record.status || '진행중',
            amount: record.amount || 0, amount_currency: record.amountCurrency || 'KRW',
            billing: record.billingRaw || record.billing || [0,0,0,0,0],
            billing_dates: record.billingDates || ['','','','',''],
            billing_currencies: record.billingCurrencies || ['KRW','KRW','KRW','KRW','KRW'],
            billing_notes: record.billingNotes || ['','','','',''],
            billing_paid: record.billingPaid || [],              // 차수별 입금 확인
            billing_pass: record.billingPass || [],              // 차수별 대납 표시
            items: record.items || [], billing_item: record.billingItem || [],   // 품목 여러 개: 품목 목록 · 차수별 품목 번호
            renew_cycle: record.renewcycle || '', expire_date: record.expiredate || null,
            consult_status: record.consultStatus || '', fail_reason: record.failReason || '',
            note: record.note || '', contact_name: record.contactName || '',
            contact_phone: record.contactPhone || '', contact_email: record.contactEmail || '',
            quote_date: record.quoteDate || null, quote_amount: record.quoteAmount || 0,
            quote_file: record.quoteFile || '',
            exp_audit: record.expAudit || 0, exp_test: record.expTest || 0,
            exp_trip: record.expTrip || 0, exp_extra: _extraForRow(record.expExtra),
            // 비용 지출일 · 상담 보고 항목 (월간 실적보고용)
            exp_audit_date: record.expAuditDate || null, exp_test_date: record.expTestDate || null,
            exp_trip_date:  record.expTripDate  || null,
            location: record.location || '', win_prob: record.winProb || '',
            expected_month: record.expectedMonth || '', expected_amount: record.expectedAmount || 0,
            renew_consulted: !!record.renewConsulted,
        });
        if (error) throw error;
    } catch (e) { console.error('saveMedRecord 오류:', e); throw e; } // 호출부 catch 가능하도록 re-throw
}

export async function deleteMedRecord(id) {
    const client = initSb(); if (!client) return;
    try {
        const { error } = await client.from('med_records').delete().eq('id', id);
        if (error) throw error;
    } catch (e) { console.error('deleteMedRecord 오류:', e); }
}

// ── cert_records 저장 ─────────────────────────────────────────────
export async function saveCertRecord(record) {
    const client = initSb(); if (!client) return;
    try {
        const { error } = await client.from('cert_records').upsert({
            id: record.id, year: record.year,
            record_type: record.recordType, client: record.client,
            cert_type: record.certtype || '', manager: record.manager || '',
            contract_date: record.contractdate || null, date: record.date || null,
            stage: record.stage || '', issue_date: record.issuedate || null, due_date: record.duedate || null,
            contracted: record.contracted || '미계약',
            amount: record.amount || 0, amount_currency: record.amountCurrency || 'KRW',
            billing: record.billingRaw || record.billing || [0,0,0,0,0],
            billing_dates: record.billingDates || ['','','','',''],
            billing_currencies: record.billingCurrencies || ['KRW','KRW','KRW','KRW','KRW'],
            billing_notes: record.billingNotes || ['','','','',''],
            billing_paid: record.billingPaid || [],              // 차수별 입금 확인
            billing_pass: record.billingPass || [],              // 차수별 대납 표시
            items: record.items || [], billing_item: record.billingItem || [],   // 품목 여러 개: 품목 목록 · 차수별 품목 번호
            renew_cycle: record.renewcycle || '', expire_date: record.expiredate || null,
            fail_reason: record.failReason || '', note: record.note || '',
            contact_name: record.contactName || '', contact_phone: record.contactPhone || '',
            contact_email: record.contactEmail || '', quote_date: record.quoteDate || null,
            quote_amount: record.quoteAmount || 0, quote_file: record.quoteFile || '',
            cert_type_raw: record.certtypeRaw || '',
            etc_memo: record.etcMemo || '',
            exp_audit: record.expAudit || 0, exp_test: record.expTest || 0,
            exp_trip: record.expTrip || 0, exp_extra: _extraForRow(record.expExtra),
            // 비용 지출일 · 상담 보고 항목 (월간 실적보고용)
            exp_audit_date: record.expAuditDate || null, exp_test_date: record.expTestDate || null,
            exp_trip_date:  record.expTripDate  || null,
            location: record.location || '', win_prob: record.winProb || '',
            expected_month: record.expectedMonth || '', expected_amount: record.expectedAmount || 0,
            renew_consulted: !!record.renewConsulted,
        });
        if (error) throw error;
    } catch (e) { console.error('saveCertRecord 오류:', e); throw e; } // 호출부 catch 가능하도록 re-throw
}

export async function deleteCertRecord(id) {
    const client = initSb(); if (!client) return;
    try {
        const { error } = await client.from('cert_records').delete().eq('id', id);
        if (error) throw error;
    } catch (e) { console.error('deleteCertRecord 오류:', e); }
}

// ── revenue_plan 저장 ─────────────────────────────────────────────
export async function saveRevenueState(state) {
    const client = initSb(); if (!client) return;
    try {
        const { error } = await client.from('revenue_plan').upsert({
            id: 'main',
            data: {
                ...state.revenue,
                _kpiEdu: state.kpiEdu, _qualData: state.qualData,
                _eduRecords: state.eduRecords,   // 업무지시서는 work_orders 테이블로 이전됨 (_tasks 저장 안 함)
                _bottleneckReasons: state.bottleneckReasons || {},
                _strategy: state.strategy || {},       // 3년 전략기획 데이터
            },
            updated_at: new Date().toISOString(),
        });
        if (error) throw error;
    } catch (e) { console.error('saveRevenueState 오류:', e); }
}


// ── 상담 보관/복원 (보관 컬럼만 갱신 — 기존 상담상태 등 다른 값은 유지) ──
export async function setArchived(table, id, archived, reason) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = await client.from(table).update({
        archived: !!archived,
        archive_reason: archived ? (reason || '') : '',
        archived_at: archived ? new Date().toISOString().slice(0, 10) : null,
    }).eq('id', id);
    if (error) throw error;
}

// ── 월간 실적보고 (monthly_reports) ──────────────────────────────
export async function loadMonthlyReports(year) {
    const client = initSb(); if (!client) return [];
    const { data, error } = await client.from('monthly_reports').select('*').like('ym', `${year}-%`);
    if (error) { console.error('loadMonthlyReports 오류:', error); return []; }
    return data || [];
}
export async function saveMonthlyReport(row) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = await client.from('monthly_reports').upsert(row);
    if (error) throw error;
}

// ── 감사 로그 ─────────────────────────────────────────────────────
export async function logAudit(action, detail, user) {
    const client = initSb(); if (!client) return;
    try {
        await client.from('audit_logs').insert([{
            user: user || '알수없음', action, detail,
            created_at: new Date().toISOString(),
        }]);
    } catch (e) { /* audit_logs 테이블 없으면 무시 */ }
}

// ── 본사 정산 (hq_settlements 표, 2026-12 업체 행에서 분리) ─────────
// 화면·계산에서는 지금처럼 expExtra 안에 kind '본사정산' 항목으로 합쳐서 씀
const _isHq = x => x.kind === '본사정산' || x.kind === '정산';
// 업체 행 exp_extra에 남길 것: 기타 비용 + 표로 옮기기 전의 옛 본사정산(legacy)
const _extraForRow = list => (list || []).filter(x => !_isHq(x) || x.legacy).map(({ legacy, ...x }) => x);
const _hqToItem = h => ({ kind: '본사정산', id: h.id, label: h.label || '', amount: Number(h.amount || 0),
    currency: h.currency || 'KRW', date: h.settle_date || '', status: h.status || '예정' });
const _markLegacy = list => (list || []).map(x => _isHq(x) ? { ...x, legacy: true } : x);

// 입력 창의 본사 정산 행을 표에 반영: 새 행 추가, 바뀐 행 수정, 없어진 행 삭제(삭제 권한은 지윤규만, DB에서 제한)
export async function syncHqSettlements(team, recordId, rows, prevRows) {
    const client = initSb(); if (!client) return rows;
    const prev = new Map((prevRows || []).filter(x => _isHq(x) && x.id).map(x => [x.id, x]));
    const out = [];
    for (const x of rows) {
        const row = { team, record_id: recordId, label: x.label || '', amount: Number(x.amount || 0),
            currency: x.currency || 'KRW', settle_date: x.date || '', status: x.status || '예정' };
        if (x.id && prev.has(x.id)) {
            const p = prev.get(x.id); prev.delete(x.id);
            if (['label', 'amount', 'currency', 'date', 'status'].some(k => String(p[k] ?? '') !== String(x[k] ?? ''))) {
                const { error } = await client.from('hq_settlements').update({ ...row, updated_at: new Date().toISOString() }).eq('id', x.id);
                if (error) throw error;
            }
            out.push(x);
        } else {
            const { data, error } = await client.from('hq_settlements').insert(row).select('id').single();
            if (error) throw error;
            out.push({ ...x, id: data.id });
        }
    }
    for (const id of prev.keys()) {
        const { error } = await client.from('hq_settlements').delete().eq('id', id);
        if (error) throw error;
    }
    return out;
}

// ── 전체 데이터 로드 ──────────────────────────────────────────────
// 계약 건의 기준연도 = 계약일 연도 (계약일이 없거나 상담 건이면 저장된 year 유지)
const contractYear = (type, date, saved) => ((type || 'contract') === 'contract' && date) ? parseInt(String(date).slice(0, 4)) : saved;

export async function loadAllData(state) {
    const client = initSb(); if (!client) return false;
    try {
        const [mR, cR, rR, hR] = await Promise.all([
            client.from('med_records').select('*'),
            client.from('cert_records').select('*'),
            client.from('revenue_plan').select('*').eq('id','main').single(),
            client.from('hq_settlements').select('*').order('settle_date'),   // 표가 아직 없으면 빈 목록
        ]);
        const hqBy = {};
        (hR.data || []).forEach(h => (hqBy[`${h.team}:${h.record_id}`] ||= []).push(_hqToItem(h)));

        state.med = (mR.data || []).map(r => ({
            id: r.id, year: contractYear(r.record_type, r.start_date, r.year), recordType: r.record_type || 'contract',
            client: r.client || '', product: r.product || '',
            grade: r.grade || '', biztype: r.biztype || '',
            stage: r.stage || '', stages: r.stages || [],
            progress: r.progress || '', manager: r.manager || '',
            startdate: r.start_date || '', duedate: r.due_date || '', issuedate: r.issue_date || '',
            status: r.status || '',
            amount: Number(r.amount || 0), amountCurrency: r.amount_currency || 'KRW',
            billing: r.billing || [0,0,0,0,0],
            billingDates: r.billing_dates || ['','','','',''],
            billingCurrencies: r.billing_currencies || ['KRW','KRW','KRW','KRW','KRW'],
            billingNotes: r.billing_notes || ['','','','',''],
            billingPaid: r.billing_paid || [],
            billingPass: r.billing_pass || [],
            items: r.items || [], billingItem: r.billing_item || [],
            renewcycle: r.renew_cycle || '', expiredate: r.expire_date || '',
            consultStatus: r.consult_status || '', failReason: r.fail_reason || '',
            note: r.note || '', contactName: r.contact_name || '',
            contactPhone: r.contact_phone || '', contactEmail: r.contact_email || '',
            firstConsultDate: r.first_consult_date || '', firstContractDate: r.first_contract_date || '',
            quoteDate: r.quote_date || '', quoteAmount: Number(r.quote_amount || 0),
            quoteFile: r.quote_file || '', q: r.q || 1,
            expAudit: Number(r.exp_audit || 0), expTest: Number(r.exp_test || 0),
            expTrip:  Number(r.exp_trip  || 0), expExtra: _markLegacy(r.exp_extra),
            archived: !!r.archived, archiveReason: r.archive_reason || '', archivedAt: r.archived_at || '',
            expAuditDate: r.exp_audit_date || '', expTestDate: r.exp_test_date || '', expTripDate: r.exp_trip_date || '',
            location: r.location || '', winProb: r.win_prob || '',
            expectedMonth: r.expected_month || '', expectedAmount: Number(r.expected_amount || 0),
            renewConsulted: !!r.renew_consulted,
        })).map(maskPass);   // 대납 차수는 수입·잔액 계산에서 제외

        state.med.forEach(r => r.expExtra.push(...(hqBy[`med:${r.id}`] || [])));

        state.cert = (cR.data || []).map(r => ({
            id: r.id, year: contractYear(r.record_type, r.contract_date, r.year), recordType: r.record_type || 'contract',
            client: r.client || '', certtype: r.cert_type || '',
            manager: r.manager || '', contractdate: r.contract_date || '',
            date: r.date || '', stage: r.stage || '',
            issuedate: r.issue_date || '', duedate: r.due_date || '', contracted: r.contracted || '미계약',
            amount: Number(r.amount || 0), amountCurrency: r.amount_currency || 'KRW',
            billing: r.billing || [0,0,0,0,0],
            billingDates: r.billing_dates || ['','','','',''],
            billingCurrencies: r.billing_currencies || ['KRW','KRW','KRW','KRW','KRW'],
            billingNotes: r.billing_notes || ['','','','',''],
            billingPaid: r.billing_paid || [],
            billingPass: r.billing_pass || [],
            items: r.items || [], billingItem: r.billing_item || [],
            renewcycle: r.renew_cycle || '', expiredate: r.expire_date || '',
            failReason: r.fail_reason || '', note: r.note || '',
            contactName: r.contact_name || '', contactPhone: r.contact_phone || '',
            contactEmail: r.contact_email || '', quoteDate: r.quote_date || '',
            quoteAmount: Number(r.quote_amount || 0), quoteFile: r.quote_file || '',
            certtypeRaw: r.cert_type_raw || '',
            firstConsultDate: r.first_consult_date || '', firstContractDate: r.first_contract_date || '',
            etcMemo: r.etc_memo || '', q: r.q || 1,
            expAudit: Number(r.exp_audit || 0), expTest: Number(r.exp_test || 0),
            expTrip:  Number(r.exp_trip  || 0), expExtra: _markLegacy(r.exp_extra),
            archived: !!r.archived, archiveReason: r.archive_reason || '', archivedAt: r.archived_at || '',
            expAuditDate: r.exp_audit_date || '', expTestDate: r.exp_test_date || '', expTripDate: r.exp_trip_date || '',
            location: r.location || '', winProb: r.win_prob || '',
            expectedMonth: r.expected_month || '', expectedAmount: Number(r.expected_amount || 0),
            renewConsulted: !!r.renew_consulted,
        })).map(maskPass);   // 대납 차수는 수입·잔액 계산에서 제외
        state.cert.forEach(r => r.expExtra.push(...(hqBy[`cert:${r.id}`] || [])));

        const rd = rR.data?.data || {};
        state.revenue = {};
        Object.keys(rd).forEach(k => {
            if (k === '_kpiEdu')                 state.kpiEdu = rd[k] || {};
            else if (k === '_qualData')          state.qualData = rd[k];
            else if (k === '_eduRecords')        state.eduRecords = rd[k] || [];
            else if (k === '_tasks')             { /* 구 업무지시서 — work_orders 테이블로 이전됨, 무시 */ }
            else if (k === '_bottleneckReasons') state.bottleneckReasons = rd[k] || {};
            else if (k === '_strategy')          state.strategy = rd[k] || {};  // 3년 전략기획 복원
            else                                 state.revenue[k] = rd[k];
        });

        // 업무지시서: 서버가 로그인 사용자 열람 범위만 돌려줌
        state.tasks = await loadWorkOrders().catch(e => { console.error('loadWorkOrders 오류:', e); return []; });

        return true;
    } catch (e) {
        console.error('loadAllData 오류:', e);
        return false;
    }
}

// ── 로그인 (Supabase Auth: 이메일 + 비밀번호) ─────────────────────
export async function authSignIn(email, password) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
}
export async function authSignOut() {
    const client = initSb(); if (client) await client.auth.signOut();
}
export async function authGetSession() {
    const client = initSb(); if (!client) return null;
    const { data } = await client.auth.getSession();
    return data?.session || null;
}
// 현재 비밀번호 확인 (재로그인 방식)
export async function authVerifyPassword(pw) {
    const client = initSb(); if (!client) return false;
    const session = await authGetSession(); if (!session) return false;
    const { error } = await client.auth.signInWithPassword({ email: session.user.email, password: pw });
    return !error;
}
// 비밀번호 변경 + 첫 로그인 변경 완료 표시
export async function authChangePassword(newPw) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = await client.auth.updateUser({ password: newPw });
    if (error) throw error;
    const r = await client.rpc('wo_set_pw_changed');
    if (r.error) throw r.error;
}
// 내 계정 연결 정보 (서버 규칙상 본인 행만 조회됨)
export async function loadMyAccount() {
    const client = initSb(); if (!client) return null;
    const { data, error } = await client.from('user_accounts').select('name,role,pw_changed').maybeSingle();
    if (error) throw error;
    return data;
}

// ── 업무지시서 (work_orders / work_order_events) ─────────────────
// 조회: 서버(RLS)가 지시자·수신자 본인 건만 반환 (지윤규·대표이사는 전체)
export async function loadWorkOrders() {
    const client = initSb(); if (!client) return [];
    const [o, e] = await Promise.all([
        client.from('work_orders').select('*').order('order_date', { ascending: false }),
        client.from('work_order_events').select('*').order('at', { ascending: true }),
    ]);
    if (o.error) throw o.error;
    if (e.error) throw e.error;
    const ev = {};
    (e.data || []).forEach(x => { (ev[x.order_id] = ev[x.order_id] || []).push(x); });
    return (o.data || []).map(r => ({
        id: r.id, type: r.type, team: r.team, priority: r.priority,
        from: r.from_name, to: r.to_name, date: r.order_date, due: r.due || '',
        content: r.content, project: r.project, status: r.status,
        bubbleId: r.bubble_id || '',            // 협조요청이 연결된 단계 말풍선
        // completedDate: 작업수행완료(최종) 일자 — 대시보드·보고서의 '완료' 기준
        completedDate: r.status === '작업수행완료' ? (r.complete_date || r.order_date) : '',
        reportDate: r.complete_date || '',      // 수신자 처리완료 보고일
        completeNote: r.complete_note || '',
        history: ev[r.id] || [],
    }));
}
async function _rpc(name, args) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { data, error } = await client.rpc(name, args);
    if (error) throw error;
    return data;
}
export const woCreate = (a) => _rpc('wo_create', {
    p_to: a.to, p_type: a.type, p_team: a.team, p_priority: a.priority,
    p_due: a.due || null, p_content: a.content, p_project: a.project || '', p_date: a.date || null });
export const woUpdate = (id, a) => _rpc('wo_update', {
    p_id: id, p_to: a.to, p_team: a.team, p_priority: a.priority,
    p_due: a.due || null, p_content: a.content, p_project: a.project || '' });
export const woTransition = (id, action, note = '') => _rpc('wo_transition', { p_id: id, p_action: action, p_note: note });
export const woDelete = (id) => _rpc('wo_delete', { p_id: id });
export const woLinkBubble = (id, bubbleId) => _rpc('wo_link_bubble', { p_id: id, p_bubble: bubbleId });   // 협조요청 ↔ 단계 말풍선

// ── 담당자 확인 팝업 (contract_items 품목 + 업체 행 + data_checks 답변) ──
export async function loadDataCheckInputs() {
    const client = initSb(); if (!client) return null;
    const [i, m, c, d, h] = await Promise.all([
        client.from('contract_items').select('*'),
        client.from('med_records').select('id,client,manager,product,stage,progress,status,issue_date,archived,first_contract_date,amount,amount_currency,start_date,exp_audit,exp_test,exp_trip,exp_extra'),
        client.from('cert_records').select('id,client,manager,cert_type,stage,issue_date,archived,amount,amount_currency,contract_date,exp_audit,exp_test,exp_trip,exp_extra'),
        client.from('data_checks').select('*'),
        client.from('hq_settlements').select('team,record_id,amount,currency,settle_date'),   // 표가 아직 없으면 빈 목록
    ]);
    const err = i.error || m.error || c.error || d.error;
    if (err) throw err;
    const records = {};
    (m.data || []).forEach(r => { records[`med:${r.id}`] = r; });
    (c.data || []).forEach(r => { records[`cert:${r.id}`] = r; });
    // 본사 정산도 지출 합계 확인에 포함 (exp_extra 뒤에 붙임, 통화·날짜 포함)
    (h.data || []).forEach(x => records[`${x.team}:${x.record_id}`]?.exp_extra?.push?.({ amount: x.amount, currency: x.currency, date: x.settle_date }));
    return { items: i.data || [], records, checks: d.data || [] };
}
export async function saveDataChecks(rows) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = await client.from('data_checks').upsert(rows);
    if (error) throw error;
}

// ── 알림 (notifications: 미확인 조회·확인 처리·실시간 구독) ──
export async function loadNotifications(me) {
    const client = initSb(); if (!client) return [];
    const { data, error } = await client.from('notifications').select('*')
        .eq('recipient', me).is('acknowledged_at', null).order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
}
export async function ackNotification(id) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = await client.from('notifications').update({ acknowledged_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
}
export function subscribeNotifications(me, onInsert) {   // 반환: 구독 해제 함수
    const client = initSb(); if (!client) return () => {};
    const ch = client.channel('notif-' + Date.now())
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient=eq.${me}` },
            p => onInsert(p.new))
        .subscribe();
    return () => client.removeChannel(ch);
}

// ── 단계 말풍선 (stage_bubbles: 품목별 진행 단계) ──
export async function loadBubbles() {
    const client = initSb(); if (!client) return [];
    const { data, error } = await client.from('stage_bubbles').select('*').not('item_id', 'is', null).order('seq');
    if (error) throw error;
    return data || [];
}
export async function saveBubble(row) {   // id 있으면 수정, 없으면 추가
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = row.id
        ? await client.from('stage_bubbles').update({ ...row, updated_at: new Date().toISOString() }).eq('id', row.id)
        : await client.from('stage_bubbles').insert(row);
    if (error) throw error;
}
export async function deleteBubble(id) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = await client.from('stage_bubbles').delete().eq('id', id);
    if (error) throw error;
}
// ── 말풍선 숙제 (project_items 중 bubble_id 있는 행) ──
export async function loadBubbleHw() {
    const client = initSb(); if (!client) return [];
    const { data, error } = await client.from('project_items').select('*').not('bubble_id', 'is', null).order('created_at');
    if (error) throw error;
    return data || [];
}
export async function saveBubbleHw(row) {   // id 있으면 수정, 없으면 추가
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = row.id
        ? await client.from('project_items').update({ ...row, updated_at: new Date().toISOString() }).eq('id', row.id)
        : await client.from('project_items').insert(row);
    if (error) throw error;
}
export async function deleteBubbleHw(id) {
    const client = initSb(); if (!client) throw new Error('DB 연결 실패');
    const { error } = await client.from('project_items').delete().eq('id', id);
    if (error) throw error;
}
