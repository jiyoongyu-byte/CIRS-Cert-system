// js/components/modal.js — 모달 열기/닫기 + 수입내역 그리드 제어

import { getState, setMedEditId, setCertEditId, getMedEditId,
         setMedIsContract, setCertIsContract, setEditingTaskId, getCurrentUser } from '../core/store.js';
import { getRates, fmt, fmtM } from '../core/utils.js';

// ── 모달 내 환율 pre-fill (사이드바 → 모달, 빈 경우에만) ───────────
function _prefillModalRates(p) {
    const sr = getRates();
    const usdEl = document.getElementById(`${p}-rate-usd`);
    const rmbEl = document.getElementById(`${p}-rate-rmb`);
    if (usdEl && !usdEl.value && sr.usd) usdEl.value = sr.usd;
    if (rmbEl && !rmbEl.value && sr.rmb) rmbEl.value = sr.rmb;
}

// 콤마 포함 문자열 → 숫자
const _num = v => Number(String(v ?? '').replace(/,/g, '')) || 0;
const _escAttr = v => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// 숫자 입력칸에 세 자리마다 ',' 표시 (커서 위치 유지)
export function fmtCommaInput(el) {
    let n = el.value.slice(0, el.selectionStart ?? 0).replace(/[^\d.]/g, '').length;
    const raw = el.value.replace(/[^\d.]/g, '');
    const [ip, ...rest] = raw.split('.');
    const out = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (raw.includes('.') ? '.' + rest.join('') : '');
    el.value = out;
    let pos = 0;
    while (n > 0 && pos < out.length) { if (/[\d.]/.test(out[pos])) n--; pos++; }
    el.setSelectionRange?.(pos, pos);
}

// 수입 칸 수: 그리드에 렌더된 칸 기준
const _bGrid = p => p === 'm' ? 'medBillingGrid' : 'certBillingGrid';
const _bTotal = p => p === 'm' ? 'medBillingTotal' : 'certBillingTotal';
const _bCount = p => document.querySelectorAll(`#${_bGrid(p)} .billing-item:not(.billing-head)`).length;

// 의료기기 입력 창의 시작 날짜 칸 이름: 계약 건 '계약일', 상담 건 '상담일' (언어 전환에도 유지)
function setMedDateLabel(isContract) {
    const l = document.getElementById('m-startdate')?.previousElementSibling;
    if (!l) return;
    l.dataset.ko = isContract ? '계약일' : '상담일';
    l.dataset.zh = isContract ? '合同日期' : '咨询日期';
    l.textContent = document.documentElement.lang === 'zh' ? l.dataset.zh : l.dataset.ko;
}

// ── 공통 닫기 ────────────────────────────────────────────────────
export function closeModal(id) {
    document.getElementById('modal-' + id)?.classList.remove('open');
}

