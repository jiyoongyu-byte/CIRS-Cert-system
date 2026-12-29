// js/components/form-actions.js — 폼 저장/삭제/전환 로직 전담

import { getState, getCurrentYear, getCurrentUser, getMedEditId, getCertEditId,
         getMedIsContract, getCertIsContract, setMedEditId, setCertEditId,
         getEditingTaskId, setEditingTaskId, getCompletingTaskId,
         getEditingEduId, setEditingEduId, saveState, getQualData } from '../core/store.js';
import { uid, sanitize, toKRW, fmt, fmtM, quarter, isPaid, maskPass } from '../core/utils.js';
import { saveMedRecord, saveCertRecord, deleteMedRecord, deleteCertRecord, logAudit, setArchived, syncHqSettlements,
         woCreate, woUpdate, woTransition, loadWorkOrders } from '../core/api.js';
import { getBillingValues, getBillingDates, getBillingCurrencies, getBillingNotes, getBillingPaid, getBillingPass, getItems, getBillingItemIdx, MED_STAGES, closeModal } from './modal.js';

// ── 의료기기팀 저장 ───────────────────────────────────────────────
export async function saveMed() {
    const clientEl = document.getElementById('m-client');
    if (!clientEl?.value?.trim()) { alert('업체명을 입력하세요.'); return; }

    const state  = getState();
    const editId = getMedEditId();
    const isContract = getMedIsContract();
    const id     = editId || uid();
    if (isContract) { const prob = _itemsProblem(getItems('m')); if (prob) { alert(prob); return; } }
    const startdate = document.getElementById('m-startdate')?.value || '';
    // 계약 건의 기준연도 = 계약일 연도 (계약일 없으면 기존 방식)
    const y      = (isContract && startdate) ? parseInt(startdate.slice(0, 4))
                 : editId ? (state.med.find(x => x.id === editId)?.year || getCurrentYear())
                 : getCurrentYear();

    // 현재 메인 단계('완료')를 상태와 연동. 보류·취소는 보존
    // 메인 단계 칸은 숨김 처리됨 — 수정 시 기존 값을 유지해 덮어쓰지 않음
    const progressVal = document.getElementById('m-progress')?.value
                     || (editId ? (state.med.find(x => x.id === editId)?.progress || '') : '');
    const prevStatus  = document.getElementById('m-status')?.value || '진행중';
    const statusVal   = progressVal === '완료' ? '완료'
                      : (prevStatus === '완료' ? '진행중' : prevStatus);

    const record = {
        id, year: y,
        recordType: isContract ? 'contract' : 'consult',
        client:       sanitize(document.getElementById('m-client')?.value || ''),
        product:      sanitize(document.getElementById('m-product')?.value || ''),
        grade:        document.getElementById('m-grade')?.value === '기타'
                        ? (sanitize(document.getElementById('m-grade-etc')?.value || '') || '기타')
                        : (document.getElementById('m-grade')?.value || ''),
        biztype:      document.getElementById('m-biztype')?.value || '',
        stages:       Array.from(document.querySelectorAll('#m-stage-wrap input:checked')).map(x => x.value),
        stage:        Array.from(document.querySelectorAll('#m-stage-wrap input:checked')).map(x => x.value).join(', '),
        progress:     progressVal,
        manager:      document.getElementById('m-manager')?.value || '',
        startdate, duedate: document.getElementById('m-duedate')?.value || '',
        issuedate: document.getElementById('m-issuedate')?.value || '',
        status:       statusVal,
        amount:       isContract ? Number(document.getElementById('m-amount')?.value || 0) : 0,
        amountCurrency: document.getElementById('m-amount-currency')?.value || 'KRW',
        billing:        isContract ? getBillingValues('m') : [0,0,0,0,0],
        billingDates:   isContract ? getBillingDates('m')  : ['','','','',''],
        billingCurrencies: isContract ? getBillingCurrencies('m') : ['KRW','KRW','KRW','KRW','KRW'],
        billingNotes:   isContract ? getBillingNotes('m') : ['','','','',''],
        billingPaid:    isContract ? getBillingPaid('m') : [],
        billingPass:    isContract ? getBillingPass('m') : [],
        items:          isContract ? _itemsFor('mi_', id, getItems('m')) : [],
        billingItem:    isContract && getItems('m').length >= 2 ? getBillingItemIdx('m') : [],
        renewcycle:   document.getElementById('m-renewcycle')?.value || '',
        expiredate:   document.getElementById('m-expiredate')?.value || '',
        consultStatus: document.getElementById('m-consult-status')?.value || '',
        failReason:   document.getElementById('m-fail-reason')?.value || '',
        note:         sanitize(document.getElementById('m-note')?.value || ''),
        contactName:  sanitize(document.getElementById('m-contact-name')?.value || ''),
        contactPhone: sanitize(document.getElementById('m-contact-phone')?.value || ''),
        contactEmail: sanitize(document.getElementById('m-contact-email')?.value || ''),
        quoteDate:    document.getElementById('m-quote-date')?.value || '',
        quoteAmount:  Number(document.getElementById('m-quote-amount')?.value || 0),
        quoteFile:    sanitize(document.getElementById('m-quote-file')?.value || ''),
        // 향후 컨설팅 예산 참고 비용 (실제 청구 불포함)
        // 지출비용 상세 (업체별 고유 데이터)
        expAudit:     Number(document.getElementById('m-exp-audit')?.value || 0),
        expTest:      Number(document.getElementById('m-exp-test')?.value  || 0),
        expTrip:      Number(document.getElementById('m-exp-trip')?.value  || 0),
        expExtra:     getDynamicExpenses('m'),
        expAuditDate: document.getElementById('m-exp-audit-date')?.value || '',
        expTestDate:  document.getElementById('m-exp-test-date')?.value  || '',
        expTripDate:  document.getElementById('m-exp-trip-date')?.value  || '',
        location:       document.getElementById('m-location')?.value || '',
        winProb:        document.getElementById('m-win-prob')?.value || '',
        expectedMonth:  document.getElementById('m-expected-month')?.value || '',
        expectedAmount: Number(document.getElementById('m-expected-amount')?.value || 0),
        q: quarter(startdate) || 1,
    };

    // 저장 실패 시 롤백을 위해 기존 레코드 보존
    maskPass(record);   // 대납 차수는 수입·잔액 계산에서 제외
    const prevMed = editId ? state.med.find(x => x.id === editId) : null;
    const prevMedCopy = prevMed ? {...prevMed} : null;
    // 보관 정보는 수정 화면에 없으므로 기존 값 유지
    if (prevMed) Object.assign(record, { archived: prevMed.archived, archiveReason: prevMed.archiveReason, archivedAt: prevMed.archivedAt, renewConsulted: prevMed.renewConsulted });

    if (editId) {
        const i = state.med.findIndex(x => x.id === editId);
        if (i >= 0) state.med[i] = record; else state.med.push(record);
    } else {
        state.med.push(record);
    }

    try {
        await saveMedRecord(record);
    } catch (e) {
        // DB 저장 실패 → 메모리 상태 롤백
        if (editId && prevMedCopy) {
            const i = state.med.findIndex(x => x.id === editId);
            if (i >= 0) state.med[i] = prevMedCopy;
        } else {
            state.med.pop();
        }
        const msg = e?.message || String(e);
        const hint = msg.includes('column') ? '\n\n💡 Supabase에 누락된 컬럼이 있습니다. SQL 마이그레이션을 실행해 주세요.' : '';
        alert(`❌ 저장 실패\n\n${msg}${hint}`);
        // 롤백 후 모든 뷰 갱신 (완료대장 포함)
        window.renderMedContract?.(); window.renderMedConsult?.(); window.renderMedDone?.();
        return;
    }
    await _saveHq('med', record, prevMedCopy);
    await logAudit(editId ? '수정' : '신규', `'${record.client}' 의료기기팀`, getCurrentUser());
    setMedEditId(null);
    if (!isContract) await window.markRenewConsulted?.('med', record.client);
    window.closeModal?.('med');
    // 저장 성공 후 모든 뷰 갱신 (완료대장 포함 — 완료대장에서 수정해도 반영됨)
    window.renderMedContract?.(); window.renderMedConsult?.(); window.renderMedDone?.();
}

