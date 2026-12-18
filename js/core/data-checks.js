// js/core/data-checks.js — 품목(contract_items) 데이터 논리 검사. 담당자 확인 팝업용 이슈 목록 생성. DB 호출 없음.

import { isClosed, installments, balanceOf } from './schedule.js';
import { tt, toKRW } from './utils.js';

const ADMIN = '지윤규';   // 업체 미연결 건 수신자, 전체 열람자

// 품목 값 요약(해시). 답변 당시 값과 달라지면 다시 묻기 위함
export function fingerprint(item) {
    const s = JSON.stringify([item.record_id, item.amount, item.amount_currency, item.billing,
        item.billing_dates, item.billing_received, item.billing_currencies]);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
}

const n = v => Number(v || 0).toLocaleString();

// 이슈 목록 생성. items = contract_items 행, records = { 'med:<id>': med_records 행, 'cert:<id>': cert_records 행 }
// 반환: [{ itemId, rule, title, questions[] , recipient, client, itemName, fingerprint }]
export function findIssues(items, records) {
    const out = [];
    const dupKey = it => [it.team, records[`${it.team}:${it.record_id}`]?.client || '', (it.item_name || '').trim(), Number(it.amount || 0), it.amount_currency].join('|');
    const dupCount = {};
    for (const it of items) dupCount[dupKey(it)] = (dupCount[dupKey(it)] || 0) + 1;
    const expChecked = new Set();   // 지출 초과 검사는 업체 행당 1회

    for (const it of items) {
        const rec = records[`${it.team}:${it.record_id}`];
        const cur = it.amount_currency || 'KRW';
        const list = installments(it).filter(b => b.amount);
        const bal = balanceOf(it);
        const base = {
            itemId: it.id, recipient: rec?.manager || ADMIN, client: rec?.client || tt('(업체 없음)', '(无企业)'),
            itemName: it.item_name || rec?.product || rec?.cert_type || '', fingerprint: fingerprint(it),
            openTeam: rec ? it.team : '', recordId: it.record_id,   // 업체 열기 버튼용 (업체 없으면 빈 값)
        };
        const add = (rule, title, questions) => out.push({ ...base, rule, title, questions });

        if (!rec) {
            add('orphan', tt('연결된 업체 기록이 없음', '找不到关联的企业记录'), [
                tt('업체 행이 삭제되었는데 품목만 남은 것인가요?', '企业记录已删除，只剩下品目吗？'),
                tt('다른 업체에 연결해야 하는 품목인가요?', '该品目应关联到其他企业吗？'),
            ]);
        }
        if (bal.value < 0) {
            add('negative', tt(`입금 합계가 계약금액보다 큼 (잔금 ${n(bal.value)} ${bal.currency})`, `收款合计超过合同金额 (余款 ${n(bal.value)} ${bal.currency})`), [
                tt('차수 통화를 계약 통화와 다르게 입력했나요?', '分期币种是否与合同币种填写不一致？'),
                tt('차수 금액을 잘못 입력했나요(자릿수·중복 입력)?', '分期金额是否填写错误（位数、重复）？'),
                tt('추가 계약이나 증액분을 이 품목에 함께 넣었나요?', '是否将追加合同或增额部分一并录入了该品目？'),
            ]);
        }
        if (dupCount[dupKey(it)] > 1) {
            add('duplicate', tt('같은 업체·품목·금액의 품목이 2건 이상', '同一企业、品目、金额的记录有2条以上'), [
                tt('같은 계약이 두 번 등록된 것인가요?', '同一合同是否重复登记？'),
                tt('금액이 같은 별도 계약(다른 모델·공장)인가요? 그렇다면 품목명을 구분해 주세요.', '是否为金额相同的另一份合同（不同型号/工厂）？如是，请区分品目名称。'),
            ]);
        }
        const pending = list.filter(b => !b.received);
        if (bal.value > 0 && !pending.some(b => b.planned)) {
            add('no_schedule', tt(`잔금 ${n(bal.value)} ${bal.currency}이 남았는데 입금 예정일이 없음`, `尚有余款 ${n(bal.value)} ${bal.currency}，但没有预计收款日`), [
                tt('이미 입금됐는데 입금일·차수 입력이 빠졌나요?', '是否已收款但漏填了收款日或分期？'),
                tt('입금 예정일이 아직 정해지지 않았나요? 정해지면 입력해 주세요.', '预计收款日尚未确定吗？确定后请填写。'),
                tt('계약금액이 줄었거나 일부가 취소되었나요?', '合同金额是否减少或部分取消？'),
            ]);
        }
        if (list.length && list.every(b => b.currency === cur)) {
            const sum = list.reduce((s, b) => s + b.amount, 0);
            if (Math.abs(sum - Number(it.amount || 0)) >= 1) {
                add('sum_mismatch', tt(`차수 금액 합계(${n(sum)})와 계약금액(${n(it.amount)})이 다름 (${cur})`, `分期金额合计(${n(sum)})与合同金额(${n(it.amount)})不一致 (${cur})`), [
                    tt('아직 입력하지 않은 차수가 있나요?', '是否还有未录入的分期？'),
                    tt('계약금액이 변경(증액·감액)되었나요?', '合同金额是否有变更（增减）？'),
                    tt('부가세 포함·제외 기준이 섞였나요?', '是否混用了含税/不含税金额？'),
                ]);
            }
        }
        if (rec && isClosed(rec) && bal.value > 0) {
            add('closed_balance', tt('완료·종결된 건인데 잔금이 남음', '已完成/结案，但仍有余款'), [
                tt('잔금이 입금됐는데 입금일 입력이 빠졌나요?', '余款已收但漏填收款日吗？'),
                tt('미수금으로 남아 있나요? 회수 계획을 알려 주세요.', '是否仍为应收款？请说明回收计划。'),
            ]);
        }
        const nb = (it.billing || []).length;
        if ((it.billing_dates || []).length !== nb) {
            add('slot_mismatch', tt('차수 금액 칸 수와 예정일 칸 수가 다름', '分期金额栏数与预计日栏数不一致'), [
                tt('차수를 추가·삭제하면서 날짜 칸이 어긋났나요? 차수별 금액과 날짜를 다시 확인해 주세요.', '增删分期时日期栏是否错位？请重新核对各期金额与日期。'),
            ]);
        }
        if (list.some(b => b.currency !== cur)) {
            add('currency_mixed', tt(`차수 통화가 계약 통화(${cur})와 다름`, `分期币种与合同币种(${cur})不一致`), [
                tt('실제로 다른 통화로 받은 것인가요(예: USD 계약을 원화로 수령)?', '是否确实以其他币种收款（如USD合同以韩元收款）？'),
                tt('통화 선택을 잘못한 것인가요?', '是否选错了币种？'),
            ]);
        }
        // 지출 합계(원화) > 계약금액(원화 환산): 업체 행당 1회. 값이 바뀌면 다시 물음 (정산 재설계 2026-11-30)
        if (rec && !expChecked.has(`${it.team}:${it.record_id}`)) {
            expChecked.add(`${it.team}:${it.record_id}`);
            const exp = ['exp_audit', 'exp_test', 'exp_trip'].reduce((s, k) => s + Number(rec[k] || 0), 0)
                      + (rec.exp_extra || []).reduce((s, x) => s + toKRW(Number(x.amount || 0), x.currency || 'KRW', x.date || rec.start_date || rec.contract_date || ''), 0);
            const amtKRW = toKRW(Number(rec.amount || 0), rec.amount_currency || 'KRW', rec.start_date || rec.contract_date || '');
            if (exp > 0 && amtKRW > 0 && exp > amtKRW) {
                out.push({ ...base, fingerprint: `ex:${exp}:${rec.amount}:${rec.amount_currency}`, rule: 'expense_over',
                    title: tt(`지출 합계 ₩${n(exp)}가 계약금액(원화 ₩${n(amtKRW)})보다 큼`, `支出合计 ₩${n(exp)} 超过合同金额(韩元 ₩${n(amtKRW)})`),
                    questions: [
                        tt('지출 금액의 자릿수나 칸(심사비·시험비 등)을 잘못 입력했나요?', '支出金额位数或栏目（审查费、测试费等）是否填错？'),
                        tt('다른 계약의 비용이나 본사 정산분이 이 업체에 함께 들어갔나요?', '是否将其他合同的费用或总部结算一并录入了该企业？'),
                        tt('실제로 적자 계약인가요? 그렇다면 메모에 사유를 적어 주세요.', '是否确实为亏损合同？如是，请在备注中说明原因。'),
                    ] });
            }
        }
        // 의료기기 최초계약일 1회 확인: 예전 입력 창에서 이 칸이 '상담일'로 표시돼 상담일이 들어갔을 수 있음 (2026-11-30)
        if (it.team === 'med' && rec?.first_contract_date) {
            const d = String(rec.first_contract_date).slice(0, 10);
            out.push({ ...base, fingerprint: 'fc:' + d, rule: 'first_contract',
                title: tt(`최초계약일 ${d} — 계약서 날짜가 맞나요?`, `首次合同日 ${d} — 是否与合同日期一致？`),
                questions: [
                    tt("예전 입력 창에서 이 날짜 칸이 '상담일'로 표시됐습니다. 계약서 날짜와 같으면 '정상임'을 골라 주세요.", "以前录入窗口中该日期栏显示为“咨询日期”。如与合同日期一致，请选择“正常”。"),
                    tt("상담일을 넣었던 것이면 '기타'를 고르고 메모에 실제 계약일(YYYY-MM-DD)과 상담일을 적어 주세요. 최초계약일은 잠금 상태라 관리자가 일괄 수정합니다.", "如填的是咨询日期，请选择“其他”，并在备注中填写实际合同日(YYYY-MM-DD)和咨询日期。首次合同日已锁定，将由管理员统一修改。"),
                ] });
        }
    }
    return out;
}
