// js/core/utils.js — 유틸리티 함수 모음 (기존 단일파일 완전 이식)

// ── 보안 정화 (XSS 방지) ─────────────────────────────────────────
export const sanitize = (str) =>
    String(str || '').replace(/[&<>"']/g, m =>
        ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' }[m])
    );

// ── 고유 ID 생성 ──────────────────────────────────────────────────
export const uid = () => Math.random().toString(36).slice(2,10) + Date.now().toString(36);

// ── 숫자 콤마 포맷 ───────────────────────────────────────────────
export const fmt = (n) => Number(n || 0).toLocaleString();

// ── 금액 원 단위 포맷 (화면 표시용) ──────────────────────────────
export function fmtM(n) {
    if (!n) return '₩0원';
    const v = Number(n);
    if (v >= 100000000) return '₩' + (v / 100000000).toFixed(2) + '억원';
    return '₩' + Math.round(v).toLocaleString() + '원';
}

// ── 백만원 단위 포맷 (차트 레이블용) ─────────────────────────────
export function fmtMil(n) {
    if (!n) return '0';
    const v = Number(n);
    if (v >= 100000000) return (v / 100000000).toFixed(1) + '억';
    if (v >= 1000000)   return (v / 1000000).toFixed(1) + '백만';
    if (v >= 10000)     return Math.round(v / 10000) + '만';
    return Math.round(v).toLocaleString();
}

// ── 달성률 계산 ───────────────────────────────────────────────────
export const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

// ── 날짜 → 분기 변환 ─────────────────────────────────────────────
export function quarter(dateStr) {
    if (!dateStr) return 1;
    const m = new Date(dateStr).getMonth(); // 0~11
    if (m <= 2) return 1;
    if (m <= 5) return 2;
    if (m <= 8) return 3;
    return 4;
}

// ── 날짜 정규화 (YYYY.MM.DD → YYYY-MM-DD) ────────────────────────
export const normalizeDate = (d) => d ? d.replace(/\./g, '-') : '';

// ── 환율 가져오기 ────────────────────────────────────────────────
export function getRates() {
    const r = (window._rates?.getCurrentRates?.()) || { rmb: 0, usd: 0 };
    return { rmb: Number(r.rmb) || 0, usd: Number(r.usd) || 0 };
}

// 수금일이 속한 분기의 환율 (날짜 없으면 현재 분기)
export function getRatesFor(dateStr) {
    const r = (window._rates?.getRatesForDate?.(dateStr)) || { rmb: 0, usd: 0 };
    return { rmb: Number(r.rmb) || 0, usd: Number(r.usd) || 0 };
}

// ── 금액 → KRW 환산 ──────────────────────────────────────────────
export function toKRW(amt, cur, dateStr) {
    const { rmb, usd } = dateStr ? getRatesFor(dateStr) : getRates();
    if (cur === 'RMB') return rmb ? Number(amt) * rmb : 0;
    if (cur === 'USD') return usd ? Number(amt) * usd : 0;
    return Number(amt);
}

// ── 다국어 처리 (한/중) ──────────────────────────────────────────
export const tt = (ko, zh) => {
    const lang = document.documentElement.lang || 'ko';
    return lang === 'zh' ? zh : ko;
};

// ── CSV 다운로드 ──────────────────────────────────────────────────
export function downloadCSV(tableId, filename) {
    const table = document.getElementById(tableId);
    if (!table) return;
    let csv = [];
    for (let i = 0; i < table.rows.length; i++) {
        let row = [], cols = table.rows[i].querySelectorAll('td, th');
        for (let j = 0; j < cols.length; j++) {
            if (cols[j].innerText.includes('관리') || cols[j].innerText.includes('수정')) continue;
            row.push('"' + cols[j].innerText.replace(/"/g, '""').replace(/\n/g, ' ') + '"');
        }
        csv.push(row.join(','));
    }
    const blob = new Blob(['\uFEFF' + csv.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename + '.csv'; a.click();
}

// ── 이월: 이전 연도에 시작했지만 끝나지 않은 건 (저장된 연도는 바꾸지 않고 다음 해 화면에도 표시) ──
// 계약 = 완료·취소 제외 / 상담 = 보관·계약보류·계약불가 제외
export function isCarried(r, y) {
    if (!(r.year < y)) return false;
    if (r.recordType === 'consult') return !r.archived && !['계약보류', '계약불가'].includes(r.consultStatus || r.contracted);
    return r.stage !== '완료' && r.status !== '완료' && r.status !== '취소';
}
export const isInYear = (r, y) => r.year === y || isCarried(r, y);
export const carriedBadge = (r, y) => isCarried(r, y) ? ` <span class="badge badge-amber" title="${r.year}년 시작, 미완료">이월 ${r.year}</span>` : '';

// ── isRowVisibleInYear (연도별 레코드 표시 여부) ──────────────────
export function isRowVisibleInYear(r, y) {
    if (y < r.year) return false;
    if (r.year == y) return true;
    const ys = String(y);
    if (r.duedate && r.duedate >= ys + '-01-01') return true;
    if ((r.billingDates || []).some(d => d && d.startsWith(ys))) return true;
    if ((r.billingDates || []).some(d => d && d > ys + '-01-01')) return true;
    const total = Number(r.amount || 0);
    const billed = (r.billing || []).reduce((s, v) => s + Number(v || 0), 0);
    const nc = r.status !== '완료' && r.status !== '취소' && r.contracted !== '완료취소';
    if (total - billed > 0 && nc && r.duedate && r.duedate >= ys + '-01-01') return true;
    if ((r.status === '완료' || r.stage === '완료' || r.contracted === '계약완료') && r.renewcycle) {
        if (parseInt(r.renewcycle)) return true;
    }
    return false;
}

// ── 입금 확인된 차수인지 (수입 실적 공통 기준: 입금 체크 + 날짜가 오늘 이하) ──
export function isPaid(r, i) {
    const d = (r.billingDates || [])[i] || '';
    return (r.billingPaid || [])[i] === true && (!d || d <= new Date().toLocaleDateString('sv-SE'));
}

// ── 결산표: y년에 입금된 금액(원화). 계약 연도·완료 여부와 관계없이 입금일의 연도로 셈 ──
export function paidInYear(r, y) {
    return (r.billing || []).reduce((s, v, i) => {
        const d = (r.billingDates || [])[i] || '';
        return Number(v) && isPaid(r, i) && d.slice(0, 4) === String(y) ? s + toKRW(Number(v), (r.billingCurrencies || [])[i] || 'KRW', d) : s;
    }, 0);
}
// 결산표 표시 대상 = 그해 계약 + 이월 계약 + 그해 입금이 있는 계약(완료 포함)
export const isSettledInYear = (r, y) => isInYear(r, y) || paidInYear(r, y) !== 0;

// ── 대납 차수 가리기: 고객 대신 받아 그대로 내보내는 돈(심사비 등)은 수입·잔액 계산에서 뺌 ──
// 원래 금액은 billingRaw에 보관하고, 화면 계산이 쓰는 billing에서는 대납 차수를 0으로 둠
export function maskPass(r) {
    r.billingRaw = (r.billingRaw || r.billing || []).slice();
    r.billingPass = r.billingPass || [];
    r.billing = r.billingRaw.map((v, i) => r.billingPass[i] === true ? 0 : v);
    return r;
}

// ── 지출 내역 (정산 공통): 고정 3칸 + 기타 행. 금액은 원화 환산값, 지출일 없으면 기준일(계약일) ──
// 종류는 '비용' / '본사정산' 두 가지 (옛 '정산'은 본사정산으로 읽음). 본사정산은 통화(currency)·상태(status) 있음
export function expenseItems(r, baseDate = '') {
    const fixed = [['품목심사비', r.expAudit, r.expAuditDate], ['제품시험비', r.expTest, r.expTestDate], ['출장비', r.expTrip, r.expTripDate]]
        .map(([label, amt, d]) => ({ label, kind: '비용', amount: Number(amt || 0), date: d || baseDate, undated: !d }));
    const extra = (r.expExtra || []).map(x => {
        const hq = x.kind === '본사정산' || x.kind === '정산';
        return { label: x.label || (hq ? '본사 정산' : '기타'), kind: hq ? '본사정산' : '비용',
                 amount: toKRW(Number(x.amount || 0), x.currency || 'KRW', x.date || baseDate),
                 date: x.date || baseDate, undated: !x.date, status: x.status || '' };
    });
    // 대납으로 받은 돈은 수입에서 빠지므로, 같은 금액을 지출에서 덜어 실수익이 맞게 함 (입금 확인된 차수만)
    const pass = (r.billingRaw || []).map((v, i) => {
        if ((r.billingPass || [])[i] !== true || !isPaid(r, i)) return { amount: 0 };
        const d = (r.billingDates || [])[i] || '';
        return { label: '대납 수령', kind: '비용', amount: -toKRW(Number(v || 0), (r.billingCurrencies || [])[i] || 'KRW', d), date: d || baseDate, undated: !d };
    });
    return [...fixed, ...extra, ...pass].filter(e => e.amount);
}

// ── 실 수익 (공통 기준): 입금 확인 수입 − 지출. y년 날짜이면서 오늘까지인 것만 ──
export function profitOf(rows, y) {
    const today = new Date().toLocaleDateString('sv-SE');
    const inY = d => !!d && d <= today && d.slice(0, 4) === String(y);
    let income = 0, expense = 0;
    rows.filter(r => r.recordType === 'contract').forEach(r => {
        (r.billing || []).forEach((v, i) => {
            const d = (r.billingDates || [])[i] || '';
            if (Number(v) && isPaid(r, i) && inY(d)) income += toKRW(Number(v), (r.billingCurrencies || [])[i] || 'KRW', d);
        });
        expenseItems(r, r.startdate || r.contractdate || '').forEach(e => { if (inY(e.date)) expense += e.amount; });
    });
    return { income, expense, profit: income - expense };
}

// ── getBilledActual (팀별 분기 수입 실적 계산) ────────────────────
export function getBilledActual(teamRows, y) {
    const qs = { q1:0, q2:0, q3:0, q4:0 };
    const qsRMB = { q1:0, q2:0, q3:0, q4:0 };
    const qsUSD = { q1:0, q2:0, q3:0, q4:0 };

    teamRows.filter(r => r.recordType !== 'consult' && isRowVisibleInYear(r, y))
        .forEach(r => {
            (r.billing || []).forEach((amt, i) => {
                if (!amt || !isPaid(r, i)) return;   // 입금 확인된 차수만 실적
                const cur = (r.billingCurrencies || [])[i] || 'KRW';
                const ds = (r.billingDates || [])[i];
                const krw = toKRW(Number(amt), cur, ds);
                let qn = 'q1';
                if (ds) {
                    if (new Date(ds).getFullYear() !== y) return;
                    const m = new Date(ds).getMonth();
                    qn = m <= 2 ? 'q1' : m <= 5 ? 'q2' : m <= 8 ? 'q3' : 'q4';
                } else if (r.year === y) {
                    qn = 'q1';
                }
                qs[qn] += krw;
                if (cur === 'RMB') qsRMB[qn] += Number(amt);
                if (cur === 'USD') qsUSD[qn] += Number(amt);
            });
        });

    return { qs, qsRMB, qsUSD };
}

// ── window 전역 등록 (HTML 인라인 호환) ──────────────────────────
window.downloadCSV = downloadCSV;