// ── 수입 내역 분할 그리드 생성 ────────────────────────────────────
export function buildBillingGrid(contId, totalId, prefix, bArr, bDates, bCur, bNotes, minN = 1, bPaid = [], bPass = [], bItem = []) {
    const el = document.getElementById(contId);
    if (!el) return;
    // 값이 있는 마지막 칸까지 표시 (최소 minN칸)
    let n = minN;
    (bArr || []).forEach((v, i) => { if (Number(v) || (bDates || [])[i] || (bNotes || [])[i]) n = Math.max(n, i + 1); });
    const items = getItems(prefix);   // 품목이 2개 이상이면 차수마다 품목 선택 칸 표시
    // 열 제목 (입금완료 체크는 날짜 바로 옆)
    el.innerHTML = `<div class="billing-item billing-head"><span>차수</span><span>통화</span><span>금액</span><span>날짜</span><span>입금완료</span><span></span></div>`
      + Array.from({length: n}, (_, i) => {
        const cur = (bCur || [])[i] || 'KRW';
        const amt = Number((bArr || [])[i]) ? Number(bArr[i]).toLocaleString('en-US') : '';
        return `<div class="billing-item">
            <span class="bi-no" id="${prefix}-bno${i}">${i + 1}차 수입</span>
            <select id="${prefix}-bc${i}" onchange="calcBilling('${prefix}','${totalId}')">
                <option value="KRW" ${cur==='KRW'?'selected':''}>KRW</option>
                <option value="RMB" ${cur==='RMB'?'selected':''}>RMB</option>
                <option value="USD" ${cur==='USD'?'selected':''}>USD</option>
            </select>
            <input type="text" inputmode="decimal" value="${amt}" id="${prefix}-b${i}"
                oninput="fmtCommaInput(this);calcBilling('${prefix}','${totalId}')">
            <input type="date" id="${prefix}-bd${i}" value="${(bDates||[])[i]||''}" onchange="calcBilling('${prefix}','${totalId}')">
            <label style="white-space:nowrap;font-size:12px;color:var(--text2);cursor:pointer" title="실제로 입금되면 체크 (날짜 = 입금일)"><input type="checkbox" id="${prefix}-bp${i}" ${(bPaid||[])[i] === true ? 'checked' : ''}
                onchange="markBillingPaid('${prefix}',${i},'${totalId}')"> 완료</label>
            <span style="cursor:pointer;color:var(--danger)" title="삭제" onclick="removeBillingItem('${prefix}',${i})">✕</span>
            ${items.length >= 2 ? `<select class="bi-item" id="${prefix}-bi${i}" title="이 차수가 속한 품목" onchange="calcBilling('${prefix}','${totalId}')">${
                items.map((it, k) => `<option value="${k}" ${Number((bItem||[])[i] || 0) === k ? 'selected' : ''}>${_escAttr(it.name || `품목 ${k + 1}`)}</option>`).join('')}</select>` : ''}
            <input type="text" class="bi-note" id="${prefix}-bn${i}" value="${_escAttr((bNotes||[])[i])}" placeholder="내역 (예: 1. ○○ 품목 계약금, 2. ××품목 시험비)">
            <label class="bi-pass" title="고객 대신 받아 그대로 내보내는 돈(심사비 등). 체크하면 수입실적·잔액 계산에서 빠집니다. 같은 금액을 지출비용에도 입력하세요."><input type="checkbox" id="${prefix}-bx${i}" ${(bPass||[])[i] === true ? 'checked' : ''}
                onchange="calcBilling('${prefix}','${totalId}')"> 대납</label>
        </div>`;
    }).join('');
    _prefillModalRates(prefix); // 사이드바 환율 자동 pre-fill
    calcBilling(prefix, totalId);
}

