// js/components/inline-edit.js — 계약업체 표(의료기기·제품인증) 셀 더블클릭 바로 수정. Enter·다른 곳 클릭 = 저장, Esc = 취소

import { getState, getCurrentUser } from '../core/store.js';
import { saveMedRecord, saveCertRecord, logAudit } from '../core/api.js';
import { sanitize, tt, quarter } from '../core/utils.js';

const MODAL = '@modal', LOCK = '@lock';   // 수정 창으로 열기 / 수정 불가
// 표의 칸 순서 → 수정할 필드 (빈 값 = 반응 없음: 순번·진행단계(기존 클릭 수정)·관리)
// 의료기기: 진행단계·관리 칸을 뺀 모든 칸 더블클릭 = 수정 창 (2026-12 차상호 책임 요청, 업무유형·등급과 동일하게)
const TABLES = {
    medContractTable:  { team: 'med',  cols: [MODAL, MODAL, MODAL, MODAL, MODAL, MODAL, MODAL, MODAL, MODAL, MODAL, MODAL, '', MODAL, ''] },
    certContractTable: { team: 'cert', cols: ['', 'client', MODAL, 'manager', 'contractdate', 'duedate', 'issuedate', LOCK, 'amount', MODAL, '', 'contracted', ''] },
};
const LABEL = { client: '업체명', product: '제품명/모델', manager: '담당자', startdate: '계약일', contractdate: '계약일',
    duedate: '완료목표', issuedate: '인증일', amount: '계약금액', contracted: '상태' };
const DATES = ['startdate', 'contractdate', 'duedate', 'issuedate'];
const CERT_STATUS = ['협의중', '계약완료', '계약불가', '계약보류'];

document.addEventListener('dblclick', e => {
    const td = e.target.closest('td'), table = td?.closest('table'), cfg = TABLES[table?.id];
    const id = td?.parentElement?.dataset.id;
    if (!cfg || !id || td.querySelector('input, select')) return;
    if (getCurrentUser() === (window.REP_USER || '대표이사')) return;   // 대표이사: 조회만
    const field = cfg.cols[td.cellIndex];
    const r = (getState()[cfg.team] || []).find(x => x.id === id);
    if (!r || !field) return;
    if (field === LOCK) return alert(tt('최초상담일·최초계약일은 한 번 정하면 수정할 수 없습니다.', '首次咨询日·首次合同日一经确定不可修改。'));
    if (field === MODAL) return (cfg.team === 'med' ? window.editMed : window.editCert)?.(id);
    startEdit(td, cfg.team, r, field);
});

function startEdit(td, team, r, field) {
    const opt = (list, cur) => list.map(v => `<option ${v === cur ? 'selected' : ''}>${sanitize(v)}</option>`).join('');
    const css = 'width:100%;min-width:110px;padding:4px 6px;font-size:12px';
    let html;
    if (DATES.includes(field)) html = `<input type="date" class="form-input" style="${css}" value="${r[field] || ''}">`;
    else if (field === 'manager') {
        const S = window._staff, list = S ? S.activeMembers(team === 'med' ? '의료기기팀' : '제품환경인증팀', 'last') : [];
        if (r.manager && !list.includes(r.manager)) list.push(r.manager);
        html = `<select class="form-select" style="${css}">${opt(list, r.manager)}</select>`;
    } else if (field === 'contracted') html = `<select class="form-select" style="${css}">${opt(CERT_STATUS, r.contracted)}</select>`;
    else if (field === 'amount') html = `<div style="display:flex;gap:4px"><input type="number" class="form-input" style="${css};min-width:90px" value="${Number(r.amount || 0)}">
        <select class="form-select" style="width:70px;padding:4px;font-size:12px">${opt(['KRW', 'RMB', 'USD'], r.amountCurrency || 'KRW')}</select></div>`;
    else html = `<input class="form-input" style="${css}" value="${sanitize(r[field] || '')}">`;
    td.innerHTML = html;
    const ctrls = [...td.querySelectorAll('input, select')];
    ctrls[0].focus();
    let done = false;
    const finish = save => {
        if (done) return; done = true;
        save ? commit(team, r, field, ctrls.map(c => c.value)) : rerender(team);
    };
    td.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
        if (ev.key === 'Escape') finish(false);
    });
    td.addEventListener('focusout', ev => { if (!td.contains(ev.relatedTarget)) finish(true); });
    if (ctrls.length === 1 && ctrls[0].tagName === 'SELECT') ctrls[0].addEventListener('change', () => finish(true));   // 목록 선택은 고르면 바로 저장
}

async function commit(team, r, field, vals) {
    const prev = { ...r };
    if (field === 'amount') { r.amount = Number(vals[0]) || 0; r.amountCurrency = vals[1]; }
    else r[field] = field === 'client' || field === 'product' ? sanitize(vals[0].trim()) : vals[0];
    if (field === 'client' && !r.client) { Object.assign(r, prev); return rerender(team); }   // 업체명은 비울 수 없음
    // 계약일이 바뀌면 기준연도·분기도 수정 창과 같은 규칙으로 맞춤
    if ((field === 'startdate' || field === 'contractdate') && r[field]) { r.year = parseInt(r[field].slice(0, 4)); r.q = quarter(r[field]) || 1; }
    const before = field === 'amount' ? `${prev.amount || 0} ${prev.amountCurrency || 'KRW'}` : (prev[field] || '');
    const after  = field === 'amount' ? `${r.amount} ${r.amountCurrency}` : (r[field] || '');
    if (before === after) { Object.assign(r, prev); return rerender(team); }
    try {
        team === 'med' ? await saveMedRecord(r) : await saveCertRecord(r);
    } catch (e) {
        Object.assign(r, prev);
        alert('❌ 저장 실패\n\n' + (e?.message || e));
        return rerender(team);
    }
    await logAudit('바로 수정', `${team}/${r.client}: ${LABEL[field]} ${before || '(빈칸)'} → ${after || '(빈칸)'}`, getCurrentUser());
    rerender(team);
}

const rerender = team => team === 'med' ? window.renderMedContract?.() : window.renderCertContract?.();
