// js/app.js — 로그인, 네비게이션, 설정, 권한 관리

import { setCurrentUser, setCurrentYear, setCurrentView, getCurrentYear, getCurrentUser,
         loadFromSupabase, saveState, getState, ensureRevYear } from './core/store.js';
import { initSb, authSignIn, authSignOut, authGetSession, authVerifyPassword,
         authChangePassword, loadMyAccount } from './core/api.js';
import { tt } from './core/utils.js';
import * as rates from './core/rates.js';
import * as staffMod from './core/staff.js';   // 구성원 명단 (staff 테이블)
import { showDataChecks } from './components/check-modal.js';   // 담당자 데이터 확인 팝업
import { startNotifyPanel, stopNotifyPanel } from './components/notify-panel.js';   // 우측 알림 패널
import { showHandover } from './components/handover-modal.js';   // 퇴사·전출자 업무 이관 팝업 (지윤규)
import { yearPicker } from './components/year-picker.js';   // 연도 선택 팝업
window._rates = rates;   // utils.getRates()가 참조

// 날짜 입력 연도 4자리 제한: max 미지정 시 크롬이 6자리 연도를 허용하므로, 포커스 시 max를 지정 (동적 생성 칸 포함)
document.addEventListener('focusin', e => {
    const el = e.target;
    if (el.type === 'date' && !el.max) el.max = '9999-12-31';
});

const SUPER_ADMIN  = '지윤규';
const ADMIN_USERS  = ['지윤규','엄태호','유재용'];
const REP_USER     = '대표이사';
const EXECS        = ['대표이사', '지윤규']; // 전체 금액 열람 가능 권한자

// 팀별 구성원 명단은 js/core/staff.js(Supabase staff 테이블)에서 관리

const QUAL_MASTER = {
    '지윤규': [
        {name:'내부감사원',date:'2022-03-02',edu:null,org:'CIRS Group Korea',remark:'전사 공통'},
        {name:'화장품 책임판매관리자 / 화장품 제조판매업 등록필증',date:'2019-10-23',edu:{cycle:'매년',note:'보수교육 필수'},org:'식품의약품안전처',remark:'제품환경인증팀 업무'},
    ],
    '엄태호': [
        {name:'내부감사원',date:'2023-04-30',edu:null,org:'CIRS Group Korea',remark:'전사 공통'},
        {name:'의료기기품질책임자 / 의료기기 수입업 허가증',date:'2023-04-17',edu:{cycle:'매년',note:'보수교육 1회/년'},org:'식품의약품안전처',remark:'의료기기팀 업무'},
    ],
    '차상호': [
        {name:'수입업신고증 (의약외품 제조·수입 관리자)',date:'2023-09-05',edu:null,org:'식품의약품안전처',remark:'의료기기팀 업무'},
    ],
};

// ── 팀 판별 헬퍼 ─────────────────────────────────────────────────
function getUserTeam(user) {
    const staffTeam = staffMod.teamOf(user);                       // staff 테이블 기준 (비재직자 포함)
    if (staffTeam)                                                 return staffTeam;
    if (user === REP_USER)                                         return '열람전용'; // 대표이사: 전팀 열람 가능, 수정 불가
    return '관리자'; // 지윤규
}

// ── 사이드바 네비게이션 항목 팀별 표시/숨김 ──────────────────────
function applyNavVisibility(user) {
    const team   = getUserTeam(user);
    const showMed  = team === '관리자' || team === '열람전용' || team === '의료기기팀';
    const showCert = team === '관리자' || team === '열람전용' || team === '제품환경인증팀';

    ['nav-label-med','nav-item-medC','nav-item-medCons','nav-item-medDone'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = showMed ? '' : 'none';
    });
    ['nav-label-cert','nav-item-certC','nav-item-certCons','nav-item-certDone'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = showCert ? '' : 'none';
    });
    // 지윤규 전용: 3년 전략기획 및 보고서 생성 메뉴
    const isAdmin = user === SUPER_ADMIN;
    ['nav-item-strategy', 'nav-item-report'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = isAdmin ? '' : 'none';
    });
}