export function calcBilling(p, tId) {
    const amtEl = document.getElementById(p === 'm' ? 'm-amount' : 'c-amount');
    const curEl = document.getElementById(p === 'm' ? 'm-amount-currency' : 'c-amount-currency');
    const its = getItems(p);   // 품목 2개 이상: 계약 금액 = 품목 금액 합계 (직접 입력 불가)
    if (amtEl) { amtEl.readOnly = its.length >= 2; if (its.length >= 2) amtEl.value = its.reduce((s, x) => s + x.amount, 0) || ''; }
    const itPaid = its.map(() => 0);
    const tAmt  = Number(amtEl?.value || 0);
    const tCur  = curEl?.value || 'KRW';

    // 환율: 모달 내 입력 우선 → 사이드바 fallback
    const sr = getRates();
    const usdRate = Number(document.getElementById(`${p}-rate-usd`)?.value) || sr.usd || 0;
    const rmbRate = Number(document.getElementById(`${p}-rate-rmb`)?.value) || sr.rmb || 0;

    // KRW 환산 함수
    function toKRWLocal(amt, cur) {
        if (cur === 'USD') return usdRate ? Number(amt) * usdRate : 0;
        if (cur === 'RMB') return rmbRate ? Number(amt) * rmbRate : 0;
        return Number(amt);
    }
    // KRW → 계약통화 역환산 (수입합계·잔액을 계약 통화 단위로 표시하기 위해)
    function fromKRW(krw) {
        if (tCur === 'USD') return usdRate ? krw / usdRate : 0;
        if (tCur === 'RMB') return rmbRate ? krw / rmbRate : 0;
        return krw;
    }

    const today = new Date().toLocaleDateString('sv-SE'); // 현지(한국) 날짜 YYYY-MM-DD
    const tKRW = toKRWLocal(tAmt, tCur);
    let bKRW = 0;
    let bOrig = 0; // 계약 통화 기준 수입합계 (오늘까지 수령분)
    for (let i = 0; i < _bCount(p); i++) {
        const bAmt = _num(document.getElementById(`${p}-b${i}`)?.value);
        const bCur = document.getElementById(`${p}-bc${i}`)?.value || 'KRW';
        const bDate = document.getElementById(`${p}-bd${i}`)?.value || '';
        // 차수 이름: 입금 전이고 날짜가 오늘 이후면 '(예정)' 표시
        const no = document.getElementById(`${p}-bno${i}`);
        if (no) no.textContent = `${i + 1}차 수입` + (bDate > today && !document.getElementById(`${p}-bp${i}`)?.checked ? ' (예정)' : '');
        if (!document.getElementById(`${p}-bp${i}`)?.checked || (bDate && bDate > today)) continue; // 입금 확인된 차수만
        if (document.getElementById(`${p}-bx${i}`)?.checked) continue;   // 대납은 수입합계·잔액에서 제외
        const bKrw = toKRWLocal(bAmt, bCur);
        bKRW  += bKrw;
        // 같은 통화면 직접 합산, 다른 통화면 KRW 경유 역환산
        bOrig += bCur === tCur ? bAmt : fromKRW(bKrw);
        const k = Number(document.getElementById(`${p}-bi${i}`)?.value || 0);
        if (k < itPaid.length) itPaid[k] += bCur === tCur ? bAmt : fromKRW(bKrw);
    }

    // 환율 입력 패널: 비KRW 통화 존재 시 표시
    const hasNonKRW = tCur !== 'KRW' ||
        Array.from({length:_bCount(p)}, (_, i) => document.getElementById(`${p}-bc${i}`)?.value || 'KRW')
             .some(c => c !== 'KRW');
    const rw = document.getElementById(`${p}-rate-wrap`);
    if (rw) rw.style.display = hasNonKRW ? 'flex' : 'none';

    // 환율 미설정 경고
    const needsRate = (tCur === 'USD' && !usdRate) || (tCur === 'RMB' && !rmbRate);
    const warnHtml  = needsRate && tAmt > 0
        ? `<span style="color:var(--warn,#e67e22);font-size:12px">⚠️ 위에서 환율을 입력하면 KRW 환산됩니다</span>`
        : '';

    // 표시 포맷: 외화 기준 주 표시 + KRW 다음 줄에 괄호 병기
    const sub = (krw) => `<br><span style="font-size:11px;color:var(--text3);font-weight:400">(${fmtM(Math.round(krw))})</span>`;
    let contractLabel, paidLabel, remainLabel;
    if (tCur === 'KRW') {
        contractLabel = `${fmt(tAmt)} KRW`;
        paidLabel     = fmtM(Math.round(bKRW));
        remainLabel   = fmtM(Math.round(tKRW - bKRW));
    } else if (tKRW > 0) {
        // 외화 금액 + KRW 괄호
        contractLabel = `${fmt(tAmt)} ${tCur}${sub(tKRW)}`;
        paidLabel     = `${fmt(Math.round(bOrig))} ${tCur}${sub(bKRW)}`;
        remainLabel   = `${fmt(Math.round(tAmt - bOrig))} ${tCur}${sub(tKRW - bKRW)}`;
    } else {
        // 환율 미입력 — 원래 통화만 표시
        contractLabel = `${fmt(tAmt)} ${tCur}`;
        paidLabel     = `${fmt(Math.round(bOrig))} ${tCur}`;
        remainLabel   = `${fmt(Math.round(tAmt - bOrig))} ${tCur}`;
    }

    // 품목별 잔액 (계약 통화 기준)
    document.querySelectorAll(`#${_iWrap(p)} .item-row`).forEach((d, k) => {
        const rem = Math.round(its[k].amount - itPaid[k]), out = d.querySelector('.it-remain');
        if (out) { out.textContent = `잔액 ${fmt(rem)} ${tCur}`; out.style.color = rem < 0 ? 'var(--danger)' : ''; }
    });
    const el = document.getElementById(tId);
    if (el) el.innerHTML =
        `<span>계약총액 <strong>${contractLabel}</strong></span>` +
        `<span>수입합계 <strong>${paidLabel}</strong></span>` +
        warnHtml +
        `<span class="billing-remain">잔액 <strong${(tCur === 'KRW' ? tKRW - bKRW : tAmt - bOrig) < 0
            ? ' style="color:var(--danger)" title="입금 초과 — 계약금액·차수 금액을 확인하세요"' : ''}>${remainLabel}</strong></span>`;   // 음수 잔액 빨강
}

