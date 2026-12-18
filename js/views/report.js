// js/views/report.js — 월보고/분기보고/반기보고 Word 문서 생성

import { getState, getCurrentYear, getCurrentUser } from '../core/store.js';
import { toKRW, isPaid } from '../core/utils.js';

// ── docx 라이브러리 동적 로드 (CDN 지연/차단 대비 자동 재시도) ──────
async function ensureDocx() {
    if (window.docx) return;
    const cdns = [
        'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.js',
        'https://unpkg.com/docx@8.5.0/build/index.js',
    ];
    for (const url of cdns) {
        try {
            await new Promise((res, rej) => {
                if (document.querySelector(`script[src="${url}"]`)) { res(); return; }
                const s = document.createElement('script');
                s.src = url; s.onload = res; s.onerror = rej;
                document.head.appendChild(s);
            });
            if (window.docx) return;
        } catch (_) { /* 다음 CDN 시도 */ }
    }
    throw new Error('docx 라이브러리를 로드할 수 없습니다. 인터넷 연결을 확인해주세요.');
}

// ── 기간 내 날짜 여부 ─────────────────────────────────────────────
function inPeriod(dateStr, year, sm, em) {
    if (!dateStr) return false;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return false;
    const y = d.getFullYear(), m = d.getMonth() + 1;
    return y === year && m >= sm && m <= em;
}

// ── 금액 포맷 (보고서용) ──────────────────────────────────────────
function fmtKRW(n) {
    const v = Math.round(Number(n || 0));
    if (v >= 100000000) return (v / 100000000).toFixed(2) + '억원';
    if (v >= 10000000)  return (v / 10000000).toFixed(1) + '천만원';
    if (v >= 10000)     return Math.round(v / 10000) + '만원';
    return v.toLocaleString() + '원';
}

function pctStr(actual, target) {
    if (!target) return actual > 0 ? '-' : '-';
    return Math.round(actual / target * 100) + '%';
}

function yoyStr(actual, prev) {
    if (!prev) return actual > 0 ? '신규' : '-';
    const change = Math.round((actual - prev) / prev * 100);
    return (change >= 0 ? '▲' : '▼') + Math.abs(change) + '%';
}

// ── 모달 열기 ─────────────────────────────────────────────────────
export function openReportModal() {
    const now = new Date();
    const y   = getCurrentYear();
    const el  = document.getElementById('rep-year');
    if (el) el.value = y;
    const mel = document.getElementById('rep-month');
    if (mel) mel.value = now.getMonth() + 1;
    toggleRepPeriod();
    document.getElementById('modal-report')?.classList.add('open');
}

export function toggleRepPeriod() {
    const type = document.querySelector('input[name="rep-type"]:checked')?.value || 'month';
    const mw = document.getElementById('rep-month-wrap');
    const qw = document.getElementById('rep-quarter-wrap');
    const hw = document.getElementById('rep-half-wrap');
    if (mw) mw.style.display = type === 'month'   ? '' : 'none';
    if (qw) qw.style.display = type === 'quarter' ? '' : 'none';
    if (hw) hw.style.display = type === 'half'    ? '' : 'none';
}