export async function deleteMed(id) {
    if (!confirm('삭제하시겠습니까?')) return;
    const state = getState();
    state.med = state.med.filter(x => x.id !== id);
    await deleteMedRecord(id);
    await logAudit('삭제', `id:${id} 의료기기팀`, getCurrentUser());
    window.renderMedContract?.(); window.renderMedConsult?.(); window.renderMedDone?.();
}

// ── 인증팀 저장 ───────────────────────────────────────────────────
export async function saveCert() {
    const clientEl = document.getElementById('c-client');
    if (!clientEl?.value?.trim()) { alert('업체명을 입력하세요.'); return; }

    const state  = getState();
    const editId = getCertEditId();
    const isContract = getCertIsContract();
    const id     = editId || uid();
    if (isContract) { const prob = _itemsProblem(getItems('c')); if (prob) { alert(prob); return; } }
    const certtype = document.getElementById('c-certtype')?.value || '';
    // 기타 인증명칭 (인증 종류가 '기타'일 때만 사용)
    const certtypeRaw = certtype === '기타'
        ? sanitize(document.getElementById('c-certtype-etcname')?.value || '') : '';
    // 품목명
    const itemName = sanitize(document.getElementById('c-certtype-etc')?.value || '');
    const contractdate = document.getElementById('c-contractdate')?.value || '';
    const consultdate  = document.getElementById('c-date')?.value || '';
    // 계약 건의 기준연도 = 계약일 연도 (계약일 없으면 기존 방식)
    const y      = (isContract && contractdate) ? parseInt(contractdate.slice(0, 4))
                 : editId ? (state.cert.find(x => x.id === editId)?.year || getCurrentYear())
                 : getCurrentYear();

    const record = {
        id, year: y,
        recordType: isContract ? 'contract' : 'consult',
        client:     sanitize(clientEl.value),
        certtype, certtypeRaw,
        manager:    document.getElementById('c-manager')?.value || '',
        contracted: isContract ? '계약완료' : (document.getElementById('c-contracted')?.value || '미계약'),
        amount:     isContract ? Number(document.getElementById('c-amount')?.value || 0) : 0,
        amountCurrency: document.getElementById('c-amount-currency')?.value || 'KRW',
        contractdate, date: consultdate,
        stage:      isContract ? (document.getElementById('c-stage')?.value || '') : '',
        issuedate:  document.getElementById('c-issuedate')?.value || '',
        duedate: document.getElementById('c-duedate')?.value || '',
        billing:        isContract ? getBillingValues('c') : [0,0,0,0,0],
        billingDates:   isContract ? getBillingDates('c')  : ['','','','',''],
        billingCurrencies: isContract ? getBillingCurrencies('c') : ['KRW','KRW','KRW','KRW','KRW'],
        billingNotes:   isContract ? getBillingNotes('c') : ['','','','',''],
        billingPaid:    isContract ? getBillingPaid('c') : [],
        billingPass:    isContract ? getBillingPass('c') : [],
        items:          isContract ? _itemsFor('ci_', id, getItems('c')) : [],
        billingItem:    isContract && getItems('c').length >= 2 ? getBillingItemIdx('c') : [],
        renewcycle: document.getElementById('c-renewcycle')?.value || '',
        expiredate: document.getElementById('c-expiredate')?.value || '',
        failReason: document.getElementById('c-fail-reason')?.value || '',
        note:       sanitize(document.getElementById('c-note')?.value || ''),
        etcMemo:    itemName, // 품목명 (c-certtype-etc 필드)
        consultItem: sanitize(document.getElementById('c-consult-item')?.value || ''), // 상담 품목
        contactName:  sanitize(document.getElementById('c-contact-name')?.value || ''),
        contactPhone: sanitize(document.getElementById('c-contact-phone')?.value || ''),
        contactEmail: sanitize(document.getElementById('c-contact-email')?.value || ''),
        quoteDate:  document.getElementById('c-quote-date')?.value || '',
        quoteAmount: Number(document.getElementById('c-quote-amount')?.value || 0),
        quoteFile:  sanitize(document.getElementById('c-quote-file')?.value || ''),
        // 향후 컨설팅 예산 참고 비용 (실제 청구 불포함)
        // 지출비용 상세 (업체별 고유 데이터)
        expAudit:   Number(document.getElementById('c-exp-audit')?.value || 0),
        expTest:    Number(document.getElementById('c-exp-test')?.value  || 0),
        expTrip:    Number(document.getElementById('c-exp-trip')?.value  || 0),
        expExtra:   getDynamicExpenses('c'),
        expAuditDate: document.getElementById('c-exp-audit-date')?.value || '',
        expTestDate:  document.getElementById('c-exp-test-date')?.value  || '',
        expTripDate:  document.getElementById('c-exp-trip-date')?.value  || '',
        location:       document.getElementById('c-location')?.value || '',
        winProb:        document.getElementById('c-win-prob')?.value || '',
        expectedMonth:  document.getElementById('c-expected-month')?.value || '',
        expectedAmount: Number(document.getElementById('c-expected-amount')?.value || 0),
        q: quarter(contractdate || consultdate) || 1,
    };

    // 저장 실패 시 롤백을 위해 기존 레코드 보존
    maskPass(record);   // 대납 차수는 수입·잔액 계산에서 제외
    const prevCert = editId ? state.cert.find(x => x.id === editId) : null;
    const prevCertCopy = prevCert ? {...prevCert} : null;
    // 보관 정보는 수정 화면에 없으므로 기존 값 유지
    if (prevCert) Object.assign(record, { archived: prevCert.archived, archiveReason: prevCert.archiveReason, archivedAt: prevCert.archivedAt, renewConsulted: prevCert.renewConsulted });

    if (editId) {
        const i = state.cert.findIndex(x => x.id === editId);
        if (i >= 0) state.cert[i] = record; else state.cert.push(record);
    } else {
        state.cert.push(record);
    }

    try {
        await saveCertRecord(record);
    } catch (e) {
        // DB 저장 실패 → 메모리 상태 롤백
        if (editId && prevCertCopy) {
            const i = state.cert.findIndex(x => x.id === editId);
            if (i >= 0) state.cert[i] = prevCertCopy;
        } else {
            state.cert.pop();
        }
        const msg = e?.message || String(e);
        const hint = msg.includes('column') ? '\n\n💡 Supabase에 누락된 컬럼이 있습니다. SQL 마이그레이션을 실행해 주세요.' : '';
        alert(`❌ 저장 실패\n\n${msg}${hint}`);
        // 롤백 후 모든 뷰 갱신 (완료대장 포함)
        window.renderCertContract?.(); window.renderCertConsult?.(); window.renderCertDone?.();
        return;
    }
    await _saveHq('cert', record, prevCertCopy);
    await logAudit(editId ? '수정' : '신규', `'${record.client}' 인증팀`, getCurrentUser());
    setCertEditId(null);
    if (!isContract) await window.markRenewConsulted?.('cert', record.client);
    window.closeModal?.('cert');
    // 저장 성공 후 모든 뷰 갱신 (완료대장 포함 — 완료대장에서 수정해도 반영됨)
    window.renderCertContract?.(); window.renderCertConsult?.(); window.renderCertDone?.();
}