export function getBillingValues(p) {
    return Array.from({length:_bCount(p)}, (_,i) => _num(document.getElementById(`${p}-b${i}`)?.value));
}
export function getBillingDates(p) {
    return Array.from({length:_bCount(p)}, (_,i) => document.getElementById(`${p}-bd${i}`)?.value || '');
}
export function getBillingCurrencies(p) {
    return Array.from({length:_bCount(p)}, (_,i) => document.getElementById(`${p}-bc${i}`)?.value || 'KRW');
}
export function getBillingNotes(p) {
    return Array.from({length:_bCount(p)}, (_,i) => (document.getElementById(`${p}-bn${i}`)?.value || '').trim());
}
export function getBillingPaid(p) {
    return Array.from({length:_bCount(p)}, (_,i) => !!document.getElementById(`${p}-bp${i}`)?.checked);
}
export function getBillingPass(p) {
    return Array.from({length:_bCount(p)}, (_,i) => !!document.getElementById(`${p}-bx${i}`)?.checked);
}
export function getBillingItemIdx(p) {
    return Array.from({length:_bCount(p)}, (_,i) => Number(document.getElementById(`${p}-bi${i}`)?.value || 0));
}

// ── 품목 (계약 1건에 품목 여러 개) ─────────────────────────────────
// 품목이 2개 이상일 때만 목록을 보여 줌. 수입 차수는 차수 줄의 품목 선택으로 품목에 연결됨
const _iWrap = p => p === 'm' ? 'medItemList' : 'certItemList';
export function getItems(p) {
    return [...document.querySelectorAll(`#${_iWrap(p)} .item-row`)].map(d => ({
        id: d.dataset.id || '', name: d.querySelector('.it-name').value.trim(), amount: _num(d.querySelector('.it-amt').value) }));
}
// 품목 목록 그리기 (1개 이하면 비움 = 지금까지와 같은 화면)
export function buildItems(p, items) {
    const el = document.getElementById(_iWrap(p));
    if (!el) return;
    const list = (items || []).length >= 2 ? items : [];
    el.innerHTML = (list.length ? `<div class="section-sub" style="margin-top:10px">품목 (계약 금액 = 품목 금액 합계)</div>` : '') + list.map((it, k) => `
        <div class="item-row" data-id="${_escAttr(it.id)}" style="display:flex;gap:8px;align-items:center;margin-top:6px">
            <input class="form-input it-name" type="text" placeholder="품목명" style="flex:1" value="${_escAttr(it.name)}" onchange="refreshItems('${p}')">
            <input class="form-input it-amt" type="text" inputmode="decimal" placeholder="금액" style="width:150px" value="${Number(it.amount) ? Number(it.amount).toLocaleString('en-US') : ''}"
                oninput="fmtCommaInput(this);calcBilling('${p}','${_bTotal(p)}')">
            <span class="it-remain" style="width:170px;font-size:12px;color:var(--text2);white-space:nowrap"></span>
            <span style="cursor:pointer;color:var(--danger)" title="품목 삭제" onclick="removeItem('${p}',${k})">✕</span>
        </div>`).join('');
}
// 수입 격자를 현재 값 그대로 다시 그림 (품목 목록이 바뀌었을 때)
function _rebuildGrid(p, bi = getBillingItemIdx(p)) {
    buildBillingGrid(_bGrid(p), _bTotal(p), p, getBillingValues(p), getBillingDates(p), getBillingCurrencies(p), getBillingNotes(p), _bCount(p), getBillingPaid(p), getBillingPass(p), bi);
}
export function refreshItems(p) { _rebuildGrid(p); }
// 품목 추가: 처음 누르면 지금 계약을 1번 품목으로 삼고 빈 품목을 하나 더 만듦
export function addItem(p) {
    let list = getItems(p);
    if (list.length < 2) list = [{ id: '', name: document.getElementById(p === 'm' ? 'm-product' : 'c-certtype-etc')?.value || '',
        amount: Number(document.getElementById(p === 'm' ? 'm-amount' : 'c-amount')?.value || 0) }];
    const bi = getBillingItemIdx(p);
    buildItems(p, [...list, { id: '', name: '', amount: 0 }]);
    _rebuildGrid(p, bi);
}
// 품목 삭제: 연결된 수입 차수가 있으면 막음. 1개만 남으면 품목 목록을 접음(계약 금액은 남은 품목 금액)
export function removeItem(p, k) {
    const bi = getBillingItemIdx(p), vals = getBillingValues(p);
    if (bi.some((x, i) => x === k && vals[i])) return alert('이 품목에 연결된 수입 차수가 있습니다.\n차수의 품목을 먼저 바꾸거나 차수를 지운 뒤 삭제하세요.');
    const list = getItems(p); list.splice(k, 1);
    const amtEl = document.getElementById(p === 'm' ? 'm-amount' : 'c-amount');
    if (list.length < 2 && amtEl) amtEl.value = list[0]?.amount || '';
    buildItems(p, list);
    _rebuildGrid(p, bi.map(x => x > k ? x - 1 : x === k ? 0 : x));
}
// 입금 체크: 날짜가 비었거나 미래면 오늘로 (날짜 = 실제 입금일, 수정 가능)
export function markBillingPaid(p, i, tId) {
    const d = document.getElementById(`${p}-bd${i}`), today = new Date().toLocaleDateString('sv-SE');
    if (document.getElementById(`${p}-bp${i}`)?.checked && d && (!d.value || d.value > today)) d.value = today;
    calcBilling(p, tId);
}
// 수입 칸 추가/삭제 — 현재 값으로 그리드 재생성
export function addBillingItem(p) {
    buildBillingGrid(_bGrid(p), _bTotal(p), p, getBillingValues(p), getBillingDates(p), getBillingCurrencies(p), getBillingNotes(p), _bCount(p) + 1, getBillingPaid(p), getBillingPass(p), getBillingItemIdx(p));
}
export function removeBillingItem(p, idx) {
    const v = getBillingValues(p), d = getBillingDates(p), c = getBillingCurrencies(p), n = getBillingNotes(p), pd = getBillingPaid(p), px = getBillingPass(p), bi = getBillingItemIdx(p);
    [v, d, c, n, pd, px, bi].forEach(a => a.splice(idx, 1));
    buildBillingGrid(_bGrid(p), _bTotal(p), p, v, d, c, n, 1, pd, px, bi);
}

