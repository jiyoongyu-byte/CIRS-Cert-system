// js/components/handover-modal.js — 지윤규 로그인 시, 조직도에서 '재직'이 아닌(퇴사·전출) 사람에게 남은 업무를 이관하는 팝업

import { getState, getCurrentUser } from '../core/store.js';
import { woUpdate, loadWorkOrders, saveMedRecord, saveCertRecord, logAudit } from '../core/api.js';
import { sanitize } from '../core/utils.js';

const ADMIN = '지윤규';
const WO_OPEN = ['지시', '확인', '반려'];                    // 수신자가 처리해야 하는 업무지시
const CLOSED_ST = ['완료', '취소', '보류', '계약불가', '계약보류'];

// 이관 대상: 미완료 업무지시(수신자) + 진행 중 업체(담당자)
function findItems() {
    const S = window._staff, gone = n => n && S && !S.isActive(n);
    const s = getState(), out = [];
    for (const t of s.tasks || [])
        if (gone(t.to) && WO_OPEN.includes(t.status))
            out.push({ kind: 'wo', id: t.id, who: t.to, label: `업무지시 · ${t.from} → ${t.to} · ${String(t.content || '').split('\n')[0].slice(0, 40)}${t.due ? ` (기한 ${t.due})` : ''}` });
    for (const [team, list] of [['med', s.med], ['cert', s.cert]])
        for (const r of list || []) {
            const closed = r.archived || r.issuedate || r.stage === '완료' || r.progress === '완료'
                || CLOSED_ST.includes(r.status) || CLOSED_ST.includes(r.contracted);
            if (gone(r.manager) && !closed)
                out.push({ kind: team, id: r.id, who: r.manager, label: `${team === 'med' ? '의료기기' : '제품인증'} ${r.recordType === 'contract' ? '계약' : '상담'} · ${r.client} · ${r.product || r.certtype || ''}` });
        }
    return out;
}

export async function showHandover(user) {
    try {
        if (user !== ADMIN) return;
        await window._staff?.ready;
        const items = findItems();
        if (items.length) render(items);
    } catch (e) { console.warn('이관 팝업 실패', e); }
}

function render(items) {
    document.getElementById('modal-handover')?.remove();
    if (!items.length) return;
    const people = window._staff.allActive().filter(n => n !== ADMIN).concat(ADMIN);
    const o = document.createElement('div');
    o.id = 'modal-handover';
    o.className = 'modal-overlay open';
    o.innerHTML = `<div class="modal-wrapper"><div class="modal" style="max-width:640px">
      <div class="modal-header"><span class="modal-title">퇴사·전출자 업무 이관 (${items.length}건)</span><button class="modal-close" data-x>×</button></div>
      <div class="modal-body">
        <div style="font-size:12px;opacity:.75;margin-bottom:8px">조직도에서 '재직'이 아닌 사람에게 남은 업무입니다. 받을 사람을 고르고 이관을 누르세요. 업무지시는 수정 이력이 남고 받는 사람에게 알림이 갑니다.</div>
        ${items.map((x, i) => `<div style="display:flex;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--border);font-size:12px">
            <div style="flex:1">${sanitize(x.label)}<div style="opacity:.6">현재: ${sanitize(x.who)} (${sanitize(window._staff.statusOf(x.who))})</div></div>
            <select class="form-select" data-to="${i}" style="width:130px;padding:4px;font-size:12px"><option value="">받을 사람</option>${people.map(p => `<option>${sanitize(p)}</option>`).join('')}</select>
            <button class="btn btn-sm btn-primary" data-go="${i}">이관</button></div>`).join('')}
        <div id="ho-msg" style="color:var(--danger);font-size:12px;margin-top:8px"></div>
      </div>
      <div class="modal-footer"><button class="btn" data-x>나중에</button></div></div></div>`;
    document.body.appendChild(o);
    o.querySelectorAll('[data-x]').forEach(b => b.onclick = () => o.remove());
    o.querySelectorAll('[data-go]').forEach(b => b.onclick = async () => {
        const x = items[b.dataset.go], to = o.querySelector(`[data-to="${b.dataset.go}"]`).value;
        const msg = o.querySelector('#ho-msg');
        if (!to) { msg.textContent = '받을 사람을 골라 주세요.'; return; }
        b.disabled = true;
        try {
            await transfer(x, to);
            render(items.filter(y => y !== x));
        } catch (e) {
            console.warn('이관 실패', e);
            msg.textContent = '이관 실패: ' + (e.message || e);
            b.disabled = false;
        }
    });
}

async function transfer(x, to) {
    const s = getState(), me = getCurrentUser();
    if (x.kind === 'wo') {
        const t = s.tasks.find(y => y.id === x.id);
        await woUpdate(t.id, { to, team: t.team, priority: t.priority, due: t.due, content: t.content, project: t.project });
        s.tasks = await loadWorkOrders();
        window.updateTaskBadge?.();
    } else {
        const r = s[x.kind].find(y => y.id === x.id);
        const prev = r.manager;
        r.manager = to;
        try { x.kind === 'med' ? await saveMedRecord(r) : await saveCertRecord(r); }
        catch (e) { r.manager = prev; throw e; }
    }
    await logAudit('이관', `${x.label}: ${x.who} → ${to}`, me);
}