export async function deleteCert(id) {
    if (!confirm('삭제하시겠습니까?')) return;
    const state = getState();
    state.cert = state.cert.filter(x => x.id !== id);
    await deleteCertRecord(id);
    await logAudit('삭제', `id:${id} 인증팀`, getCurrentUser());
    window.renderCertContract?.(); window.renderCertConsult?.(); window.renderCertDone?.();
}

// ── 상담 → 계약 전환 ─────────────────────────────────────────────
// ── 상담 보관 / 복원 ─────────────────────────────────────────────
// 보관: 진행 목록에서 빼고 '재상담 대기·보관' 목록에서 열람 (상담상태는 그대로 유지)
export async function archiveConsult(team, id) {
    const r = getState()[team]?.find(x => x.id === id);
    if (!r) return;
    const reason = prompt(`'${r.client}' 상담을 보관합니다.\n보관 사유를 입력하세요.`, '');
    if (reason === null) return;
    try {
        await setArchived(team === 'med' ? 'med_records' : 'cert_records', id, true, sanitize(reason.trim()));
    } catch (e) { alert('❌ 보관 실패\n\n' + (e?.message || e)); return; }
    Object.assign(r, { archived: true, archiveReason: sanitize(reason.trim()), archivedAt: new Date().toISOString().slice(0, 10) });
    await logAudit('상담 보관', `${team}/${r.client}: ${reason}`, getCurrentUser());
    team === 'med' ? window.renderMedConsult?.() : window.renderCertConsult?.();
}
export async function restoreConsult(team, id) {
    const r = getState()[team]?.find(x => x.id === id);
    if (!r) return;
    if (!confirm(`'${r.client}' 상담을 진행 목록으로 복원하시겠습니까?`)) return;
    try {
        await setArchived(team === 'med' ? 'med_records' : 'cert_records', id, false, '');
    } catch (e) { alert('❌ 복원 실패\n\n' + (e?.message || e)); return; }
    Object.assign(r, { archived: false, archiveReason: '', archivedAt: '' });
    await logAudit('상담 복원', `${team}/${r.client}`, getCurrentUser());
    team === 'med' ? window.renderMedConsult?.() : window.renderCertConsult?.();
}