// ── 의료기기팀 모달 ───────────────────────────────────────────────
export function openMedModal(type) {
    setMedEditId(null);
    setMedIsContract(type === 'contract');
    const isContract = type === 'contract';
    window._staff?.ensureOption('m-manager', '');   // 신규: 재직 구성원만
    document.getElementById('modal-med')?.classList.add('open');
    ['m-client','m-product','m-grade','m-biztype','m-manager','m-startdate','m-duedate','m-issuedate',
     'm-status','m-progress','m-amount','m-amount-currency','m-consult-status',
     'm-fail-reason','m-consult-etc','m-quote-date','m-quote-amount','m-quote-file',
     'm-contact-name','m-contact-phone','m-contact-email','m-note','m-renewcycle','m-expiredate',
     'm-exp-audit','m-exp-test','m-exp-trip','m-expense',
     'm-exp-audit-date','m-exp-test-date','m-exp-trip-date','m-location','m-win-prob','m-expected-month','m-expected-amount',
     'm-rate-usd','m-rate-rmb']  // 모달 환율 초기화
        .forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
    const dew = document.getElementById('m-dynamic-expense-wrap');
    if (dew) dew.innerHTML = '';
    const hqw = document.getElementById('m-hq-settle-wrap');
    if (hqw) hqw.innerHTML = '';
    const sw = document.getElementById('m-stage-wrap');
    if (sw) sw.innerHTML = '';
    buildItems('m', []);
    buildBillingGrid('medBillingGrid','medBillingTotal','m',[],[],[],[]);
    // 의료기기 '상담'은 계약이 아니므로 계약금액/지출비용/수입분할 섹션 숨김
    document.querySelectorAll('.contract-only-med').forEach(el => {
        el.style.display = isContract ? '' : 'none';
    });
    const q = document.getElementById('medQuoteSection');   // 계약 건에는 '상담 진행' 불필요
    if (q) q.style.display = isContract ? 'none' : '';
    setMedDateLabel(isContract);
}