// ── 대표이사: 현재 화면의 추가/수정 버튼 숨김 ─────────────────────
function applyRepRestrictions(viewName) {
    if (getCurrentUser() !== REP_USER) return;
    const target = document.getElementById(`view-${viewName}`);
    if (!target) return;
    // section-head 내 버튼(추가/수정 등) 모두 숨김
    target.querySelectorAll('.section-head button').forEach(btn => {
        btn.style.display = 'none';
    });
}

// ── 자동 로그아웃 (설정 시간 비활동 시 경고 → 로그아웃) ─────────────
// 시간은 ⚙ 설정 창에서 사용자별로 선택 (브라우저 localStorage에 저장)
const IDLE_DEFAULT_MIN = 20;                        // 기본 20분
const IDLE_ALLOWED_MIN = [10, 20, 30, 60, 120, 0];  // 0 = 사용 안 함
const WARN_BEFORE      = 2 * 60 * 1000;             // 로그아웃 2분 전 경고
const _idleKey = () => `cirs_idle_min_${getCurrentUser() || ''}`;

// 현재 사용자의 자동 로그아웃 시간(분) 조회 — 저장값이 없거나 잘못되면 기본 20분
function getIdleMinutes() {
    try {
        const v = localStorage.getItem(_idleKey());
        if (v !== null && IDLE_ALLOWED_MIN.includes(Number(v))) return Number(v);
    } catch (e) { /* 저장소 접근 불가 시 기본값 */ }
    return IDLE_DEFAULT_MIN;
}

// 설정 창 드롭다운에서 호출 — 저장 후 타이머 즉시 재시작
export function setIdleTimeout(min) {
    const m = Number(min);
    if (!IDLE_ALLOWED_MIN.includes(m)) return;
    try { localStorage.setItem(_idleKey(), String(m)); } catch (e) { /* 무시 */ }
    const msg = document.getElementById('idle-timeout-msg');
    if (msg) msg.textContent = m === 0 ? '⚠ 자동 로그아웃 해제됨 (자리 비울 때 직접 로그아웃하세요)' : `✅ ${m}분으로 적용됨`;
    resetAutoLogout();
}

// 설정 창 드롭다운 값을 현재 사용자 설정과 동기화
function _syncIdleSelect() {
    const sel = document.getElementById('idle-timeout-sel');
    if (sel) sel.value = String(getIdleMinutes());
    const msg = document.getElementById('idle-timeout-msg');
    if (msg) msg.textContent = '';
}

let _idleWarnTimer        = null;
let _idleLogoutTimer      = null;
let _idleCountdownIv      = null;
let _idleWarningVisible   = false;

// 경고 모달 DOM 생성 (최초 1회)
function _createIdleModal() {
    if (document.getElementById('idle-warning-overlay')) return;
    const el = document.createElement('div');
    el.id = 'idle-warning-overlay';
    el.style.cssText = 'display:none;position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);align-items:center;justify-content:center';
    el.innerHTML = `
        <div style="background:#fff;border-radius:16px;padding:36px 32px;max-width:380px;width:90%;text-align:center;box-shadow:0 8px 40px rgba(0,0,0,.3)">
            <div style="font-size:40px;margin-bottom:10px">⏱️</div>
            <h3 style="margin:0 0 8px;font-size:18px;color:#1F3864">자동 로그아웃 예정</h3>
            <p style="margin:0 0 4px;font-size:14px;color:#555">장시간 활동이 없어 곧 로그아웃됩니다.</p>
            <div id="idle-countdown" style="font-size:32px;font-weight:700;color:#C00000;margin:16px 0">2:00</div>
            <button onclick="window.resetAutoLogout()"
                style="background:#1F3864;color:#fff;border:none;border-radius:8px;padding:11px 0;font-size:15px;font-weight:600;cursor:pointer;width:100%">
                계속 사용하기
            </button>
        </div>`;
    document.body.appendChild(el);
}