// ── 데이터 수집 ───────────────────────────────────────────────────
function collectData(state, year, sm, em) {
    const allMed  = (state.med  || []).filter(x => x.recordType === 'contract');
    const allCert = (state.cert || []).filter(x => x.recordType === 'contract');

    // 기간 내 수입 실적 (청구 날짜 기준)
    function calcActual(records) {
        let total = 0;
        records.forEach(r => {
            (r.billing || []).forEach((amt, i) => {
                const date = (r.billingDates || [])[i];
                const cur  = (r.billingCurrencies || [])[i] || 'KRW';
                if (isPaid(r, i) && inPeriod(date, year, sm, em)) total += toKRW(Number(amt || 0), cur, date);
            });
        });
        return Math.round(total);
    }

    // 수입 계획 (q1/q2/q3/q4 분기목표 ÷ 3 = 월목표)
    function calcTarget(team) {
        const teamRev = (state.revenue || {})[year]?.[team] || {};
        let total = 0;
        for (let m = sm; m <= em; m++) {
            const qKey = ['q1','q2','q3','q4'][Math.floor((m - 1) / 3)];
            total += Math.round(Number(teamRev[qKey] || 0) / 3);
        }
        return total;
    }

    // 누적 실적 (1월 ~ em월)
    function calcCumActual(records) {
        let total = 0;
        records.forEach(r => {
            (r.billing || []).forEach((amt, i) => {
                const date = (r.billingDates || [])[i];
                const cur  = (r.billingCurrencies || [])[i] || 'KRW';
                if (isPaid(r, i) && inPeriod(date, year, 1, em)) total += toKRW(Number(amt || 0), cur, date);
            });
        });
        return Math.round(total);
    }

    // 누적 계획 (1월 ~ em월)
    function calcCumTarget(team) {
        const teamRev = (state.revenue || {})[year]?.[team] || {};
        let total = 0;
        for (let m = 1; m <= em; m++) {
            const qKey = ['q1','q2','q3','q4'][Math.floor((m - 1) / 3)];
            total += Math.round(Number(teamRev[qKey] || 0) / 3);
        }
        return total;
    }

    // 특정 월의 수입 실적
    function calcMonthActual(records, m) {
        let total = 0;
        records.forEach(r => {
            (r.billing || []).forEach((amt, i) => {
                const date = (r.billingDates || [])[i];
                const cur  = (r.billingCurrencies || [])[i] || 'KRW';
                if (isPaid(r, i) && inPeriod(date, year, m, m)) total += toKRW(Number(amt || 0), cur, date);
            });
        });
        return Math.round(total);
    }

    // 특정 월의 수입 계획 (분기목표 ÷ 3)
    function calcMonthTarget(team, m) {
        const teamRev = (state.revenue || {})[year]?.[team] || {};
        const qKey = ['q1','q2','q3','q4'][Math.floor((m - 1) / 3)];
        return Math.round(Number(teamRev[qKey] || 0) / 3);
    }

    // 월별 누적 데이터 계산 (항상 양 팀 모두 표시)
    function buildMonthlyData() {
        const months = [];
        let cumMedAct = 0, cumCertAct = 0, cumMedTgt = 0, cumCertTgt = 0;
        for (let m = sm; m <= em; m++) {
            const medAct  = calcMonthActual(allMed, m);
            const certAct = calcMonthActual(allCert, m);
            const medTgt  = calcMonthTarget('med', m);
            const certTgt = calcMonthTarget('cert', m);
            cumMedAct  += medAct;  cumCertAct += certAct;
            cumMedTgt  += medTgt;  cumCertTgt += certTgt;
            months.push({
                month: m,
                medActual: medAct,    certActual: certAct,
                medTarget: medTgt,    certTarget: certTgt,
                cumMedActual: cumMedAct, cumCertActual: cumCertAct,
                cumMedTarget: cumMedTgt, cumCertTarget: cumCertTgt,
                cumTotal: cumMedAct + cumCertAct,
                cumTotalTarget: cumMedTgt + cumCertTgt,
            });
        }
        return months;
    }

    // 전년 동기 실적
    function calcPrev(records) {
        let total = 0;
        records.forEach(r => {
            (r.billing || []).forEach((amt, i) => {
                const date = (r.billingDates || [])[i];
                const cur  = (r.billingCurrencies || [])[i] || 'KRW';
                if (isPaid(r, i) && inPeriod(date, year - 1, sm, em)) total += toKRW(Number(amt || 0), cur, date);
            });
        });
        return Math.round(total);
    }

    // 계약 현황
    function contractStats(records) {
        const active   = records.filter(x => x.status !== '완료' && x.status !== '취소');
        const newOnes  = records.filter(x => inPeriod(x.startdate, year, sm, em));
        const doneAll  = records.filter(x => x.status === '완료');
        const activeKRW = active.reduce((s, x) => s + toKRW(Number(x.amount || 0), x.amountCurrency || 'KRW', x.startdate || x.contractdate || ''), 0);
        const remainKRW = active.reduce((s, x) => {
            const total = toKRW(Number(x.amount || 0), x.amountCurrency || 'KRW', x.startdate || x.contractdate || '');
            const paid  = (x.billing || []).reduce((ps, v, i) => !isPaid(x, i) ? ps :   // 입금 확인된 차수만
                ps + toKRW(Number(v || 0), (x.billingCurrencies || [])[i] || 'KRW', (x.billingDates || [])[i] || ''), 0);
            return s + Math.max(0, total - paid);
        }, 0);
        return {
            total:     records.length,
            active:    active.length,
            activeKRW: Math.round(activeKRW),
            new:       newOnes.length,
            done:      doneAll.length,
            remainKRW: Math.round(remainKRW),
        };
    }

    // 업무지시 현황 (기간 내 마감일 기준)
    const tasks = (state.tasks || []).filter(t => inPeriod(t.duedate || t.createdAt, year, sm, em));
    const taskDone     = tasks.filter(t => !!t.completedDate).length;
    const taskOverdue  = tasks.filter(t => !t.completedDate && t.duedate && new Date(t.duedate) < new Date()).length;

    return {
        med:  { actual: calcActual(allMed),  target: calcTarget('med'),  prev: calcPrev(allMed),  stats: contractStats(allMed),
                cumActual: calcCumActual(allMed),  cumTarget: calcCumTarget('med') },
        cert: { actual: calcActual(allCert), target: calcTarget('cert'), prev: calcPrev(allCert), stats: contractStats(allCert),
                cumActual: calcCumActual(allCert), cumTarget: calcCumTarget('cert') },
        tasks: { total: tasks.length, done: taskDone, inProgress: tasks.length - taskDone, overdue: taskOverdue },
        monthlyData: buildMonthlyData(),
    };
}