export const MED_STAGES = {
    '인허가': ['자료수집 및 규제검토','기술문서 작성','신청서 제출','시험 검사','심사 및 보완','인허가 완료'],
    'QMS':    ['현황분석','절차서 작성','직원교육','내부감사','인증심사','CGMP 완료'],
};

export function updateMedStageOptions() {
    const b = document.getElementById('m-biztype')?.value;
    const w = document.getElementById('m-stage-wrap');
    if (!w) return;
    const stages = MED_STAGES[b] || [];
    if (!stages.length) {
        w.innerHTML = '<span style="font-size:12px;color:var(--text3)">업무 유형을 먼저 선택하세요</span>';
        return;
    }
    const cur = getMedEditId()
        ? (getState().med.find(r => r.id === getMedEditId())?.stages || [])
        : [];
    w.innerHTML = stages.map(st =>
        `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;padding:6px 12px;border:1px solid var(--border2);border-radius:8px;background:${cur.includes(st)?'var(--med-light)':'var(--surface)'};color:${cur.includes(st)?'var(--med)':'var(--text2)'};font-weight:600;">
            <input type="checkbox" value="${st}" ${cur.includes(st)?'checked':''} style="display:none"
                onchange="this.parentElement.style.background=this.checked?'var(--med-light)':'var(--surface)';this.parentElement.style.color=this.checked?'var(--med)':'var(--text2)'">${st}
        </label>`
    ).join('');
}

export function editMed(id) {
    const r = getState().med.find(x => x.id === id);
    if (!r) return;
    setMedEditId(id);
    setMedIsContract(r.recordType === 'contract');
    window._staff?.ensureOption('m-manager', r.manager);   // 비재직 담당자도 보존
    document.getElementById('modal-med')?.classList.add('open');
    const fields = {
        'm-client': r.client, 'm-product': r.product, 'm-grade': r.grade,
        'm-biztype': r.biztype, 'm-manager': r.manager, 'm-startdate': r.startdate,
        'm-duedate': r.duedate, 'm-issuedate': r.issuedate, 'm-status': r.status || '진행중',
        'm-progress': r.progress, 'm-amount': r.amount || '',
        'm-amount-currency': r.amountCurrency || 'KRW',
        'm-consult-status': r.consultStatus, 'm-fail-reason': r.failReason,
        'm-note': r.note, 'm-quote-amount': r.quoteAmount || '',
        'm-renewcycle': r.renewcycle, 'm-expiredate': r.expiredate,
        // 누락 필드 — 업체별 고유 데이터 (stale 버그 수정)
        'm-contact-name':  r.contactName  || '',
        'm-contact-phone': r.contactPhone || '',
        'm-contact-email': r.contactEmail || '',
        'm-exp-audit': r.expAudit || '', 'm-exp-test': r.expTest || '', 'm-exp-trip': r.expTrip || '',
        'm-exp-audit-date': r.expAuditDate || '', 'm-exp-test-date': r.expTestDate || '', 'm-exp-trip-date': r.expTripDate || '',
        'm-location': r.location || '', 'm-win-prob': r.winProb || '', 'm-expected-month': r.expectedMonth || '', 'm-expected-amount': r.expectedAmount || '',
    };
    Object.entries(fields).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.value = val || '';
    });
    updateMedStageOptions();
    (r.stages || []).forEach(st => {
        const cb = document.querySelector(`#m-stage-wrap input[value="${st}"]`);
        if (cb) { cb.checked = true; cb.parentElement.style.background = 'var(--med-light)'; cb.parentElement.style.color = 'var(--med)'; }
    });
    buildItems('m', r.items);
    buildBillingGrid('medBillingGrid','medBillingTotal','m', r.billingRaw || r.billing, r.billingDates, r.billingCurrencies, r.billingNotes, 1, r.billingPaid, r.billingPass, r.billingItem);
    // 동적 기타 비용 항목 복원
    window.loadDynamicExpenses?.('med', r.expExtra || []);
    // 외부기관 참고 기타 비용 항목 복원
    document.querySelectorAll('.contract-only-med').forEach(el => {
        el.style.display = r.recordType === 'contract' ? '' : 'none';
    });
    const q = document.getElementById('medQuoteSection');   // 계약 건에는 '상담 진행' 불필요
    if (q) q.style.display = r.recordType === 'contract' ? 'none' : '';
    setMedDateLabel(r.recordType === 'contract');
}