function _showIdleWarning() {
    _idleWarningVisible = true;
    const overlay = document.getElementById('idle-warning-overlay');
    if (overlay) overlay.style.display = 'flex';

    let remaining = WARN_BEFORE;
    clearInterval(_idleCountdownIv);

    const tick = () => {
        remaining -= 1000;
        const el = document.getElementById('idle-countdown');
        if (el) {
            const m = Math.floor(remaining / 60000);
            const s = Math.floor((remaining % 60000) / 1000);
            el.textContent = `${m}:${String(s).padStart(2, '0')}`;
        }
        if (remaining <= 0) clearInterval(_idleCountdownIv);
    };
    tick(); // 즉시 표시
    _idleCountdownIv = setInterval(tick, 1000);
}

function _hideIdleWarning() {
    _idleWarningVisible = false;
    const overlay = document.getElementById('idle-warning-overlay');
    if (overlay) overlay.style.display = 'none';
    clearInterval(_idleCountdownIv);
}

function _startIdleTimers() {
    clearTimeout(_idleWarnTimer);
    clearTimeout(_idleLogoutTimer);
    const min = getIdleMinutes();
    if (min === 0) return; // 사용 안 함 → 타이머 미설정
    const IDLE_TIMEOUT = min * 60 * 1000;
    // (설정 시간 - 2분) 후 경고 표시
    _idleWarnTimer = setTimeout(_showIdleWarning, IDLE_TIMEOUT - WARN_BEFORE);
    // 설정 시간 경과 후 자동 로그아웃
    _idleLogoutTimer = setTimeout(() => {
        _hideIdleWarning();
        doLogout();
        alert('⏱️ 장시간 비활동으로 자동 로그아웃되었습니다.');
    }, IDLE_TIMEOUT);
}

export function resetAutoLogout() {
    if (!getCurrentUser()) return; // 로그아웃 상태 무시
    _hideIdleWarning();
    _startIdleTimers();
}

function initAutoLogout() {
    _createIdleModal();
    ['mousemove', 'click', 'keydown', 'touchstart', 'scroll'].forEach(evt => {
        document.addEventListener(evt, resetAutoLogout, { passive: true });
    });
    _syncIdleSelect(); // 로그인 사용자 설정값을 설정 창에 반영
    _startIdleTimers();
}

function stopAutoLogout() {
    clearTimeout(_idleWarnTimer);
    clearTimeout(_idleLogoutTimer);
    clearInterval(_idleCountdownIv);
    _hideIdleWarning();
    ['mousemove', 'click', 'keydown', 'touchstart', 'scroll'].forEach(evt => {
        document.removeEventListener(evt, resetAutoLogout);
    });
}

// ── 로그인 (Supabase Auth: 이메일 + 비밀번호) ─────────────────────
let _uid = null;   // 현재 로그인한 Auth 사용자 id (다른 탭에서 계정이 바뀌면 감지해 새로고침)

export async function doLogin() {
    const email = document.getElementById('loginEmail')?.value?.trim();
    const pw    = document.getElementById('loginPw')?.value;
    const err   = document.getElementById('loginErr');

    if (!email || !pw) {
        if (err) err.textContent = '이메일과 비밀번호를 입력해주세요.';
        return;
    }
    initSb();
    try { await authSignIn(email, pw); }
    catch (_) { if (err) err.textContent = '이메일 또는 비밀번호가 일치하지 않습니다.'; return; }
    if (err) err.textContent = '';
    try { localStorage.setItem('cirs_login_email', email); } catch (_) {}   // 다음 접속 시 이메일 자동 입력 (비밀번호는 저장 안 함)
    if (await _afterAuth(err)) { window.showTaskAlert?.(); window.showDataAlert?.(); }   // 로그인 직후 1회: 업무지시서 팝업, 계약일 누락·갱신 대상 팝업
}

// 마지막 로그인 이메일 자동 입력
try {
    const _em = localStorage.getItem('cirs_login_email');
    const _el = document.getElementById('loginEmail');
    if (_em && _el && !_el.value) _el.value = _em;
} catch (_) {}