// ── Word 문서 생성 ────────────────────────────────────────────────
async function buildDocx(data, periodLabel, memo, currentUser) {
    const D = window.docx;
    if (!D) throw new Error('docx 라이브러리 없음');

    const {
        Document, Paragraph, TextRun, Table, TableRow, TableCell,
        WidthType, AlignmentType, VerticalAlign, Packer, BorderStyle,
        ShadingType, TableLayoutType,
    } = D;

    const dateStr   = new Date().toLocaleDateString('ko-KR');

    // ── 셀 헬퍼 ────────────────────────────────────────────────────
    function cell(text, { bold = false, bg, color = '000000', align = AlignmentType.CENTER, size = 20, span } = {}) {
        const tc = new TableCell({
            children: [new Paragraph({
                children: [new TextRun({ text: String(text ?? ''), bold, size, color, font: 'Malgun Gothic' })],
                alignment: align,
            })],
            verticalAlign: VerticalAlign.CENTER,
            shading: bg ? { type: ShadingType.CLEAR, fill: bg } : undefined,
            columnSpan: span,
        });
        return tc;
    }
    function hcell(text, span) {
        return cell(text, { bold: true, bg: '1F3864', color: 'FFFFFF', size: 20, span });
    }

    // ── 섹션 제목 ───────────────────────────────────────────────────
    function sectionTitle(num, title) {
        return new Paragraph({
            children: [
                new TextRun({ text: `${num}. ${title}`, bold: true, size: 26, color: '1F3864', font: 'Malgun Gothic' }),
            ],
            spacing: { before: 300, after: 120 },
            border: { bottom: { color: '1F3864', size: 4, space: 2, style: BorderStyle.SINGLE } },
        });
    }

    function bodyText(text, { bold = false, color = '000000', after = 80 } = {}) {
        return new Paragraph({
            children: [new TextRun({ text, bold, size: 21, color, font: 'Malgun Gothic' })],
            spacing: { after },
        });
    }

    // ── 1. 수입 실적 테이블 (해당기간 + 누적 + 전년대비, 9열) ────────
    const revRows = [
        new TableRow({ children: [
            hcell('구분'),
            hcell('해당기간\n목표'), hcell('해당기간\n실적'), hcell('달성률'),
            hcell('누적\n목표'),     hcell('누적\n실적'),     hcell('누적\n달성률'),
            hcell('전년 동기'),      hcell('전년 대비'),
        ], tableHeader: true }),
    ];

    function addRevRow(label, d) {
        const achColor    = d.actual    >= d.target    && d.target    > 0 ? '0070C0' : 'C00000';
        const cumAchColor = d.cumActual >= d.cumTarget && d.cumTarget > 0 ? '0070C0' : 'C00000';
        const yoyColor    = d.actual    >= d.prev      && d.prev      > 0 ? '0070C0' : 'C00000';
        revRows.push(new TableRow({ children: [
            cell(label, { bold: true, align: AlignmentType.LEFT }),
            cell(fmtKRW(d.target)),
            cell(fmtKRW(d.actual)),
            cell(pctStr(d.actual, d.target),       { bold: true, color: achColor }),
            cell(fmtKRW(d.cumTarget),              { bg: 'EBF0FA' }),
            cell(fmtKRW(d.cumActual),              { bold: true, bg: 'EBF0FA' }),
            cell(pctStr(d.cumActual, d.cumTarget), { bold: true, bg: 'EBF0FA', color: cumAchColor }),
            cell(fmtKRW(d.prev)),
            cell(yoyStr(d.actual, d.prev),         { color: yoyColor }),
        ]}));
    }

    addRevRow('의료기기팀',     data.med);
    addRevRow('제품환경인증팀', data.cert);
    // 합계 행
    const total       = data.med.actual    + data.cert.actual;
    const totalTgt    = data.med.target    + data.cert.target;
    const cumTotal    = data.med.cumActual + data.cert.cumActual;
    const cumTotalTgt = data.med.cumTarget + data.cert.cumTarget;
    const totalPrev   = data.med.prev      + data.cert.prev;
    const tAchColor   = total    >= totalTgt    && totalTgt    > 0 ? '0070C0' : 'C00000';
    const tCumColor   = cumTotal >= cumTotalTgt && cumTotalTgt > 0 ? '0070C0' : 'C00000';
    const tYoyColor   = total    >= totalPrev   && totalPrev   > 0 ? '0070C0' : 'C00000';
    revRows.push(new TableRow({ children: [
        cell('합 계',                              { bold: true, bg: 'D9E2F3', align: AlignmentType.LEFT }),
        cell(fmtKRW(totalTgt),                    { bold: true, bg: 'D9E2F3' }),
        cell(fmtKRW(total),                       { bold: true, bg: 'D9E2F3' }),
        cell(pctStr(total, totalTgt),              { bold: true, bg: 'D9E2F3', color: tAchColor }),
        cell(fmtKRW(cumTotalTgt),                  { bold: true, bg: 'C5D0E8' }),
        cell(fmtKRW(cumTotal),                     { bold: true, bg: 'C5D0E8' }),
        cell(pctStr(cumTotal, cumTotalTgt),         { bold: true, bg: 'C5D0E8', color: tCumColor }),
        cell(fmtKRW(totalPrev),                   { bg: 'D9E2F3' }),
        cell(yoyStr(total, totalPrev),             { bold: true, bg: 'D9E2F3', color: tYoyColor }),
    ]}));
    const revTable = new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: revRows, layout: TableLayoutType.FIXED });

    // ── 2. 월별 실적 및 누적 테이블 (항상 양 팀 표시) ───────────────
    const monthNames = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];

    const mthHeaders = [
        hcell('월'),
        hcell('의료기기\n계획'), hcell('의료기기\n실적'),
        hcell('인증팀\n계획'),   hcell('인증팀\n실적'),
        hcell('전체\n누적계획'), hcell('전체\n누적실적'), hcell('누적\n달성률'),
    ];
    const mthRows = [new TableRow({ children: mthHeaders, tableHeader: true })];

    (data.monthlyData || []).forEach(md => {
        const cumAct   = md.cumTotal;
        const cumTgt   = md.cumTotalTarget;
        const achColor = cumAct >= cumTgt && cumTgt > 0 ? '0070C0' : 'C00000';
        const cells = [
            cell(monthNames[md.month - 1], { bold: true }),
            cell(fmtKRW(md.medTarget)),  cell(fmtKRW(md.medActual)),
            cell(fmtKRW(md.certTarget)), cell(fmtKRW(md.certActual)),
            cell(fmtKRW(cumTgt),  { bg: 'EBF0FA' }),
            cell(fmtKRW(cumAct),  { bold: true, bg: 'EBF0FA' }),
            cell(pctStr(cumAct, cumTgt), { bold: true, bg: 'EBF0FA', color: achColor }),
        ];
        mthRows.push(new TableRow({ children: cells }));
    });

    const mthTable = new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: mthRows, layout: TableLayoutType.FIXED });

    // ── 3. 계약 현황 테이블 ─────────────────────────────────────────
    const conRows = [
        new TableRow({ children: [hcell('구분'), hcell('진행중'), hcell('진행중 금액'), hcell('기간 내 신규'), hcell('완료 누적'), hcell('미청구 잔액')], tableHeader: true }),
    ];

    function addConRow(label, s) {
        conRows.push(new TableRow({ children: [
            cell(label, { bold: true, align: AlignmentType.LEFT }),
            cell(s.active + '건'),
            cell(fmtKRW(s.activeKRW)),
            cell(s.new + '건'),
            cell(s.done + '건'),
            cell(fmtKRW(s.remainKRW)),
        ]}));
    }

    addConRow('의료기기팀',     data.med.stats);
    addConRow('제품환경인증팀', data.cert.stats);
    const ms = data.med.stats, cs = data.cert.stats;
    conRows.push(new TableRow({ children: [
        cell('합 계', { bold: true, bg: 'D9E2F3', align: AlignmentType.LEFT }),
        cell((ms.active + cs.active) + '건',               { bold: true, bg: 'D9E2F3' }),
        cell(fmtKRW(ms.activeKRW + cs.activeKRW),          { bold: true, bg: 'D9E2F3' }),
        cell((ms.new  + cs.new)   + '건',                  { bg: 'D9E2F3' }),
        cell((ms.done + cs.done)  + '건',                  { bg: 'D9E2F3' }),
        cell(fmtKRW(ms.remainKRW + cs.remainKRW),          { bold: true, bg: 'D9E2F3' }),
    ]}));
    const conTable = new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: conRows, layout: TableLayoutType.FIXED });

    // ── 3. 업무지시 현황 테이블 ────────────────────────────────────
    const t = data.tasks;
    const taskTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            new TableRow({ children: [hcell('총 건수'), hcell('완료'), hcell('진행중'), hcell('기한 초과 미완료')], tableHeader: true }),
            new TableRow({ children: [
                cell(t.total + '건'),
                cell(t.done + '건', { color: t.done > 0 ? '00B050' : '000000' }),
                cell(t.inProgress + '건', { color: t.inProgress > 0 ? '0070C0' : '000000' }),
                cell(t.overdue + '건', { color: t.overdue > 0 ? 'C00000' : '000000' }),
            ]}),
        ],
        layout: TableLayoutType.FIXED,
    });

    // ── 특이사항 단락 ───────────────────────────────────────────────
    const memoParas = memo
        ? memo.split('\n').map(line => bodyText(line || ' '))
        : [bodyText('(해당 없음)', { color: '888888' })];

    // ── 문서 조립 ───────────────────────────────────────────────────
    const doc = new Document({
        creator:     currentUser,
        title:       `${periodLabel} 업무 보고`,
        description: 'CIRS Group Korea 업무 보고서',
        styles: {
            default: { document: { run: { font: 'Malgun Gothic', size: 22 } } },
        },
        sections: [{
            properties: {
                page: { margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 } },
            },
            children: [
                // 문서 제목
                new Paragraph({
                    children: [new TextRun({ text: 'CIRS Group Korea', bold: true, size: 44, color: '1F3864', font: 'Malgun Gothic' })],
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 80 },
                }),
                new Paragraph({
                    children: [new TextRun({ text: `${periodLabel}  업무 보고`, bold: true, size: 36, font: 'Malgun Gothic' })],
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 100 },
                }),
                new Paragraph({
                    children: [new TextRun({ text: `작성일: ${dateStr}　　작성자: ${currentUser}`, size: 18, color: '666666', font: 'Malgun Gothic' })],
                    alignment: AlignmentType.RIGHT,
                    spacing: { after: 200 },
                    border: { bottom: { color: '1F3864', size: 8, space: 4, style: BorderStyle.SINGLE } },
                }),

                // 1. 수입 실적 요약
                sectionTitle('1', '수입 실적 요약'),
                revTable,
                new Paragraph({ spacing: { after: 200 }, children: [] }),

                // 2. 월별 실적 및 누적 현황
                sectionTitle('2', '월별 실적 및 누적 현황'),
                bodyText('※ 음영: 해당 월까지의 누적 계획/실적/달성률', { color: '888888' }),
                mthTable,
                new Paragraph({ spacing: { after: 200 }, children: [] }),

                // 3. 계약업체 현황
                sectionTitle('3', '계약업체 현황'),
                conTable,
                new Paragraph({ spacing: { after: 200 }, children: [] }),

                // 4. 업무지시 현황
                sectionTitle('4', '업무지시 현황'),
                bodyText('※ 기간 내 마감일 기준 집계', { color: '888888' }),
                taskTable,
                new Paragraph({ spacing: { after: 200 }, children: [] }),

                // 5. 특이사항 및 달성률 사유
                sectionTitle('5', '특이사항 및 달성률 사유'),
                ...memoParas,
            ],
        }],
    });

    return Packer.toBlob(doc);
}