// ── 계약 → 상담 되돌리기 (계약서 미수령 등으로 무산된 경우) ────────
// 실제 수입실적(수입일 ≤ 오늘)이 있는 건은 차단 → 취소로 처리
export async function revertToConsult(team, id) {
    const r = getState()[team]?.find(x => x.id === id);
    if (!r) return;
    if ((r.billing || []).some((v, i) => Number(v) > 0 && isPaid(r, i))) {   // 입금 확인된 차수가 있으면
        alert('수입실적이 입력된 계약은 상담으로 되돌릴 수 없습니다.\n취소로 처리해 주세요.'); return;
    }
    const sel = prompt(`'${r.client}' 계약을 상담으로 되돌립니다.\n\n1: 상담 진행으로 복귀\n2: 재상담 대기·보관`, '1');
    if (sel === null) return;
    if (sel.trim() !== '1' && sel.trim() !== '2') { alert('1 또는 2를 입력하세요.'); return; }
    const toArchive = sel.trim() === '2';
    let reason = '';
    if (toArchive) {
        reason = prompt('보관 사유를 입력하세요.', '계약 무산');
        if (reason === null) return;
        reason = sanitize(reason.trim());
    }
    const prev = { ...r };
    r.recordType = 'consult';
    if (team === 'med') r.consultStatus = '견적서 송부완료';
    else { r.contracted = '협의중'; r.contractdate = ''; }
    try {
        team === 'med' ? await saveMedRecord(r) : await saveCertRecord(r);
        if (toArchive) await setArchived(team === 'med' ? 'med_records' : 'cert_records', id, true, reason);
    } catch (e) { Object.assign(r, prev); alert('❌ 되돌리기 실패\n\n' + (e?.message || e)); return; }
    if (toArchive) Object.assign(r, { archived: true, archiveReason: reason, archivedAt: today });
    await logAudit('계약→상담', `${team}/${r.client}${toArchive ? ' (보관: ' + reason + ')' : ''}`, getCurrentUser());
    team === 'med' ? (window.renderMedContract?.(), window.renderMedConsult?.())
                   : (window.renderCertContract?.(), window.renderCertConsult?.());
}

// ── 계약업체 목록에서 진행단계만 수정 (의료기기: 업무유형별 복수선택 / 인증팀: 단일선택) ──
let _stageEdit = null;
export function openStageEdit(team, id) {
    const r = getState()[team]?.find(x => x.id === id);
    if (!r) return;
    const isMed = team === 'med';
    const opts = isMed ? (MED_STAGES[r.biztype] || [])
                       : Array.from(document.querySelectorAll('#c-stage option')).map(o => o.value).filter(Boolean);
    if (!opts.length) { alert('업무 유형이 지정되지 않아 단계를 선택할 수 없습니다.\n[수정]에서 업무 유형을 먼저 지정하세요.'); return; }
    const cur = isMed ? (r.stages?.length ? r.stages : (r.stage ? r.stage.split(', ') : [])) : [r.stage];
    _stageEdit = { team, id };
    document.getElementById('stageModalTitle').textContent = `${r.client} · 진행 단계`;
    document.getElementById('stageEditBody').innerHTML = opts.map(st =>
        `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;padding:6px 12px;border:1px solid var(--border2);border-radius:8px">
            <input type="${isMed ? 'checkbox' : 'radio'}" name="stage-pick" value="${st}" ${cur.includes(st) ? 'checked' : ''}>${st}</label>`).join('');
    document.getElementById('modal-stage')?.classList.add('open');
}