// 로그인 직후·새로고침 복원 공통: 계정 확인 → (첫 로그인이면 비번 변경) → 앱 진입
async function _afterAuth(err) {
    let acc = null;
    try { acc = await loadMyAccount(); } catch (_) {}
    if (!acc) {
        await authSignOut();
        if (err) err.textContent = '업무시스템 사용 권한이 없는 계정입니다. 관리자에게 문의하세요.';
        return false;
    }
    // 비재직 구성원(본사 전출·휴직·퇴사 등) 로그인 차단
    try { await staffMod.ready; } catch (_) {}
    if (!staffMod.isActive(acc.name)) {
        await authSignOut();
        if (err) err.textContent = `사용이 중지된 계정입니다 (${staffMod.statusOf(acc.name)}). 관리자에게 문의하세요.`;
        return false;
    }
    if (!acc.pw_changed) await _forcePwChange();   // 임시 비밀번호는 첫 로그인 때 반드시 변경
    const session = await authGetSession();
    _uid = session?.user?.id || null;
    await _enterApp(acc.name);
    return true;
}

// 첫 로그인 비밀번호 변경 (변경 전에는 앱에 진입할 수 없음 — 닫기 버튼 없음)
function _forcePwChange() {
    return new Promise(resolve => {
        let el = document.getElementById('pw-force-overlay');
        if (!el) {
            el = document.createElement('div');
            el.id = 'pw-force-overlay';
            el.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center';
            el.innerHTML = `
                <div style="background:#fff;border-radius:16px;padding:32px;max-width:380px;width:90%">
                    <h3 style="margin:0 0 6px;font-size:18px;color:#1F3864">비밀번호 변경</h3>
                    <p style="margin:0 0 16px;font-size:13px;color:#555;line-height:1.5">처음 로그인하셨습니다. 임시 비밀번호를 새 비밀번호로 바꾸어야 사용할 수 있습니다.</p>
                    <input class="login-input" type="password" id="pwf-cur"  placeholder="현재(임시) 비밀번호" autocomplete="current-password">
                    <input class="login-input" type="password" id="pwf-new"  placeholder="새 비밀번호 (6자 이상)" autocomplete="new-password">
                    <input class="login-input" type="password" id="pwf-conf" placeholder="새 비밀번호 확인" autocomplete="new-password">
                    <button class="login-btn" id="pwf-btn">변경하고 시작하기</button>
                    <div class="login-err" id="pwf-msg"></div>
                </div>`;
            document.body.appendChild(el);
        }
        el.style.display = 'flex';
        const msg = document.getElementById('pwf-msg');
        document.getElementById('pwf-btn').onclick = async () => {
            const cur  = document.getElementById('pwf-cur').value;
            const nw   = document.getElementById('pwf-new').value;
            const conf = document.getElementById('pwf-conf').value;
            if (!(await authVerifyPassword(cur))) { msg.textContent = '현재(임시) 비밀번호가 틀립니다.'; return; }
            if (!nw || nw.length < 6)             { msg.textContent = '새 비밀번호는 6자 이상 입력하세요.'; return; }
            if (nw === cur)                        { msg.textContent = '임시 비밀번호와 다른 비밀번호를 입력하세요.'; return; }
            if (nw !== conf)                       { msg.textContent = '새 비밀번호가 일치하지 않습니다.'; return; }
            try { await authChangePassword(nw); }
            catch (e) { msg.textContent = '변경 실패: ' + (e?.message || e); return; }
            ['pwf-cur', 'pwf-new', 'pwf-conf'].forEach(id => { document.getElementById(id).value = ''; });
            msg.textContent = '';
            el.style.display = 'none';
            resolve();
        };
    });
}

