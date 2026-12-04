// js/components/year-picker.js — 연도 선택 팝업 (윈도우 달력식 4×4 격자 · ▲▼ 10년 이동 · '올해'·'전체' 바로가기)
// 기존 <select>는 숨겨 값 보관용으로 그대로 쓰고(onchange 등 기존 동작 유지), 그 자리에 버튼을 표시한다.

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 버튼 생성(최초 1회) + 표시 글자 갱신. 옵션을 채운 뒤나 값을 코드로 바꾼 뒤 호출
export function yearPicker(id) {
    const sel = document.getElementById(id);
    if (!sel) return;
    let btn = document.getElementById(id + '-yp');
    if (!btn) {
        btn = document.createElement('button');
        btn.id = id + '-yp';
        btn.type = 'button';
        btn.className = sel.className;
        btn.style.cssText = 'text-align:left;cursor:pointer;' + (sel.getAttribute('style') || '');
        btn.onclick = e => { e.stopPropagation(); open(sel, btn); };
        sel.style.display = 'none';
        sel.after(btn);
        sel.addEventListener('change', () => yearPicker(id));
    }
    btn.textContent = (sel.selectedOptions[0]?.textContent || '') + ' ▾';
}

function close() { document.getElementById('yp-pop')?.remove(); }
document.addEventListener('click', e => { if (!e.target.closest?.('#yp-pop')) close(); });

function pick(sel, v) {
    close();
    if (sel.value === v) return;
    sel.value = v;
    sel.dispatchEvent(new Event('change'));
}

function open(sel, btn) {
    close();
    const has = v => [...sel.options].some(o => o.value === String(v));
    const cur = parseInt(sel.value);
    const thisYear = new Date().getFullYear();
    let dec = Math.floor((isNaN(cur) ? thisYear : cur) / 10) * 10;

    const pop = document.createElement('div');
    pop.id = 'yp-pop';
    pop.style.cssText = 'position:fixed;z-index:400;width:260px;background:var(--card);border:1px solid var(--border2);'
        + 'border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.5);padding:10px;color:var(--text1);font-size:13px';
    const cell = 'border:0;border-radius:50%;width:48px;height:48px;font-size:13px;';

    const draw = () => {
        const years = Array.from({ length: 16 }, (_, i) => dec - 2 + i);   // 앞뒤 2칸은 이웃 10년(흐리게)
        pop.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <b>${dec} - ${dec + 9}</b>
                <span><button type="button" data-nav="-10" class="btn btn-sm" title="이전 10년">▲</button>
                      <button type="button" data-nav="10" class="btn btn-sm" title="다음 10년">▼</button></span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;justify-items:center">
                ${years.map(y => {
                    const ok = has(y), on = y === cur;
                    const col = on ? 'background:var(--med);color:#fff;font-weight:700'
                        : `background:transparent;color:${!ok ? 'var(--border2)' : (y < dec || y > dec + 9) ? 'var(--text3)' : 'var(--text1)'}`;
                    return `<button type="button" ${ok ? `data-y="${y}"` : 'disabled'} style="${cell}${col};cursor:${ok ? 'pointer' : 'default'}${y === thisYear && !on ? ';outline:1px solid var(--med)' : ''}">${y}</button>`;
                }).join('')}
            </div>
            <div style="display:flex;gap:6px;margin-top:8px">
                ${has(thisYear) ? `<button type="button" class="btn btn-sm" data-y="${thisYear}" style="flex:1">올해</button>` : ''}
                ${has('all') ? `<button type="button" class="btn btn-sm" data-y="all" style="flex:1">${esc(sel.querySelector('option[value="all"]').textContent)}</button>` : ''}
            </div>`;
    };
    pop.onclick = e => {
        e.stopPropagation();
        const t = e.target.closest('button');
        if (!t) return;
        if (t.dataset.nav) { dec += Number(t.dataset.nav); draw(); }
        else if (t.dataset.y) pick(sel, t.dataset.y);
    };
    draw();
    document.body.appendChild(pop);

    // 버튼 아래에 표시, 화면 아래가 모자라면 위로
    const r = btn.getBoundingClientRect(), h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 268)) + 'px';
    pop.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
}