export async function saveStageEdit() {
    const { team, id } = _stageEdit || {};
    const r = getState()[team]?.find(x => x.id === id);
    if (!r) return;
    const picked = Array.from(document.querySelectorAll('#stageEditBody input:checked')).map(x => x.value);
    const prev = { ...r };
    if (team === 'med') { r.stages = picked; r.stage = picked.join(', '); }
    else r.stage = picked[0] || '';
    try {
        team === 'med' ? await saveMedRecord(r) : await saveCertRecord(r);
    } catch (e) { Object.assign(r, prev); alert('❌ 저장 실패\n\n' + (e?.message || e)); return; }
    await logAudit('진행단계 수정', `${team}/${r.client}: ${r.stage}`, getCurrentUser());
    closeModal('stage');
    team === 'med' ? window.renderMedContract?.() : window.renderCertContract?.();
}

export async function convertToContract(team, id) {
    if (!confirm('해당 상담 건을 계약으로 전환하시겠습니까?')) return;
    const state  = getState();
    const record = state[team].find(x => x.id === id);
    if (!record) return;
    record.recordType = 'contract';
    const today = new Date().toISOString().slice(0, 10);
    record.year = parseInt(today.slice(0, 4));   // 계약일 연도 기준
    try {
        if (team === 'med') {
            record.status = '진행중'; record.startdate = today; record.consultStatus = '계약완료';
            await saveMedRecord(record);
            window.renderMedConsult?.(); window.renderMedContract?.();
        } else {
            record.contracted = '계약완료'; record.contractdate = today; record.stage = '신청서 작성';
            await saveCertRecord(record);
            window.renderCertConsult?.(); window.renderCertContract?.();
        }
    } catch (e) {
        const msg = e?.message || String(e);
        const hint = msg.includes('column') ? '\n\n💡 Supabase에 누락된 컬럼이 있습니다. SQL 마이그레이션을 실행해 주세요.' : '';
        alert(`❌ 전환 저장 실패\n\n${msg}${hint}`);
        return;
    }
    alert('✅ 계약으로 전환되었습니다.');
    await logAudit('전환', `'${record.client}' 상담→계약`, getCurrentUser());
}

// ── 업무지시 저장 (서버 함수: 새 지시는 항상 새 건, 수정은 이력 보존) ─────
export async function saveTask() {
    const to      = document.getElementById('task-to')?.value;
    const content = document.getElementById('task-content')?.value?.trim();
    if (!to || !content) { alert('담당자와 업무 내용을 입력하세요.'); return; }

    const v = id => document.getElementById(id)?.value || '';
    const a = {
        to, type: v('task-type-hidden') || 'order', team: v('task-team') || '공통',
        priority: v('task-priority') || '일반', due: v('task-due'), date: v('task-date'),
        content: sanitize(content), project: v('task-project'),
    };
    const editId = getEditingTaskId();
    try {
        if (editId) await woUpdate(editId, a);
        else        await woCreate(a);
    } catch (e) { alert(e?.message || '저장 중 오류가 발생했습니다.'); return; }

    setEditingTaskId(null);
    window.closeModal?.('task');
    getState().tasks = await loadWorkOrders();
    window.renderTasks?.();
    window.updateTaskBadge?.();
}

// 수신자 처리완료 보고 (지시자의 최종 확인은 별도 '작업수행완료')
export async function confirmTaskComplete() {
    const id   = getCompletingTaskId();
    if (!id) return;
    const note = document.getElementById('task-complete-note')?.value || '';
    try { await woTransition(id, '처리완료', note); }
    catch (e) { alert(e?.message || '처리 중 오류가 발생했습니다.'); return; }
    window.closeModal?.('task-complete');
    getState().tasks = await loadWorkOrders();
    window.renderTasks?.();
    window.updateTaskBadge?.();
}

// ── 교육 이력 저장 ────────────────────────────────────────────────
export async function saveEduRecord() {
    const member = document.getElementById('edu-member')?.value;
    const type   = document.getElementById('edu-type')?.value;
    if (!member || !type) { alert('구성원과 교육 유형을 선택하세요.'); return; }

    const state  = getState();
    const editId = getEditingEduId();
    const r = {
        id:        editId || uid(),
        member, type,
        dateStart: document.getElementById('edu-date-start')?.value || '',
        dateEnd:   document.getElementById('edu-date-end')?.value || '',
        org:       sanitize(document.getElementById('edu-org')?.value || ''),
        content:   sanitize(document.getElementById('edu-content')?.value || ''),
        cert:      document.getElementById('edu-cert')?.value || '있음',
        license:   document.getElementById('edu-license')?.value || '해당없음',
        licenseName: sanitize(document.getElementById('edu-license-name')?.value || ''),
        direct:    document.getElementById('edu-direct')?.value || '높음',
        indirect:  document.getElementById('edu-indirect')?.value || '높음',
        note:      sanitize(document.getElementById('edu-note')?.value || ''),
    };
    if (!state.eduRecords) state.eduRecords = [];
    if (editId) {
        const i = state.eduRecords.findIndex(x => x.id === editId);
        if (i >= 0) state.eduRecords[i] = r; else state.eduRecords.push(r);
    } else {
        state.eduRecords.push(r);
    }
    setEditingEduId(null);
    await saveState();
    window.closeModal?.('edu-add');
    window.renderKpiEdu?.();
}

