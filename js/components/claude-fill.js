// js/components/claude-fill.js — 업체 입력 창(의료기기·인증)에 'Claude 입력 요청문 복사' 버튼. 크롬 Claude 확장이 계약서를 보고 칸을 채우게 하는 요청문 (저장은 담당자가 확인 후)

const RULES = `
[규칙]
- 계약서에 없는 값은 비워 두고 추측하지 마세요.
- 날짜는 YYYY-MM-DD, 금액은 숫자만 입력하세요.
- 업체 담당자 연락처(담당자명·핸드폰·이메일), 계좌번호, 주민·여권번호는 입력하지 마세요.
- 담당자(우리 회사)·진행 단계·지출비용 칸은 건드리지 마세요.
- '저장' 버튼은 절대 누르지 마세요. 입력이 끝나면 입력한 칸과 값을 표로 요약하고, 확실하지 않은 값은 '확인 필요'로 표시해 주세요.`;

const PROMPT = {
    med: `[CIRS 제품인증관리시스템 · 의료기기 계약 입력 요청]
지금 열려 있는 의료기기 입력 창에, 첨부한 계약서 내용을 아래 칸에 입력해 주세요.
- 업체명 → '업체명 *'
- 제품명·모델 → '품목 / 모델명'
- 계약일 → 날짜 칸 '상담일'(계약 건에서는 계약일로 사용)
- 완료 목표일 → '완료 목표일'
- 계약 총액과 통화(KRW·RMB·USD) → '계약 금액 *'과 옆 통화 선택
- 분할 지급(차수)이 있으면 '+ 수입 추가'로 차수를 늘려 차수별 금액·지급 예정일·통화를 입력
${RULES}`,
    cert: `[CIRS 제품인증관리시스템 · 제품인증 계약 입력 요청]
지금 열려 있는 제품인증 입력 창에, 첨부한 계약서 내용을 아래 칸에 입력해 주세요.
- 업체명 → '업체명 *'
- 인증 종류 → '인증 종류' 목록에서 선택 (목록에 없으면 '기타' 선택 후 '기타 인증명칭'에 입력)
- 인증 품목 → '품목명'
- 계약일 → '계약일'
- 완료 목표일 → '완료 목표일'
- 계약 총액과 통화(KRW·RMB·USD) → '계약 금액 *'과 옆 통화 선택
- 분할 지급(차수)이 있으면 '+ 수입 추가'로 차수를 늘려 차수별 금액·지급 예정일·통화를 입력
${RULES}`,
};

function addButton(team) {
    const head = document.querySelector(`#modal-${team} .modal-header`);
    if (!head || head.querySelector('[data-claude-fill]')) return;
    const b = document.createElement('button');
    b.className = 'btn btn-sm';
    b.dataset.claudeFill = team;
    b.style.cssText = 'margin-left:auto;margin-right:10px';
    b.textContent = '🤖 Claude 입력 요청문 복사';
    b.title = '크롬 Claude 확장에 붙여넣어 계약서 내용을 이 창에 입력하게 합니다 (저장은 직접 확인 후)';
    b.onclick = async () => {
        try {
            await navigator.clipboard.writeText(PROMPT[team]);
            alert('요청문을 복사했습니다.\n\n1. 크롬 오른쪽 위 Claude 확장을 엽니다.\n2. 계약서 파일(PDF 등)을 첨부하고 요청문을 붙여넣어 보냅니다.\n3. Claude가 이 창에 입력하면 값을 확인·수정한 뒤 직접 저장을 누릅니다.\n\n※ 계약서의 개인 연락처·계좌번호는 입력하지 않도록 요청문에 포함되어 있습니다.');
        } catch (e) {
            alert('복사에 실패했습니다: ' + (e.message || e));
        }
    };
    head.insertBefore(b, head.querySelector('.modal-close'));
}

addButton('med');
addButton('cert');
