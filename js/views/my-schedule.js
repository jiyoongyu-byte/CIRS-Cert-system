// js/views/my-schedule.js — '내 일정': 진행 중 계약 품목별 단계 말풍선 흐름 + 기한 순 목록

import { loadDataCheckInputs, loadBubbles, saveBubble, deleteBubble, woCreate, woLinkBubble, loadWorkOrders, loadBubbleHw, saveBubbleHw, deleteBubbleHw } from '../core/api.js';
import { MED_STAGES } from '../components/modal.js';   // 의료기기 업무유형별 기본 단계 (계약업체 진행 단계와 같은 목록)
import { getState, getCurrentUser } from '../core/store.js';
import { isClosed, installments, localToday } from '../core/schedule.js';
import { sanitize, tt, toKRW, fmtM } from '../core/utils.js';
import { expireOf } from './alerts.js';   // 인증 만료일 계산 (로그인 갱신 팝업과 같은 기준)

const ADMIN = '지윤규', REP = '대표이사';
const WO_OPEN = ['지시', '확인', '반려'];   // 수신자가 처리해야 하는 업무지시 상태
const COLLAB_ST = { '지시': '수락 대기', '확인': '수행 중', '처리완료': '확인 대기', '반려': '재수행', '작업수행완료': '완료', '수신자미처리': '미처리' };
// 말풍선에 연결된 협조요청 표시 (🤝 받는 사람·상태)
const collabTags = b => (getState().tasks || []).filter(t => t.type === 'collab' && t.bubbleId === b.id)
    .map(t => ` <span style="font-size:11px;opacity:.85">🤝${sanitize(t.to)}·${COLLAB_ST[t.status] || t.status}</span>`).join('');
// 말풍선 숙제 진행 표시 (숙제 2/5)
const hwOf = b => (data.hw || []).filter(h => h.bubble_id === b.id);
const hwTag = b => { const hs = hwOf(b); return hs.length ? ` <span style="font-size:11px;opacity:.85">☑${tt('숙제', '作业')} ${hs.filter(h => h.done).length}/${hs.length}</span>` : ''; };
let data = null, who = '';