export async function deleteEduRecord(id) {
    if (!confirm('삭제하시겠습니까?')) return;
    const state = getState();
    state.eduRecords = state.eduRecords.filter(x => x.id !== id);
    await saveState();
    window.renderKpiEdu?.();
}

// ── 자격 관리 ─────────────────────────────────────────────────────
export async function verifyQualAdmin() {
    const pw  = document.getElementById('qual-admin-pw')?.value;
    const msg = document.getElementById('qual-pw-msg');
    if (await window._verifyPassword?.(pw)) {
        const area = document.getElementById('qual-edit-area');
        if (area) area.style.display = '';
        if (msg) msg.textContent = '';
    } else {
        if (msg) msg.textContent = '비밀번호가 올바르지 않습니다.';
    }
}

export function loadQualMember() {
    const m    = document.getElementById('qual-member-sel')?.value;
    const list = document.getElementById('qual-member-list');
    if (!m || !list) return;
    const quals = getQualData()[m] || [];
    list.innerHTML = quals.length
        ? quals.map((q, i) =>
            `<div style="margin-bottom:6px;padding:8px 12px;background:var(--surface);border-radius:6px;display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:12px;font-weight:600">${q.name}</span>
                <button class="btn btn-sm btn-danger" onclick="removeQualItem('${m}',${i})">삭제</button>
            </div>`).join('')
        : '<div style="color:var(--text3);font-size:12px;padding:8px 0">등록된 자격 없음</div>';
}

export function addQualItem() {
    const m = document.getElementById('qual-member-sel')?.value;
    if (!m) { alert('구성원을 먼저 선택하세요.'); return; }
    const qualData = getQualData();
    if (!qualData[m]) qualData[m] = [];
    qualData[m].push({ name: '새 자격 (수정요망)', date: '', org: '', edu: null, remark: '' });
    loadQualMember();
}

export function removeQualItem(m, i) {
    if (!confirm('삭제하시겠습니까?')) return;
    const qualData = getQualData();
    qualData[m].splice(i, 1);
    loadQualMember();
}

export async function saveQualData() {
    const state    = getState();
    state.qualData = getQualData();
    await saveState();
    alert('저장되었습니다.');
    window.closeModal?.('qual');
    window.renderKpiQual?.();
}

export function updateQualRemark(member, idx, value) {
    const qualData = getQualData();
    if (!qualData[member]?.[idx]) return;
    qualData[member][idx].remark = value;
    const state = getState();
    if (!state.qualData) state.qualData = {};
    state.qualData[member] = qualData[member];
    saveState();
}

// 자격 취소선 토글 — 취소 시 사유 필수, 해제 시 사유 삭제
export function toggleQualStrike(member, idx) {
    const qualData = getQualData();
    const q = qualData[member]?.[idx];
    if (!q) return;
    if (q.struck) {
        if (!confirm('취소선을 해제하시겠습니까?')) return;
        q.struck = false; q.struckReason = '';
    } else {
        const r = prompt('취소 사유를 입력하세요.');
        if (!r || !r.trim()) return;
        q.struck = true; q.struckReason = r.trim();
    }
    const state = getState();
    if (!state.qualData) state.qualData = {};
    state.qualData[member] = qualData[member];
    saveState();
    window.renderKpiQual?.();
}

// ── 수입 목표 업데이트 ────────────────────────────────────────────
export async function updateTarget(team, q, val) {
    const { ensureRevYear, getCurrentYear, getState, saveState } = window._store || {};
    const y = getCurrentYear?.() || new Date().getFullYear();
    const state = getState?.();
    if (!state) return;
    ensureRevYear?.(y);
    if (team === 'total') {
        const n = Math.round(Number(val) || 0);
        state.revenue[y].med[q]  = Math.round(n / 2);
        state.revenue[y].cert[q] = Math.round(n / 2);
    } else {
        state.revenue[y][team][q] = Math.round(Number(val) || 0);
    }
    await (window._store?.saveState?.() || saveState?.());
    window.renderRevenue?.();
}

