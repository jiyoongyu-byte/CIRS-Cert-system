// js/components/check-modal.js — 로그인 시 담당자 데이터 확인 팝업 (품목별 이슈·예상 질문·답변 저장)

import { loadDataCheckInputs, saveDataChecks } from '../core/api.js';
import { findIssues } from '../core/data-checks.js';
import { sanitize, tt } from '../core/utils.js';

const ADMIN = '지윤규';   // 전체 열람
let queue = [];          // [{ itemId, client, itemName, recipient, fingerprint, issues: [...] }]
let pos = 0, user = '';

// 로그인 후 호출. 실패해도 앱 사용에는 영향 없음
export async function showDataChecks(currentUser) {
    try {
        user = currentUser;
        const data = await loadDataCheckInputs();
        if (!data) return;
        const answered = new Map(data.checks.map(c => [`${c.item_id}|${c.rule}`, c]));
        const open = findIssues(data.items, data.records)
            .filter(x => user === ADMIN || x.recipient === user)
            .filter(x => {
                const c = answered.get(`${x.itemId}|${x.rule}`);
                return !c || c.fingerprint !== x.fingerprint || c.answer === '수정함';
            });
        const byItem = new Map();
        for (const x of open) {
            if (!byItem.has(x.itemId)) byItem.set(x.itemId, { ...x, issues: [] });
            byItem.get(x.itemId).issues.push(x);
        }
        queue = [...byItem.values()];
        pos = 0;
        if (queue.length) render();
    } catch (e) {
        console.warn('데이터 확인 팝업 로드 실패', e);
    }
}

function el() {
    let o = document.getElementById('modal-data-check');
    if (!o) {
        o = document.createElement('div');
        o.className = 'modal-overlay';
        o.id = 'modal-data-check';
        document.body.appendChild(o);
    }
    return o;
}

function close() { el().classList.remove('open'); }

function render() {
    if (pos >= queue.length) return close();
    const q = queue[pos];
    const o = el();
    o.innerHTML = `<div class="modal-wrapper"><div class="modal" style="max-width:560px">
      <div class="modal-header"><span class="modal-title">${tt('데이터 확인 요청', '数据确认请求')} (${pos + 1}/${queue.length})</span>
        <button class="modal-close" data-act="close">×</button></div>
      <div class="modal-body">
        <div style="font-weight:700;margin-bottom:4px;display:flex;align-items:center;gap:8px">
          <span>${sanitize(q.client)}${q.itemName ? ' · ' + sanitize(q.itemName) : ''}</span>
          ${q.openTeam ? `<button class="btn" data-act="open" style="padding:2px 10px;font-size:12px">${tt('업체 열기', '打开企业')}</button>` : ''}</div>
        ${user === ADMIN ? `<div style="font-size:12px;opacity:.7;margin-bottom:8px">${tt('담당', '负责人')}: ${sanitize(q.recipient)}</div>` : ''}
        ${q.issues.map(x => `<div style="border-left:3px solid #f59e0b;padding:6px 10px;margin:10px 0">
            <div style="font-weight:600">${sanitize(x.title)}</div>
            <ul style="margin:6px 0 0 18px;font-size:13px">${x.questions.map(t => `<li>${sanitize(t)}</li>`).join('')}</ul></div>`).join('')}
        <div style="margin-top:12px;display:flex;gap:14px;flex-wrap:wrap">
          ${[['정상임', tt('정상임 (그대로 맞음)', '正常（无误）')], ['수정함', tt('수정함', '已修改')], ['기타', tt('기타', '其他')]]
            .map(([v, l]) => `<label><input type="radio" name="dc-answer" value="${v}"> ${l}</label>`).join('')}
        </div>
        <textarea id="dc-memo" rows="3" style="width:100%;margin-top:8px" placeholder="${tt('설명 (기타 선택 시 필수)', '说明（选择其他时必填）')}"></textarea>
        <div style="font-size:12px;opacity:.7;margin-top:6px">${tt('수정은 기존 의료기기·인증 입력창에서 하면 자동 반영됩니다.', '请在原有医疗器械/认证录入窗口中修改，系统将自动同步。')}</div>
        <div id="dc-msg" style="color:#ef4444;font-size:12px;margin-top:6px"></div>
      </div>
      <div class="modal-footer">
        <button class="btn" data-act="later">${tt('나중에', '稍后')}</button>
        <button class="btn btn-primary" data-act="save">${tt('저장 후 다음', '保存并继续')}</button>
      </div></div></div>`;
    o.querySelector('[data-act="close"]').onclick = close;
    o.querySelector('[data-act="later"]').onclick = () => { pos++; render(); };
    o.querySelector('[data-act="save"]').onclick = save;
    const ob = o.querySelector('[data-act="open"]');
    if (ob) ob.onclick = () => openRecord(q);
    o.classList.add('open');
}

// 업체 상세 입력창을 열고, 그 창이 닫히면 같은 건으로 팝업 복귀
function openRecord(q) {
    const isMed = q.openTeam === 'med';
    const m = document.getElementById(isMed ? 'modal-med' : 'modal-cert');
    close();
    (isMed ? window.editMed : window.editCert)?.(q.recordId);
    if (!m?.classList.contains('open')) return render();   // 열리지 않으면 팝업 그대로
    const watch = new MutationObserver(() => {
        if (!m.classList.contains('open')) { watch.disconnect(); render(); }
    });
    watch.observe(m, { attributes: true, attributeFilter: ['class'] });
}

async function save() {
    const q = queue[pos];
    const answer = el().querySelector('input[name="dc-answer"]:checked')?.value;
    const memo = el().querySelector('#dc-memo').value.trim();
    const msg = el().querySelector('#dc-msg');
    if (!answer) { msg.textContent = tt('답변을 선택해 주세요.', '请选择回答。'); return; }
    if (answer === '기타' && !memo) { msg.textContent = tt('기타는 설명을 입력해 주세요.', '选择其他时请填写说明。'); return; }
    try {
        await saveDataChecks(q.issues.map(x => ({
            item_id: x.itemId, rule: x.rule, fingerprint: x.fingerprint, answer, memo,
            answered_by: user, answered_at: new Date().toISOString(),
        })));
        pos++;
        render();
    } catch (e) {
        console.warn('데이터 확인 답변 저장 실패', e);
        msg.textContent = tt('저장 실패: ', '保存失败: ') + (e.message || e);
    }
}