const addDays = (d, n) => {
    const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const fmtD = d => d ? d.slice(5).replace('-', '/') : '';

export async function renderMySchedule() {
    const root = document.getElementById('view-mySchedule');
    if (!root) return;
    const me = getCurrentUser();
    if (me !== ADMIN && me !== REP) who = me;   // 직원은 항상 본인 일정만
    else if (!who) who = '전체';
    root.innerHTML = `<div style="padding:20px;opacity:.7">${tt('불러오는 중…', '加载中…')}</div>`;
    try {
        const [d, bubbles, hw] = await Promise.all([loadDataCheckInputs(), loadBubbles(), loadBubbleHw()]);
        data = { ...d, bubbles, hw };
    } catch (e) {
        console.warn('내 일정 로드 실패', e);
        root.innerHTML = `<div style="padding:20px;color:var(--danger)">${tt('불러오기 실패', '加载失败')}: ${sanitize(e.message || String(e))}</div>`;
        return;
    }
    draw();
}

// 화면에 보일 진행 중 품목 [{ it, rec }]
function activeItems(person = who) {
    return data.items
        .map(it => ({ it, rec: data.records[`${it.team}:${it.record_id}`] }))
        .filter(x => x.rec && !isClosed(x.rec) && (person === '전체' || x.rec.manager === person))
        .sort((a, b) => (a.rec.client || '').localeCompare(b.rec.client || ''));
}

const canEdit = rec => getCurrentUser() === ADMIN || rec.manager === getCurrentUser();

function pillColor(b, today) {
    if (b.status === '완료') return 'var(--success)';
    if (b.due_date && b.due_date < today) return 'var(--danger)';
    if (b.due_date && b.due_date <= addDays(today, 3)) return 'var(--warn)';
    return b.status === '진행' ? 'var(--med)' : 'var(--text3)';
}

function draw() {
    const root = document.getElementById('view-mySchedule');
    const me = getCurrentUser(), today = localToday();
    const list = activeItems();
    const people = [...new Set(data.items.map(it => data.records[`${it.team}:${it.record_id}`]?.manager).filter(Boolean))].sort();
    const picker = (me === ADMIN || me === REP)
        ? `<select class="form-select" id="ms-who" style="width:auto">${['전체', ...people].map(p => `<option ${p === who ? 'selected' : ''}>${sanitize(p)}</option>`).join('')}</select>`
        : `<b>${sanitize(me)}</b>`;

    const flows = list.map(({ it, rec }) => {
        const bs = data.bubbles.filter(b => b.item_id === it.id).sort((a, b) => a.seq - b.seq);
        const edit = canEdit(rec);
        // 같은 순서의 병렬 단계는 한 묶음(위아래), 나머지는 단계마다 한 칸
        const groups = [];
        bs.forEach(b => { const g = b.track === '병렬' && groups.find(g => g.par && g.seq === b.seq); g ? g.list.push(b) : groups.push({ seq: b.seq, par: b.track === '병렬', list: [b] }); });
        const pill = (b, n) => `<span ${edit ? `data-bub="${b.id}"` : ''} style="display:inline-block;border:2px solid ${pillColor(b, today)};border-radius:14px;padding:3px 10px;margin:3px 0;font-size:12px;${edit ? 'cursor:pointer' : ''}">
              ${n}. ${sanitize(b.stage_name)}${b.due_date ? ` <span style="opacity:.75">${fmtD(b.due_date)}</span>` : ''} <span style="opacity:.6">(${b.status})</span>${hwTag(b)}${collabTags(b)}</span>`;
        const pills = groups.map((g, i) => g.list.length > 1
            ? `<span style="display:inline-flex;flex-direction:column;align-items:flex-start;vertical-align:middle;border-left:2px dashed var(--border2);padding-left:6px" title="${tt('병렬 진행', '并行')}">${g.list.map(b => pill(b, i + 1)).join('')}</span>`
            : pill(g.list[0], i + 1)).join(' → ');
        return `<div style="padding:10px 0;border-top:1px solid var(--border)">
            <div style="font-size:13px;font-weight:700;margin-bottom:4px;cursor:pointer" data-open="${it.id}">${sanitize(rec.client)} · ${sanitize(it.item_name || rec.product || rec.cert_type || '')}
              <span style="font-weight:400;opacity:.6">(${sanitize(rec.manager || '')})</span></div>
            <div>${pills || `<span style="font-size:12px;opacity:.5">${tt('등록된 단계 없음', '无阶段')}</span>`}
              ${edit ? ` <button class="btn btn-sm" data-add="${it.id}" style="padding:2px 8px;font-size:11px">+ ${tt('단계', '阶段')}</button>
                <button class="btn btn-sm" data-tpl="${it.id}" style="padding:2px 8px;font-size:11px">${tt('기본 단계', '默认阶段')}</button>` : ''}</div></div>`;
    }).join('');

    root.innerHTML = `<div class="section-head"><span class="section-title">${tt('내 일정', '我的日程')}</span><div>${picker}</div></div>
      <div class="card" style="padding:16px 20px"><div style="font-weight:700;margin-bottom:6px">${tt('진행 중 계약 품목 · 단계 흐름', '进行中合同项目 · 阶段流程')} (${list.length})</div>
        ${flows || `<div style="opacity:.6;font-size:13px">${tt('진행 중인 계약 품목이 없습니다.', '没有进行中的合同项目。')}</div>`}</div>
      <div class="card" style="padding:16px 20px"><div style="font-weight:700;margin-bottom:6px">${tt('기한 순 목록', '按期限排序')}</div>${agenda(list, today)}</div>`;

    root.querySelector('#ms-who')?.addEventListener('change', e => { who = e.target.value; draw(); });
    root.querySelectorAll('[data-bub]').forEach(x => x.onclick = () => editBubble(data.bubbles.find(b => b.id === x.dataset.bub)));
    root.querySelectorAll('[data-add]').forEach(x => x.onclick = () => editBubble(null, x.dataset.add));
    root.querySelectorAll('[data-tpl]').forEach(x => x.onclick = () => loadDefaultStages(x.dataset.tpl));
    root.querySelectorAll('[data-open]').forEach(x => x.onclick = () => openItem(x.dataset.open));
    root.querySelectorAll('[data-rec]').forEach(x => x.onclick = () => { const [team, id] = x.dataset.rec.split(':'); (team === 'med' ? window.editMed : window.editCert)?.(id); });
    root.querySelectorAll('[data-wo]').forEach(x => x.onclick = () => window.nav?.('tasks', document.getElementById('nav-item-tasks')));
}

// 일정 항목 모으기 (내 일정 목록·대시보드 카드 공용). person: '전체' 또는 담당자 이름
function collectEvents(list, today, person) {
    const ev = [];
    for (const { it, rec } of list) {
        const name = `${rec.client} · ${it.item_name || rec.product || rec.cert_type || ''}`;
        for (const b of data.bubbles.filter(b => b.item_id === it.id && b.status !== '완료' && b.due_date))
            ev.push({ date: b.due_date, label: `${name} — ${b.stage_name}`, tag: tt('단계', '阶段'), item: it.id });
        for (const p of installments(it)) {
            if (!p.amount) continue;
            const amt = `${p.amount.toLocaleString()} ${p.currency}`;
            if (p.received) { if (p.received >= addDays(today, -30)) ev.push({ date: p.received, label: `${name} — ${tt('입금', '到账')} ${amt}`, tag: tt('입금', '到账'), item: it.id, paid: true }); }
            else if (p.planned) ev.push({ date: p.planned, label: `${name} — ${tt('잔금 예정', '预计尾款')} ${amt}`, tag: tt('잔금', '尾款'), item: it.id, krw: toKRW(p.amount, p.currency, p.planned) });
        }
    }
    for (const t of getState().tasks || []) {
        if (t.due && WO_OPEN.includes(t.status) && (person === '전체' || t.to === person))
            ev.push({ date: t.due, label: `${t.from} → ${t.to}: ${String(t.content || '').split('\n')[0]}`, tag: tt('업무지시', '工作指示'), wo: true });
    }
    // 인증 갱신 상담 시점 = 만료 9개월 전 (만료일 없으면 발급일+갱신주기, 로그인 갱신 팝업과 같은 기준). 갱신 상담 등록 전 건만
    const s = getState();
    for (const [team, rows] of [['med', s.med], ['cert', s.cert]])
        for (const r of rows || []) {
            if (r.recordType !== 'contract' || r.status === '취소' || r.renewConsulted) continue;
            if (person !== '전체' && r.manager !== person) continue;
            const exp = expireOf(r);
            if (!exp || exp < '2000') continue;   // 잘못 입력된 만료일(예: 0001-01-01) 제외
            const x = new Date(exp + 'T00:00:00'); x.setMonth(x.getMonth() - 9);
            const d = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
            ev.push({ date: d, label: `${r.client} — ${tt('갱신 상담 시점', '续期咨询时点')} (${tt('만료', '到期')} ${exp})`, tag: tt('갱신', '续期'), renew: { team, id: r.id } });
        }
    return ev.sort((a, b) => a.date.localeCompare(b.date));
}

// 기한 순 목록: 지난 미처리 / 이번 주 / 이번 달 / 이후 3개월 / 최근 입금(30일)
function agenda(list, today) {
    const ev = collectEvents(list, today, who);
    const monthEnd = today.slice(0, 8) + String(new Date(+today.slice(0, 4), +today.slice(5, 7), 0).getDate()).padStart(2, '0');
    const groups = [
        [tt('지난 미처리', '已逾期'), e => !e.paid && e.date < today, 'var(--danger)'],
        [tt('이번 주', '本周'), e => !e.paid && e.date >= today && e.date <= addDays(today, 6)],
        [tt('이번 달', '本月'), e => !e.paid && e.date > addDays(today, 6) && e.date <= monthEnd],
        [tt('이후 3개월', '之后3个月'), e => !e.paid && e.date > monthEnd && e.date > addDays(today, 6) && e.date <= addDays(today, 90)],
        [tt('최근 입금 (30일)', '最近到账（30天）'), e => e.paid, 'var(--success)'],
    ];
    // 갱신 줄: 줄을 누르면 다른 줄처럼 계약 수정 창, 갱신 상담 등록은 줄 끝 버튼(대표이사는 미표시)
    const renewBtn = e => getCurrentUser() === REP ? '' : ` <button class="btn btn-sm" style="padding:1px 8px;font-size:11px" onclick="event.stopPropagation();window.renewConsult?.('${e.renew.team}','${e.renew.id}')">${tt('갱신 상담 등록', '登记续期咨询')}</button>`;
    const row = (e, color) => `<div style="display:flex;gap:10px;padding:5px 0;font-size:12px;cursor:pointer;align-items:center" ${e.wo ? 'data-wo="1"' : e.renew ? `data-rec="${e.renew.team}:${e.renew.id}"` : `data-open="${e.item}"`}>
        <span style="min-width:44px;color:${color || 'var(--text2)'}">${fmtD(e.date)}</span>
        <span class="badge badge-gray" style="font-size:10px">${e.tag}</span>
        <span>${e.wo ? e.label.replace(/</g, '&lt;').replace(/>/g, '&gt;') : sanitize(e.label)}</span>${e.renew ? renewBtn(e) : ''}</div>`;   // 업무지시 본문은 저장 시 이미 정화됨(업무지시서 화면과 동일 처리)
    const html = groups.map(([title, fn, color]) => {
        const xs = ev.filter(fn);
        return xs.length ? `<div style="margin:10px 0 4px;font-size:12px;font-weight:700;color:${color || 'var(--text1)'}">${title} (${xs.length})</div>${xs.map(e => row(e, color)).join('')}` : '';
    }).join('');
    return html || `<div style="opacity:.6;font-size:13px">${tt('표시할 일정이 없습니다.', '没有日程。')}</div>`;
}

function openItem(itemId) {
    const it = data.items.find(x => x.id === itemId);
    if (!it) return;
    (it.team === 'med' ? window.editMed : window.editCert)?.(it.record_id);
}

// 단계 말풍선 추가·수정 창
function editBubble(b, itemId) {
    const it = data.items.find(x => x.id === (b?.item_id || itemId));
    const rec = data.records[`${it.team}:${it.record_id}`];
    const nextSeq = Math.max(0, ...data.bubbles.filter(x => x.item_id === it.id).map(x => x.seq)) + 1;
    document.getElementById('modal-bubble')?.remove();
    const o = document.createElement('div');
    o.id = 'modal-bubble';
    o.className = 'modal-overlay open';
    o.innerHTML = `<div class="modal-wrapper"><div class="modal" style="max-width:460px">
      <div class="modal-header"><span class="modal-title">${b ? tt('단계 수정', '修改阶段') : tt('단계 추가', '添加阶段')} — ${sanitize(rec.client)}</span><button class="modal-close" data-x>×</button></div>
      <div class="modal-body"><div class="form-grid">
        <div class="form-group full"><label class="form-label">${tt('단계명', '阶段名称')}</label><input class="form-input" id="bb-name" value="${sanitize(b?.stage_name || '')}"></div>
        <div class="form-group"><label class="form-label">${tt('담당', '负责人')}</label><input class="form-input" id="bb-owner" value="${sanitize(b?.owner || rec.manager || '')}"></div>
        <div class="form-group"><label class="form-label">${tt('기한', '期限')}</label><input class="form-input" type="date" id="bb-due" value="${b?.due_date || ''}"></div>
        <div class="form-group"><label class="form-label">${tt('상태', '状态')}</label><select class="form-select" id="bb-status">${['대기', '진행', '완료'].map(s => `<option ${s === (b?.status || '대기') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">${tt('순서', '顺序')}</label><input class="form-input" type="number" min="1" id="bb-seq" value="${b?.seq || nextSeq}"></div>
        <div class="form-group"><label class="form-label">${tt('진행 방식', '进行方式')}</label><select class="form-select" id="bb-track">${['순차', '병렬'].map(s => `<option ${s === (b?.track || '순차') ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <div style="font-size:11px;opacity:.6;margin-top:2px">${tt('병렬: 같은 순서의 병렬 단계와 위아래로 묶어 표시', '并行：与同顺序的并行阶段上下并列显示')}</div></div>
        ${b ? `<div class="form-group full"><label class="form-label">${tt('숙제', '作业')}</label><div id="bb-hw"></div>
          <div style="display:flex;gap:6px;margin-top:6px"><input class="form-input" id="bb-hw-new" placeholder="${tt('숙제 내용', '作业内容')}"><button class="btn btn-sm" data-hw-add style="white-space:nowrap">${tt('추가', '添加')}</button></div></div>` : ''}
      </div><div id="bb-msg" style="color:var(--danger);font-size:12px;margin-top:8px"></div></div>
      <div class="modal-footer">${b ? `<button class="btn" data-del style="margin-right:auto;color:var(--danger)">${tt('삭제', '删除')}</button>
        <button class="btn" data-collab>🤝 ${tt('협조 요청', '协助请求')}</button>` : ''}
        <button class="btn" data-x>${tt('취소', '取消')}</button><button class="btn btn-primary" data-save>${tt('저장', '保存')}</button></div></div></div>`;
    document.body.appendChild(o);
    const msg = o.querySelector('#bb-msg');
    let hwChanged = false;   // 숙제는 누를 때마다 바로 저장 → 창 닫을 때 흐름의 '숙제 n/m' 갱신
    const close = () => { o.remove(); if (hwChanged) draw(); };
    o.querySelectorAll('[data-x]').forEach(x => x.onclick = close);
    // 숙제 목록: 체크·삭제·추가 (project_items, bubble_id로 연결)
    const hwBox = o.querySelector('#bb-hw');
    const hwRun = async fn => {
        try { await fn(); data.hw = await loadBubbleHw(); hwChanged = true; drawHw(); }
        catch (e) { console.warn('숙제 저장 실패', e); msg.textContent = tt('숙제 저장 실패: ', '作业保存失败: ') + (e.message || e); }
    };
    function drawHw() {
        if (!hwBox) return;
        const hs = hwOf(b);
        hwBox.innerHTML = hs.map(h => `<div style="display:flex;align-items:center;gap:6px;font-size:13px;padding:2px 0">
            <input type="checkbox" data-hw-chk="${h.id}" ${h.done ? 'checked' : ''}><span style="flex:1;${h.done ? 'text-decoration:line-through;opacity:.6' : ''}">${sanitize(h.content)}</span>
            <button class="btn btn-sm" data-hw-del="${h.id}" style="padding:0 6px;color:var(--danger)">×</button></div>`).join('')
            || `<div style="font-size:12px;opacity:.5">${tt('등록된 숙제 없음', '无作业')}</div>`;
        hwBox.querySelectorAll('[data-hw-chk]').forEach(x => x.onchange = () => hwRun(() => saveBubbleHw({ id: x.dataset.hwChk, done: x.checked })));
        hwBox.querySelectorAll('[data-hw-del]').forEach(x => x.onclick = () => confirm(tt('이 숙제를 삭제하시겠습니까?', '确定删除此作业？')) && hwRun(() => deleteBubbleHw(x.dataset.hwDel)));
    }
    drawHw();
    o.querySelector('[data-hw-add]')?.addEventListener('click', () => {
        const inp = o.querySelector('#bb-hw-new'), content = inp.value.trim();
        if (!content) return;
        hwRun(async () => {
            await saveBubbleHw({ record_table: it.team === 'med' ? 'med_records' : 'cert_records', record_id: it.record_id, kind: '진행',
                content, assignee: b.owner || rec.manager || '', bubble_id: b.id, created_by: getCurrentUser() });
            inp.value = '';
        });
    });
    o.querySelector('[data-save]').onclick = async () => {
        const name = o.querySelector('#bb-name').value.trim();
        if (!name) { msg.textContent = tt('단계명을 입력해 주세요.', '请输入阶段名称。'); return; }
        const row = {
            item_id: it.id, record_table: it.team === 'med' ? 'med_records' : 'cert_records', record_id: it.record_id,
            stage_name: name, owner: o.querySelector('#bb-owner').value.trim(), status: o.querySelector('#bb-status').value,
            due_date: o.querySelector('#bb-due').value || null, seq: Number(o.querySelector('#bb-seq').value) || nextSeq,
            track: o.querySelector('#bb-track').value,
        };
        if (b) row.id = b.id; else row.created_by = getCurrentUser();
        try { await saveBubble(row); o.remove(); renderMySchedule(); }
        catch (e) { console.warn('단계 저장 실패', e); msg.textContent = tt('저장 실패: ', '保存失败: ') + (e.message || e); }
    };
    o.querySelector('[data-collab]')?.addEventListener('click', () => { close(); collabForm(b, it, rec); });
    o.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(tt('이 단계를 삭제하시겠습니까?', '确定删除此阶段？'))) return;
        try { await deleteBubble(b.id); o.remove(); renderMySchedule(); }
        catch (e) { console.warn('단계 삭제 실패', e); msg.textContent = tt('삭제 실패: ', '删除失败: ') + (e.message || e); }
    });
}

// 기본 단계 불러오기: 의료기기는 업무유형별(MED_STAGES), 인증은 계약업체 '진행 단계' 목록(인증 종류 공통) → 기존 단계 뒤에 순차로 추가
async function loadDefaultStages(itemId) {
    const it = data.items.find(x => x.id === itemId);
    const rec = data.records[`${it.team}:${it.record_id}`];
    const biz = it.team === 'med' ? (getState().med || []).find(r => r.id === it.record_id)?.biztype : '';
    const stages = it.team === 'med' ? (MED_STAGES[biz] || [])
        : Array.from(document.querySelectorAll('#c-stage option')).map(x => x.value).filter(Boolean);
    if (!stages.length) { alert(tt('업무 유형이 지정되지 않아 기본 단계를 불러올 수 없습니다.\n계약업체 [수정]에서 업무 유형을 먼저 지정하세요.', '未指定业务类型，无法加载默认阶段。')); return; }
    if (!confirm(`${tt('다음 단계를 추가합니다', '将添加以下阶段')} (${it.team === 'med' ? biz : tt('인증', '认证')}):\n\n${stages.map((s, i) => `${i + 1}. ${s}`).join('\n')}`)) return;
    const start = Math.max(0, ...data.bubbles.filter(x => x.item_id === it.id).map(x => x.seq));
    try {
        for (const [i, s] of stages.entries())
            await saveBubble({ item_id: it.id, record_table: it.team === 'med' ? 'med_records' : 'cert_records', record_id: it.record_id,
                stage_name: s, owner: rec.manager || '', status: '대기', seq: start + i + 1, track: '순차', created_by: getCurrentUser() });
    } catch (e) { console.warn('기본 단계 추가 실패', e); alert(tt('기본 단계 추가 실패: ', '默认阶段添加失败: ') + (e.message || e)); }
    renderMySchedule();
}

// 단계 말풍선에서 협조요청 작성 → 기존 협조요청(업무지시서) 생성 후 말풍선에 연결
function collabForm(b, it, rec) {
    const S = window._staff, me = getCurrentUser();
    const people = (S ? S.allActive() : []).filter(m => m !== me);
    const o = document.createElement('div');
    o.id = 'modal-bubble';
    o.className = 'modal-overlay open';
    o.innerHTML = `<div class="modal-wrapper"><div class="modal" style="max-width:460px">
      <div class="modal-header"><span class="modal-title">🤝 ${tt('협조 요청', '协助请求')} — ${sanitize(rec.client)} · ${sanitize(b.stage_name)}</span><button class="modal-close" data-x>×</button></div>
      <div class="modal-body"><div class="form-grid">
        <div class="form-group"><label class="form-label">${tt('받는 사람', '接收人')}</label><select class="form-select" id="cr-to"><option value="">${tt('선택', '选择')}</option>
          ${people.map(m => `<option value="${sanitize(m)}">${sanitize(S ? S.label(m) : m)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">${tt('기한', '期限')}</label><input class="form-input" type="date" id="cr-due" value="${b.due_date || ''}"></div>
        <div class="form-group full"><label class="form-label">${tt('요청 내용', '请求内容')}</label><textarea class="form-textarea" id="cr-content" rows="4"></textarea></div>
      </div><div style="font-size:12px;opacity:.7;margin-top:6px">${tt('업무지시서의 협조요청으로 등록되며, 수락 전이면 평일 오전 9시에 재촉 알림이 갑니다.', '将登记为工作指示单中的协助请求，未接受时工作日上午9点发送催办通知。')}</div>
      <div id="cr-msg" style="color:var(--danger);font-size:12px;margin-top:8px"></div></div>
      <div class="modal-footer"><button class="btn" data-x>${tt('취소', '取消')}</button><button class="btn btn-primary" data-send>${tt('요청', '发送')}</button></div></div></div>`;
    document.body.appendChild(o);
    const msg = o.querySelector('#cr-msg');
    o.querySelectorAll('[data-x]').forEach(x => x.onclick = () => o.remove());
    o.querySelector('[data-send]').onclick = async () => {
        const to = o.querySelector('#cr-to').value, body = o.querySelector('#cr-content').value.trim();
        if (!to || !body) { msg.textContent = tt('받는 사람과 요청 내용을 입력해 주세요.', '请填写接收人和请求内容。'); return; }
        const item = it.item_name || rec.product || rec.cert_type || '';
        try {
            const id = await woCreate({
                to, type: 'collab', team: it.team === 'med' ? '의료기기팀' : '제품환경인증팀', priority: '일반',
                due: o.querySelector('#cr-due').value, project: `${rec.client} · ${item}`,
                content: sanitize(`[${rec.client} · ${item} / ${b.stage_name}]\n${body}`),
            });
            await woLinkBubble(id, b.id);
            o.remove();
            getState().tasks = await loadWorkOrders();
            window.updateTaskBadge?.();
            renderMySchedule();
        } catch (e) { console.warn('협조 요청 실패', e); msg.textContent = tt('요청 실패: ', '请求失败: ') + (e.message || e); }
    };
}

// 대시보드 숫자 카드: 이번 주 기한 · 이번 달 입금 예정 · 지연 건 (누르면 내 일정). 지윤규·대표이사는 전체, 직원은 본인
export async function renderDashSchedCards() {
    const el = document.getElementById('dashSchedCards');
    if (!el) return;
    const me = getCurrentUser(), person = (me === ADMIN || me === REP) ? '전체' : me, today = localToday();
    try {
        const [d, bubbles] = await Promise.all([loadDataCheckInputs(), loadBubbles()]);
        data = { ...d, bubbles };
    } catch (e) { console.warn('대시보드 일정 카드 로드 실패', e); el.innerHTML = ''; return; }
    const ev = collectEvents(activeItems(person), today, person).filter(e => !e.paid);
    const week = ev.filter(e => e.date >= today && e.date <= addDays(today, 6)).length;
    const bal = ev.filter(e => e.krw != null && e.date >= today && e.date.slice(0, 7) === today.slice(0, 7));
    const late = ev.filter(e => e.date < today).length;
    const card = (label, value, sub, color) => `<div class="stat-card" style="cursor:pointer" data-go-sched>
        <div class="stat-label">${label}</div><div class="stat-value" style="font-size:18px;color:${color}">${value}</div>
        <div style="font-size:11px;color:var(--text3);margin-top:4px">${sub}</div></div>`;
    el.innerHTML = `<div class="stat-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:16px">
        ${card(tt('이번 주 기한', '本周期限'), `${week}${tt('건', '件')}`, person === '전체' ? tt('전체', '全部') : sanitize(person), 'var(--warn)')}
        ${card(tt('이번 달 입금 예정', '本月预计到账'), fmtM(bal.reduce((s, e) => s + e.krw, 0)), `${bal.length}${tt('건 · 원화 환산', '件 · 折合韩元')}`, 'var(--med)')}
        ${card(tt('지연 건', '逾期'), `${late}${tt('건', '件')}`, tt('기한 지난 단계·업무지시·잔금·갱신 상담', '逾期的阶段·指示·尾款·续期咨询'), late ? 'var(--danger)' : 'var(--text1)')}</div>`;
    el.querySelectorAll('[data-go-sched]').forEach(x => x.onclick = () => window.nav?.('mySchedule', document.getElementById('nav-item-mysched')));
}

window.renderMySchedule = renderMySchedule;
window.renderDashSchedCards = renderDashSchedCards;