// ── window 전역 등록 ─────────────────────────────────────────────
window.saveMed          = saveMed;
window.deleteMed        = deleteMed;
window.saveCert         = saveCert;
window.deleteCert       = deleteCert;
window.convertToContract = convertToContract;
window.revertToConsult   = revertToConsult;
window.openStageEdit     = openStageEdit;
window.saveStageEdit     = saveStageEdit;
window.archiveConsult    = archiveConsult;
window.restoreConsult    = restoreConsult;
window.saveTask         = saveTask;
window.confirmTaskComplete = confirmTaskComplete;
window.saveEduRecord    = saveEduRecord;
window.deleteEduRecord  = deleteEduRecord;
window.verifyQualAdmin  = verifyQualAdmin;
window.loadQualMember   = loadQualMember;
window.addQualItem      = addQualItem;
window.removeQualItem   = removeQualItem;
window.saveQualData     = saveQualData;
window.updateQualRemark = updateQualRemark;
window.toggleQualStrike = toggleQualStrike;
window.updateTarget     = updateTarget;

// 품목 목록에 id 부여: 1번 품목은 계약의 기본 품목 id, 나머지는 새 id (이미 있는 id는 유지). 1개 이하면 빈 목록
function _itemsFor(pre, recId, list) {
    if (list.length < 2) return [];
    return list.map((it, k) => ({ id: k === 0 ? pre + recId : (it.id && it.id !== pre + recId ? it.id : `${pre}${recId}_${uid()}`), name: sanitize(it.name), amount: it.amount }));
}
// 품목 여러 개일 때 입력 확인 (문제 있으면 안내 문구, 없으면 '')
function _itemsProblem(list) {
    if (list.length < 2) return '';
    if (list.some(it => !it.name)) return '품목명을 모두 입력하세요.';
    if (list.some(it => !(it.amount > 0))) return '품목 금액을 모두 입력하세요.';
    return '';
}

// ── 본사 정산 저장 (업체 행 저장 뒤 hq_settlements 표에 반영) ────────
const _isHqItem = x => x.kind === '본사정산' || x.kind === '정산';
async function _saveHq(team, record, prev) {
    try {
        const hq = await syncHqSettlements(team, record.id, (record.expExtra || []).filter(_isHqItem), prev?.expExtra);
        record.expExtra = [...(record.expExtra || []).filter(x => !_isHqItem(x)), ...hq];
    } catch (e) {
        // 표에 못 넣은 새 행은 업체 행(exp_extra)에 그대로 남겨 데이터가 사라지지 않게 함
        record.expExtra = (record.expExtra || []).map(x => _isHqItem(x) && !x.id ? { ...x, legacy: true } : x);
        await (team === 'med' ? saveMedRecord : saveCertRecord)(record).catch(() => {});
        alert(`⚠️ 업체 정보는 저장됐지만 본사 정산 저장에 실패했습니다.\n\n${e?.message || e}\n\n화면을 새로고침한 뒤 본사 정산을 다시 확인해 주세요.`);
    }
}

