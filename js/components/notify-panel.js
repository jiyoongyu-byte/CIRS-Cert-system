// js/components/notify-panel.js — 우측 고정 알림 패널 + 상단 🔔 배지 (확인 전까지 유지, 실시간 추가)

import { loadNotifications, ackNotification, subscribeNotifications } from '../core/api.js';
import { sanitize, tt } from '../core/utils.js';

let list = [], unsub = null, collapsed = false;

// 로그인 후 호출. 실패해도 앱 사용에는 영향 없음
export async function startNotifyPanel(me) {
    stopNotifyPanel();
    try {
        list = await loadNotifications(me);
        unsub = subscribeNotifications(me, n => { list.unshift(n); collapsed = false; render(); });
    } catch (e) { console.warn('알림 로드 실패', e); }
    render();
}

// 로그아웃 시 정리
export function stopNotifyPanel() {
    unsub?.(); unsub = null; list = []; collapsed = false;
    document.getElementById('notifyBell')?.remove();
    document.getElementById('notifyPanel')?.remove();
}

function bell() {
    let b = document.getElementById('notifyBell');
    if (!b) {
        b = document.createElement('button');
        b.id = 'notifyBell';
        b.className = 'btn';
        b.onclick = () => { collapsed = !collapsed; render(); };
        document.querySelector('.topbar-actions')?.prepend(b);
    }
    return b;
}

function panel() {
    let p = document.getElementById('notifyPanel');
    if (!p) {
        p = document.createElement('div');
        p.id = 'notifyPanel';
        p.style.cssText = 'position:fixed;top:72px;right:12px;width:320px;max-height:calc(100vh - 90px);overflow-y:auto;'
            + 'background:var(--card);border:1px solid var(--border);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.5);z-index:150;padding:10px';
        document.body.appendChild(p);
    }
    return p;
}

function render() {
    const b = bell();
    b.innerHTML = `🔔${list.length ? ` <span class="badge badge-red" style="font-size:10px">${list.length}</span>` : ''}`;
    const p = panel();
    p.style.display = list.length && !collapsed ? '' : 'none';
    if (!list.length) return;
    const time = s => new Date(s).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    p.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <b style="font-size:13px">${tt('알림', '通知')} (${list.length})</b>
        <button class="btn" data-act="fold" style="padding:2px 8px;font-size:11px">${tt('접기', '收起')}</button></div>`
        + list.map(n => `<div style="border-top:1px solid var(--border);padding:8px 0;font-size:12px">
            <div style="font-weight:600;margin-bottom:2px">${sanitize(n.title)}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
              <span style="color:var(--text3)">${time(n.created_at)}</span>
              <span><button class="btn" data-go="${n.id}" style="padding:2px 8px;font-size:11px">${tt('이동', '前往')}</button>
              <button class="btn btn-primary" data-ack="${n.id}" style="padding:2px 8px;font-size:11px">${tt('확인', '确认')}</button></span>
            </div></div>`).join('');
    p.querySelector('[data-act="fold"]').onclick = () => { collapsed = true; render(); };
    p.querySelectorAll('[data-go]').forEach(x => x.onclick = () => go(list.find(n => n.id === x.dataset.go)));
    p.querySelectorAll('[data-ack]').forEach(x => x.onclick = () => ack(x.dataset.ack));
}

// 해당 건으로 이동: 업무지시서 화면 / 업체 입력창
function go(n) {
    if (!n) return;
    if (n.ref_table === 'work_orders') window.nav?.('tasks');
    else if (n.ref_table === 'med_records') window.editMed?.(n.ref_id);
    else if (n.ref_table === 'cert_records') window.editCert?.(n.ref_id);
}

async function ack(id) {
    try {
        await ackNotification(id);
        list = list.filter(n => n.id !== id);
        render();
    } catch (e) {
        console.warn('알림 확인 실패', e);
        alert(tt('확인 처리 실패: ', '确认失败: ') + (e.message || e));
    }
}