// ── 인증팀 모달 ──────────────────────────────────────────────────
export function openCertModal(type) {
    setCertEditId(null);
    setCertIsContract(type === 'contract');
    const isContract = type === 'contract';
    window._staff?.ensureOption('c-manager', '');   // 신규: 재직 구성원만
    document.getElementById('modal-cert')?.classList.add('open');
    ['c-client','c-certtype','c-certtype-etc','c-certtype-etcname','c-manager','c-amount','c-amount-currency',
     'c-contractdate','c-duedate','c-stage','c-issuedate','c-contracted','c-date','c-fail-reason',
     'c-quote-date','c-quote-amount','c-quote-file','c-contact-name','c-contact-phone',
     'c-contact-email','c-etc-memo','c-note','c-renewcycle','c-expiredate',
     'c-exp-audit','c-exp-test','c-exp-trip','c-expense',
     'c-exp-audit-date','c-exp-test-date','c-exp-trip-date','c-location','c-win-prob','c-expected-month','c-expected-amount',
     'c-rate-usd','c-rate-rmb']  // 모달 환율 초기화
        .forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
    const cdew = document.getElementById('c-dynamic-expense-wrap');
    if (cdew) cdew.innerHTML = '';
    const chqw = document.getElementById('c-hq-settle-wrap');
    if (chqw) chqw.innerHTML = '';
    buildItems('c', []);
    buildBillingGrid('certBillingGrid','certBillingTotal','c',[],[],[],[]);
    const cf = document.getElementById('certContractFields');
    const cs = document.getElementById('certConsultSection');
    if (cf) cf.style.display = isContract ? 'contents' : 'none';
    if (cs) cs.style.display = isContract ? 'none' : 'contents';
}

export function toggleCertTypeEtc() {
    const v = document.getElementById('c-certtype')?.value;
    const w = document.getElementById('c-certtype-etc-wrap');
    if (w) w.style.display = v === '기타' ? '' : 'none';
}

export function editCert(id) {
    const r = getState().cert.find(x => x.id === id);
    if (!r) return;
    setCertEditId(id);
    setCertIsContract(r.recordType === 'contract');
    window._staff?.ensureOption('c-manager', r.manager);   // 비재직 담당자도 보존
    document.getElementById('modal-cert')?.classList.add('open');
    const fields = {
        'c-client': r.client, 'c-certtype': r.certtype, 'c-manager': r.manager,
        'c-certtype-etc': r.etcMemo || '', 'c-certtype-etcname': r.certtypeRaw || '',
        'c-amount': r.amount || '', 'c-amount-currency': r.amountCurrency || 'KRW',
        'c-contractdate': r.contractdate, 'c-stage': r.stage, 'c-issuedate': r.issuedate, 'c-duedate': r.duedate,
        'c-contracted': r.contracted, 'c-date': r.date, 'c-fail-reason': r.failReason,
        'c-note': r.note, 'c-etc-memo': r.etcMemo, 'c-quote-amount': r.quoteAmount || '',
        'c-renewcycle': r.renewcycle, 'c-expiredate': r.expiredate,
        // 누락 필드 — 업체별 고유 데이터 (stale 버그 수정)
        'c-contact-name':  r.contactName  || '',
        'c-contact-phone': r.contactPhone || '',
        'c-contact-email': r.contactEmail || '',
        'c-exp-audit': r.expAudit || '', 'c-exp-test': r.expTest || '', 'c-exp-trip': r.expTrip || '',
        'c-exp-audit-date': r.expAuditDate || '', 'c-exp-test-date': r.expTestDate || '', 'c-exp-trip-date': r.expTripDate || '',
        'c-location': r.location || '', 'c-win-prob': r.winProb || '', 'c-expected-month': r.expectedMonth || '', 'c-expected-amount': r.expectedAmount || '',
    };
    Object.entries(fields).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.value = val || '';
    });
    toggleCertTypeEtc();
    buildItems('c', r.items);
    buildBillingGrid('certBillingGrid','certBillingTotal','c', r.billingRaw || r.billing, r.billingDates, r.billingCurrencies, r.billingNotes, 1, r.billingPaid, r.billingPass, r.billingItem);
    // 동적 기타 비용 항목 복원
    window.loadDynamicExpenses?.('cert', r.expExtra || []);
    // 외부기관 참고 기타 비용 항목 복원
    const cf = document.getElementById('certContractFields');
    const cs = document.getElementById('certConsultSection');
    if (cf) cf.style.display = r.recordType === 'contract' ? 'contents' : 'none';
    if (cs) cs.style.display = r.recordType === 'contract' ? 'none' : 'contents';
}