// ── 보고서 생성 진입점 ─────────────────────────────────────────────
export async function generateReport() {
    const btn = document.getElementById('repGenBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ 라이브러리 로드 중...'; }

    try {
        await ensureDocx(); // CDN에서 동적 로드 (이미 로드됐으면 즉시 반환)
    } catch (e) {
        if (btn) { btn.disabled = false; btn.textContent = '📄 보고서 생성'; }
        alert('보고서 라이브러리 로드 실패: ' + e.message);
        return;
    }

    if (btn) btn.textContent = '⏳ 생성 중...';

    try {
        const type       = document.querySelector('input[name="rep-type"]:checked')?.value || 'month';
        const year       = parseInt(document.getElementById('rep-year')?.value) || getCurrentYear();
        const memo       = (document.getElementById('rep-memo')?.value || '').trim();

        let sm, em, periodLabel;
        if (type === 'month') {
            const period = parseInt(document.getElementById('rep-month')?.value) || 1;
            sm = em = period;
            periodLabel = `${year}년 ${period}월`;
        } else if (type === 'half') {
            const half = parseInt(document.getElementById('rep-half')?.value) || 1;
            sm = half === 1 ? 1 : 7;
            em = half === 1 ? 6 : 12;
            periodLabel = `${year}년 ${half === 1 ? '상반기(1~6월)' : '하반기(7~12월)'}`;
        } else {
            const period = parseInt(document.getElementById('rep-quarter')?.value) || 1;
            sm = (period - 1) * 3 + 1;
            em = period * 3;
            periodLabel = `${year}년 ${period}분기`;
        }

        const state       = getState();
        const currentUser = getCurrentUser();
        const data        = collectData(state, year, sm, em);
        const blob        = await buildDocx(data, periodLabel, memo, currentUser);

        const url = URL.createObjectURL(blob);
        const a   = document.createElement('a');
        a.href    = url;
        a.download = `CIRS_전체_${periodLabel}_업무보고.docx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);

        window.closeModal?.('report');
    } catch (e) {
        console.error('보고서 생성 오류:', e);
        alert('보고서 생성 중 오류가 발생했습니다: ' + e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = '📄 보고서 생성'; }
    }
}

// ── window 전역 등록 ─────────────────────────────────────────────
window.openReportModal = openReportModal;
window.toggleRepPeriod = toggleRepPeriod;
window.generateReport  = generateReport;