// ── 지출 비용 계산 ────────────────────────────────────────────────
// ── 동적 기타 비용 항목 직렬화 ────────────────────────────────────
// 기타 비용 행: 항목명 · 금액 · 지출일 (종류는 '비용' 고정, 본사 정산은 본사 정산 칸에 입력)
function _dxRowHtml(team, item = {}) {
    const esc = v => String(v ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
    return `
        <input type="hidden" class="dx-kind" value="비용">
        <input class="form-input dx-label" type="text" placeholder="항목명" style="flex:1;" value="${esc(item.label)}">
        <input class="form-input dx-amount" type="number" placeholder="금액" style="width:130px;" value="${item.amount || ''}"
            oninput="calcTotalExpense('${team}')">
        <input class="form-input dx-date" type="date" title="지출일" style="width:140px;" value="${esc(item.date)}">
        <button class="btn btn-sm btn-danger" onclick="this.parentElement.remove();calcTotalExpense('${team}')">✕</button>`;
}
// 본사 정산 행: 항목명 · 통화 · 금액 · 정산일 · 상태 (hq_settlements 표에 저장, 화면에서는 kind '본사정산')
// 저장된 행의 삭제(✕)는 지윤규만 표시 (DB에서도 지윤규만 삭제 가능)
function _hqRowHtml(team, item = {}) {
    const esc = v => String(v ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
    const opt = (list, v) => list.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('');
    const canDel = !item.id || getCurrentUser() === '지윤규';
    return `
        <input type="hidden" class="dx-kind" value="본사정산">
        <input type="hidden" class="dx-id" value="${esc(item.id)}">
        <input class="form-input dx-label" type="text" placeholder="항목명" style="flex:1;" value="${esc(item.label)}">
        <select class="form-select dx-cur" style="width:80px;" onchange="calcTotalExpense('${team}')">${opt(['KRW', 'RMB', 'USD'], item.currency || 'KRW')}</select>
        <input class="form-input dx-amount" type="number" placeholder="금액" style="width:130px;" value="${item.amount || ''}"
            oninput="calcTotalExpense('${team}')">
        <input class="form-input dx-date" type="date" title="정산일" style="width:140px;" value="${esc(item.date)}"
            onchange="calcTotalExpense('${team}')">
        <select class="form-select dx-status" title="정산 상태" style="width:80px;">${opt(['예정', '완료'], item.status || (item.date && item.date <= new Date().toLocaleDateString('sv-SE') ? '완료' : '예정'))}</select>
        ${canDel ? `<button class="btn btn-sm btn-danger" onclick="this.parentElement.remove();calcTotalExpense('${team}')">✕</button>` : ''}`;
}
function _appendRow(wrap, html) {
    const div = document.createElement('div');
    div.style.cssText = 'display:flex;gap:8px;align-items:center;margin-top:8px;';
    div.innerHTML = html;
    wrap.appendChild(div);
}
export function addHqSettle(team = 'med') {
    const wrap = document.getElementById(`${team === 'med' ? 'm' : 'c'}-hq-settle-wrap`);
    if (wrap) _appendRow(wrap, _hqRowHtml(team, { date: new Date().toISOString().slice(0, 10), status: '예정' }));
}
window.addHqSettle = addHqSettle;
// 의료기기: 계약 금액의 일정 비율을 본사 정산 예정액으로 넣음 (예시 금액, 담당자가 확인 후 수정)
export function addHqSettleRatio(pct) {
    const amt = Number(document.getElementById('m-amount')?.value || 0), wrap = document.getElementById('m-hq-settle-wrap');
    if (!amt) return alert('계약 금액을 먼저 입력하세요.');
    if (!wrap) return;
    _appendRow(wrap, _hqRowHtml('med', { label: `본사 정산 (${pct}%)`, currency: document.getElementById('m-amount-currency')?.value || 'KRW',
        amount: Math.round(amt * pct / 100), date: new Date().toLocaleDateString('sv-SE'), status: '예정' }));
    calcTotalExpense('med');
}
window.addHqSettleRatio = addHqSettleRatio;

export function getDynamicExpenses(p) {
    const rows = ['dynamic-expense-wrap', 'hq-settle-wrap']
        .flatMap(w => Array.from(document.getElementById(`${p}-${w}`)?.children || []));
    return rows.map(div => {
        const x = {
            kind:   div.querySelector('.dx-kind')?.value || '비용',
            label:  div.querySelector('.dx-label')?.value || '',
            amount: Number(div.querySelector('.dx-amount')?.value || 0),
            date:   div.querySelector('.dx-date')?.value || '',
        };
        // 본사 정산 행만: 표 id · 통화 · 상태
        if (div.querySelector('.dx-cur')) Object.assign(x, {
            id: div.querySelector('.dx-id')?.value || undefined,
            currency: div.querySelector('.dx-cur').value,
            status: div.querySelector('.dx-status')?.value || '예정',
        });
        return x;
    }).filter(x => x.label || x.amount);
}

// ── 동적 기타 비용 항목 복원 (편집 시) ───────────────────────────
export function loadDynamicExpenses(team, extras) {
    const p = team === 'med' ? 'm' : 'c';
    const wrap = document.getElementById(`${p}-dynamic-expense-wrap`);
    if (!wrap) return;
    wrap.innerHTML = '';
    const hq = document.getElementById(`${p}-hq-settle-wrap`);
    if (hq) hq.innerHTML = '';
    (extras || []).forEach(item => {
        // 옛 종류 '정산'도 본사 정산 칸으로 (저장 시 '본사정산'으로 통일됨)
        if ((item.kind === '본사정산' || item.kind === '정산') && hq) _appendRow(hq, _hqRowHtml(team, item));
        else _appendRow(wrap, _dxRowHtml(team, item));
    });
    calcTotalExpense(team);
}
window.getDynamicExpenses  = getDynamicExpenses;
window.loadDynamicExpenses = loadDynamicExpenses;

export function calcTotalExpense(team) {
    const p = team === 'med' ? 'm' : 'c';
    const audit = Number(document.getElementById(`${p}-exp-audit`)?.value || 0);
    const test  = Number(document.getElementById(`${p}-exp-test`)?.value  || 0);
    const trip  = Number(document.getElementById(`${p}-exp-trip`)?.value  || 0);

    // 동적으로 추가된 기타 비용 합산
    const dynamicWrap = document.getElementById(`${p}-dynamic-expense-wrap`);
    let dynamic = 0;
    if (dynamicWrap) {
        document.querySelectorAll(`#${p}-dynamic-expense-wrap input[type=number]`).forEach(el => {
            dynamic += Number(el.value || 0);
        });
        // 본사 정산 행 포함 (통화가 원화가 아니면 정산일 분기 환율로 환산)
        document.querySelectorAll(`#${p}-hq-settle-wrap > div`).forEach(div => {
            dynamic += toKRW(Number(div.querySelector('.dx-amount')?.value || 0),
                div.querySelector('.dx-cur')?.value || 'KRW', div.querySelector('.dx-date')?.value || '');
        });
    }

    const total = audit + test + trip + dynamic;
    const totalEl = document.getElementById(`${p}-expense`);
    if (totalEl) {
    totalEl.type = 'text';
    totalEl.value = total.toLocaleString();
}
}

export function addDynamicExpense(team) {
    const p = team === 'med' ? 'm' : 'c';
    const wrap = document.getElementById(`${p}-dynamic-expense-wrap`);
    if (!wrap) return;
    const div = document.createElement('div');
    div.style.cssText = 'display:flex;gap:8px;align-items:center;margin-top:8px;';
    div.innerHTML = _dxRowHtml(team, { date: new Date().toISOString().slice(0, 10) });
    wrap.appendChild(div);
}
window.calcTotalExpense = calcTotalExpense;
window.addDynamicExpense = addDynamicExpense;