// ── 기타 모달 ─────────────────────────────────────────────────────
export function openSettings() {
    document.getElementById('modal-settings')?.classList.add('open');
}
export function openQualModal() {
    document.getElementById('modal-qual')?.classList.add('open');
}
export function openEduAddModal(id) {
    document.getElementById('modal-edu-add')?.classList.add('open');
}
export function openTaskModal(type) {
    // 새 지시/요청은 항상 새 건 — 직전 수정 모드·입력값이 남아 기존 건을 덮어쓰지 않도록 초기화
    setEditingTaskId(null);
    ['task-due', 'task-content'].forEach(i => { const el = document.getElementById(i); if (el) el.value = ''; });
    const fromEl = document.getElementById('task-from'); if (fromEl) fromEl.value = getCurrentUser();
    const prioEl = document.getElementById('task-priority'); if (prioEl) prioEl.value = '일반';
    window.updateTaskToOptions?.(document.getElementById('task-team')?.value || '공통');
    // task-project 드롭다운: CIRS Group Korea(내부) + 기존 계약/상담 업체 목록
    const sel = document.getElementById('task-project');
    if (sel) {
        const state = getState();
        const clients = new Set();
        (state.med  || []).forEach(r => r.client && clients.add(r.client));
        (state.cert || []).forEach(r => r.client && clients.add(r.client));
        sel.innerHTML =
            '<option value="">관련 업체 선택 (없음)</option>' +
            '<option value="CIRS Group Korea">🏢 CIRS Group Korea (내부업무)</option>' +
            Array.from(clients).sort((a, b) => a.localeCompare(b, 'ko'))
                .map(c => `<option value="${c}">${c}</option>`).join('');
    }
    // type 저장 및 타이틀 갱신
    const typeEl = document.getElementById('task-type-hidden');
    if (typeEl) typeEl.value = type || 'order';
    const titleEl = document.getElementById('taskModalTitle');
    if (titleEl) titleEl.textContent = type === 'order' ? '📋 업무지시 작성' : '🤝 협조요청 작성';
    document.getElementById('modal-task')?.classList.add('open');
}

// ── window 전역 등록 ─────────────────────────────────────────────
window.closeModal = closeModal;
window.buildBillingGrid = buildBillingGrid;
window.addBillingItem = addBillingItem;
window.addItem = addItem;
window.removeItem = removeItem;
window.refreshItems = refreshItems;
window.removeBillingItem = removeBillingItem;
window.calcBilling = calcBilling;
window.markBillingPaid = markBillingPaid;
window.fmtCommaInput = fmtCommaInput;
window.openMedModal = openMedModal;
window.openCertModal = openCertModal;
window.editMed = editMed;
window.editCert = editCert;
window.updateMedStageOptions = updateMedStageOptions;
window.toggleCertTypeEtc = toggleCertTypeEtc;
window.openSettings = openSettings;
window.openQualModal = openQualModal;
window.openEduAddModal = openEduAddModal;
window.openTaskModal = openTaskModal;