// 새로고침 시 로그인 유지: Supabase 세션이 브라우저에 남아 있으면 로그인 화면 없이 복원
async function restoreSession() {
    const screen = document.getElementById('loginScreen');
    const client = initSb();
    if (client && !client._cirsAuthWatch) {
        client._cirsAuthWatch = true;
        client.auth.onAuthStateChange((ev, s) => {
            if (!_uid) return;
            if (ev === 'SIGNED_OUT' || (s?.user && s.user.id !== _uid)) location.reload();  // 로그아웃·다른 계정 전환
        });
    }
    if (screen) screen.style.visibility = 'hidden';   // 복원 확인 동안 로그인 화면 깜빡임 방지
    try {
        const session = await authGetSession();
        if (session) await _afterAuth(document.getElementById('loginErr'));
    } catch (e) { console.warn('세션 복원 실패:', e); }
    finally { if (screen) screen.style.visibility = ''; }
}

// 앱 진입 (기존 로그인 성공 이후 처리 그대로)
async function _enterApp(user) {
    setCurrentUser(user);

    document.getElementById('loginScreen').style.display  = 'none';
    document.getElementById('appShell').style.display     = 'flex';
    const sb = document.getElementById('sidebarUser');
    if (sb) sb.textContent = user + ' 님 환영합니다';

    // 연도 셀렉트 초기화 (사이드바 + 보고서 모달)
    const curY = new Date().getFullYear();
    ['yearSelect', 'rep-year'].forEach(id => {
        const sel = document.getElementById(id);
        if (sel && !sel.options.length) {
            const top = id === 'yearSelect' ? 2050 : curY + 2;   // 사이드바는 2050년까지
            for (let i = top; i >= 2020; i--) {
                const o = document.createElement('option');
                o.value = i; o.textContent = i + '년';
                if (i === curY) o.selected = true;
                sel.appendChild(o);
            }
        }
    });
    yearPicker('yearSelect');   // 사이드바 연도: 격자 팝업으로 선택

    // 분기별 환율 로드 (Supabase 공유)
    await rates.loadRates();
    await migrateLocalRate();
    renderRateBox();

    const ok = await loadFromSupabase();
    if (!ok) console.warn('Supabase 연결 실패 — 로컬 모드로 진행');

    // qualData 동기화
    window._store?.syncQualData?.(QUAL_MASTER);

    // 팀별 사이드바 표시 제어
    applyNavVisibility(user);

    // 자동 로그아웃 타이머 시작
    initAutoLogout();

    nav('dashboard');
    window.updateTaskBadge?.();   // 업무지시서 처리 대기 배지
    showDataChecks(user);         // 담당 품목 데이터 확인 팝업 (대기하지 않음)
    startNotifyPanel(user);       // 우측 알림 패널·🔔 배지 (대기하지 않음)
    showHandover(user);           // 퇴사·전출자 남은 업무 이관 팝업 (지윤규만, 대기하지 않음)
}

export async function doLogout() {
    stopAutoLogout(); // 타이머 및 이벤트 리스너 정리
    window.closeTaskAlert?.();   // 열려 있는 업무지시서 팝업 정리
    stopNotifyPanel();           // 알림 패널·실시간 구독 정리
    _uid = null;
    try { await authSignOut(); } catch (_) {}
    getState().tasks = [];   // 다음 사용자에게 이전 사용자의 지시서가 남지 않도록
    setCurrentUser('');
    document.getElementById('appShell').style.display  = 'none';
    document.getElementById('loginScreen').style.display = 'flex';
    document.getElementById('loginPw').value = '';
}

// ── 연도 변경 ────────────────────────────────────────────────────
export function changeYear() {
    const y = parseInt(document.getElementById('yearSelect')?.value);
    setCurrentYear(y);
    ensureRevYear(y);
    // window._currentView를 우선 사용 (nav()에서 확실히 세팅됨)
    const v = window._currentView || getCurrentView?.() || 'dashboard';
    renderView(v);
}

// 연도 선택 ◀▶ 버튼: 1년씩 이동 ('전체' 상태면 사이드바 연도에서 시작), 범위 밖이면 무시
export function shiftYearSel(id, d) {
    const sel = document.getElementById(id);
    const v = parseInt(sel?.value);
    const next = String(isNaN(v) ? getCurrentYear() : v + d);
    if (!sel || ![...sel.options].some(o => o.value === next)) return;
    sel.value = next;
    sel.dispatchEvent(new Event('change'));
}

// ══════════════════════════════════════════════════════════════
// ── 분기별 환율 관리 ───────────────────────────────────────────
// ══════════════════════════════════════════════════════════════

// 기존 localStorage 환율 → 현재 분기로 1회 이관 (해당 분기가 비어 있을 때만)
async function migrateLocalRate() {
    const r = Number(localStorage.getItem('cirs_rmb_rate') || 0);
    const u = Number(localStorage.getItem('cirs_usd_rate') || 0);
    if (!r && !u) return;
    const y = new Date().getFullYear(), q = rates.quarterOf(null);
    const cur = rates.getQuarterRates(y, q);
    if (cur.rmb || cur.usd) return;                    // 이미 값이 있으면 건너뜀
    if (!rates.canEditRate(getCurrentUser())) return;  // 권한자만 이관
    await rates.saveRate(y, q, r, u, getCurrentUser());
}

// 상단 바 표시 갱신
export function renderRateBox() {
    const y = new Date().getFullYear(), q = rates.quarterOf(null);
    const cur = rates.getCurrentRates();
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    set('rateBoxQuarter', `${y} ${q}Q`);
    set('rateBoxRmb', cur.rmb ? Number(cur.rmb).toLocaleString() : '미설정');
    set('rateBoxUsd', cur.usd ? Number(cur.usd).toLocaleString() : '미설정');
}

export function openRateModal() {
    const sel = document.getElementById('rate-year');
    if (sel && !sel.options.length) {
        const now = new Date().getFullYear();
        for (let y = now + 1; y >= now - 4; y--) sel.add(new Option(`${y}년`, y));
    }
    if (sel) sel.value = getCurrentYear();
    const editable = rates.canEditRate(getCurrentUser());
    const msg = document.getElementById('rate-perm-msg');
    if (msg) msg.textContent = editable ? '' : '열람 전용 (수정 권한 없음)';
    const btn = document.getElementById('rate-save-btn');
    if (btn) btn.style.display = editable ? '' : 'none';
    renderRateRows();
    document.getElementById('modal-rate')?.classList.add('open');
}

export function renderRateRows() {
    const y = Number(document.getElementById('rate-year')?.value || getCurrentYear());
    const tbody = document.querySelector('#rateTable tbody');
    if (!tbody) return;
    const editable = rates.canEditRate(getCurrentUser());
    const ro = editable ? '' : 'disabled';
    tbody.innerHTML = [1,2,3,4].map(q => {
        const r = rates.getQuarterRates(y, q);
        const when = r.updatedAt ? String(r.updatedAt).slice(0,10) : '';
        const meta = r.updatedBy ? `${when} ${r.updatedBy}` : '-';
        return `<tr>
            <td style="font-weight:700">${q}Q</td>
            <td><input class="form-input" type="number" id="rate-rmb-${q}" value="${r.rmb || ''}" placeholder="0" ${ro}></td>
            <td><input class="form-input" type="number" id="rate-usd-${q}" value="${r.usd || ''}" placeholder="0" ${ro}></td>
            <td style="font-size:11px;color:var(--text3)">${meta}</td>
        </tr>`;
    }).join('');
}

export async function saveRateRows() {
    const user = getCurrentUser();
    if (!rates.canEditRate(user)) { alert('환율 수정 권한이 없습니다.'); return; }
    const y = Number(document.getElementById('rate-year')?.value || getCurrentYear());
    for (const q of [1,2,3,4]) {
        const rmb = Number(document.getElementById(`rate-rmb-${q}`)?.value || 0);
        const usd = Number(document.getElementById(`rate-usd-${q}`)?.value || 0);
        const prev = rates.getQuarterRates(y, q);
        if (rmb === prev.rmb && usd === prev.usd) continue;   // 변경분만 저장
        const res = await rates.saveRate(y, q, rmb, usd, user);
        if (!res.ok) { alert(`${y}년 ${q}Q 저장 실패: ${res.msg}`); return; }
    }
    renderRateRows();
    renderRateBox();
    alert('환율이 저장되었습니다.');
    renderView(window._currentView || 'dashboard');
}

// ── 비밀번호 변경 ─────────────────────────────────────────────────
export async function changePw() {
    const cur  = document.getElementById('pw-current')?.value;
    const nw   = document.getElementById('pw-new')?.value;
    const conf = document.getElementById('pw-confirm')?.value;
    const msg  = document.getElementById('pw-msg');

    if (!(await authVerifyPassword(cur))) { if (msg) msg.textContent = '현재 비밀번호가 틀립니다.'; return; }
    if (!nw || nw.length < 6) { if (msg) msg.textContent = '6자 이상 입력하세요.'; return; }
    if (nw !== conf) { if (msg) msg.textContent = '새 비밀번호가 일치하지 않습니다.'; return; }

    try { await authChangePassword(nw); }
    catch (e) { if (msg) msg.textContent = '변경 실패: ' + (e?.message || e); return; }
    if (msg) { msg.style.color = 'var(--success)'; msg.textContent = '✅ 변경되었습니다.'; }
    setTimeout(() => window.closeModal?.('settings'), 1200);
}

// ── 데이터 내보내기 ───────────────────────────────────────────────
export function exportData() {
    const state = getState();
    const blob = new Blob(
        [JSON.stringify({ exportDate: new Date().toISOString(), ...state }, null, 2)],
        { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a   = document.createElement('a');
    a.href = url; a.download = 'cirs_backup.json'; a.click();
}

// ── 언어 전환 ─────────────────────────────────────────────────────
export function toggleLang() {
    const html = document.documentElement;
    const isKo = html.lang !== 'zh';
    html.lang = isKo ? 'zh' : 'ko';
    document.querySelectorAll('[data-ko]').forEach(el => {
        el.textContent = isKo ? el.dataset.zh : el.dataset.ko;
    });
}

// ── 네비게이션 ────────────────────────────────────────────────────
export function nav(viewName, element = null) {
    window._currentView = viewName;
    setCurrentView?.(viewName);

    document.querySelectorAll('.view').forEach(el => {
        el.classList.remove('active');
        el.style.display = 'none';
    });
    const target = document.getElementById(`view-${viewName}`);
    if (target) { target.style.display = 'block'; target.classList.add('active'); }

    if (element) {
        document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
        element.classList.add('active');
    }

    const titles = {
        dashboard:'전체 현황', orgchart:'조직도', revenue:'수입계획 및 실적',
        medContract:'의료기기팀 · 계약업체', medConsult:'의료기기팀 · 상담',
        medDone:'의료기기팀 · 완료대장',
        certContract:'제품환경인증팀 · 계약업체', certConsult:'제품환경인증팀 · 상담',
        certDone:'제품환경인증팀 · 완료대장',
        strategy:'3년 전략기획 (2027~2029)', kpi:'KPI 현황', tasks:'업무지시서',
        monthlyReport:'월간 실적보고', mySchedule:'내 일정',
    };
    const tb = document.getElementById('topbarTitle');
    if (tb) tb.textContent = titles[viewName] || viewName;

    const rateBox = document.getElementById('rateInputBox');
    if (rateBox) rateBox.style.display = 'flex';

    renderView(viewName);

    // 대표이사: 추가/수정 버튼 숨김 (렌더링 이후 적용)
    applyRepRestrictions(viewName);

    // 검색 필터 적용 (렌더링 이후)
    applySearchFilter(viewName);
}

export function renderView(v) {
    if (v === 'dashboard'    && window.renderDashboard)    window.renderDashboard();
    if (v === 'revenue'      && window.renderRevenue)      window.renderRevenue();
    if (v === 'medContract'  && window.renderMedContract)  window.renderMedContract();
    if (v === 'medConsult'   && window.renderMedConsult)   window.renderMedConsult();
    if (v === 'medDone'      && window.renderMedDone)      window.renderMedDone();
    if (v === 'certContract' && window.renderCertContract) window.renderCertContract();
    if (v === 'certConsult'  && window.renderCertConsult)  window.renderCertConsult();
    if (v === 'certDone'     && window.renderCertDone)     window.renderCertDone();
    if (v === 'strategy'     && window.renderStrategy)     window.renderStrategy();  // 3년 전략기획 뷰
    if (v === 'kpi'          && window.renderKpi)          window.renderKpi();
    if (v === 'tasks'        && window.renderTasks)        window.renderTasks();
    if (v === 'orgchart')                                   staffMod.renderOrgChart();  // 조직도 (staff 테이블)
    if (v === 'monthlyReport' && window.renderMonthlyReport) window.renderMonthlyReport(); // 월간 실적보고
    if (v === 'mySchedule'   && window.renderMySchedule)   window.renderMySchedule();   // 내 일정 (단계 흐름·기한 목록)
}

// ── 검색 필터: 현재 뷰 테이블 행 필터링 ──────────────────────────
window._searchFilter = '';

function applySearchFilter(viewName) {
    const q      = (window._searchFilter || '').trim().toLowerCase();
    const view   = document.getElementById(`view-${viewName}`);
    if (!view) return;

    // 배너 생성 (없으면)
    let banner = document.getElementById('searchFilterBanner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'searchFilterBanner';
        banner.style.cssText = 'display:none;align-items:center;gap:10px;padding:8px 14px;margin-bottom:12px;background:var(--surface);border:1px solid var(--accent);border-radius:8px;font-size:13px;';
        document.getElementById('mainContent')?.prepend(banner);
    }

    if (!q) {
        banner.style.display = 'none';
        view.querySelectorAll('tbody tr').forEach(tr => tr.style.display = '');
        return;
    }

    // 배너 표시
    banner.style.display = 'flex';
    banner.innerHTML = `<span style="color:var(--accent)">🔍 검색 필터:</span>
        <strong style="color:var(--text1)">${window._searchFilter}</strong>
        <button class="btn btn-sm" onclick="clearSearchFilter()" style="margin-left:6px;border-color:var(--danger);color:var(--danger)">× 전체 보기</button>`;

    // 행 필터링: 모든 td 텍스트에서 검색어 포함 여부
    view.querySelectorAll('tbody tr').forEach(tr => {
        const text = Array.from(tr.querySelectorAll('td')).map(td => td.textContent).join(' ').toLowerCase();
        tr.style.display = text.includes(q) ? '' : 'none';
    });
}

function clearSearchFilter() {
    window._searchFilter = '';
    const banner = document.getElementById('searchFilterBanner');
    if (banner) banner.style.display = 'none';
    const v = window._currentView;
    if (v) {
        window.renderView?.(v);
        document.getElementById(`view-${v}`)?.querySelectorAll('tbody tr').forEach(tr => tr.style.display = '');
    }
}

// ── window 전역 등록 ─────────────────────────────────────────────
window.doLogin          = doLogin;
window._doLogin         = doLogin;
window.doLogout         = doLogout;
window.resetAutoLogout  = resetAutoLogout;
window.setIdleTimeout   = setIdleTimeout;
window.nav              = nav;
window.changeYear       = changeYear;
window.shiftYearSel     = shiftYearSel;
window.openRateModal    = openRateModal;
window.renderRateRows   = renderRateRows;
window.saveRateRows     = saveRateRows;
window.renderRateBox    = renderRateBox;
window.changePw         = changePw;
window._verifyPassword  = authVerifyPassword;   // 자격 관리 등 재확인용
window.exportData       = exportData;
window.toggleLang       = toggleLang;
window.renderView       = renderView;
window.ADMIN_USERS      = ADMIN_USERS;
window.SUPER_ADMIN      = SUPER_ADMIN;
window.REP_USER         = REP_USER;
window.EXECS            = EXECS;          // ['대표이사', '지윤규']
window.getUserTeam      = getUserTeam;    // 팀 판별 헬퍼 (다른 모듈에서 사용)
window.QUAL_MASTER        = QUAL_MASTER;
window.applyNavVisibility = applyNavVisibility;
window.applySearchFilter  = applySearchFilter;
window.clearSearchFilter  = clearSearchFilter;

// 새로고침 시 로그인 유지
restoreSession();
