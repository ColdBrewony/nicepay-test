# NicePay card / directCard 결제 추가 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기존 빌링키 결제 데모에 NicePay JS SDK 팝업(`card`)과 직접 카드 입력(`directCard`) 두 결제 방식을 추가한다.

**Architecture:** `server.js`에 3개 엔드포인트(`GET /api/config`, `POST /api/payment/card/approve`, `POST /api/payment/direct`)와 `express.urlencoded()` 미들웨어를 추가한다. `pay.html`을 3탭(빌링키/card/directCard) 구조로 확장하고, card 방식 결과 전용 `pay-result.html`을 신규 생성한다. `history.html`에 method 컬럼을 추가한다.

**Tech Stack:** Node.js 18+, Express 4 (`express.urlencoded`), crypto 내장 (기존 `encryptCardData` 재사용), Jest + supertest

---

## 파일 변경 목록

| 파일 | 변경 |
|------|------|
| `server.js` | `express.urlencoded()` 미들웨어; `GET /api/config`; `POST /api/payment/direct`; `POST /api/payment/card/approve`; `GET /pay-result` 라우트; 기존 charge 저장에 `method: 'billing'` 추가 |
| `public/pay.html` | 3탭 UI (빌링키 / card / directCard), `/api/config` fetch로 clientId 획득, NicePay SDK 스크립트 로드 |
| `public/pay-result.html` | 신규 — card 팝업 승인 결과 표시 |
| `public/history.html` | method 컬럼 추가 |
| `tests/api.test.js` | 신규 엔드포인트 테스트 6개 추가; 기존 charge 테스트에 `method` 검증 추가 |

---

### Task 1: 기존 payments[] 저장에 method 필드 추가

`POST /api/payment/charge` 저장 시 `method: 'billing'`을 추가하고, 이를 테스트로 고정한다.

**Files:**
- Modify: `server.js`
- Modify: `tests/api.test.js`

- [ ] **Step 1: 테스트 수정 — charge 결과에 method 검증 추가**

`tests/api.test.js`의 `'결제 성공 후 payments에 저장'` 테스트 끝에 한 줄 추가:

```js
expect(payments[0].method).toBe('billing');
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
npx jest tests/api.test.js -t "결제 성공 후 payments에 저장"
```

Expected: FAIL (`received undefined`)

- [ ] **Step 3: server.js — charge 라우트 payments.unshift 수정**

`server.js`의 `POST /api/payment/charge` 라우트 안 `payments.unshift(...)` 호출을:

```js
payments.unshift({
  tid: data.tid,
  orderId: data.orderId,
  amount: data.amount,
  goodsName,
  bid,
  method: 'billing',
  status: 'paid',
  createdAt: new Date().toISOString(),
});
```

- [ ] **Step 4: 전체 테스트 실행 → PASS 확인**

```bash
npx jest tests/api.test.js
```

Expected: 전체 PASS

- [ ] **Step 5: 커밋**

```bash
git add server.js tests/api.test.js
git commit -m "feat: add method field to payments store"
```

---

### Task 2: express.urlencoded 미들웨어 + GET /api/config

NicePay SDK 팝업에서 필요한 `clientId`를 브라우저에 제공하고, card 승인 엔드포인트가 받는 urlencoded body를 파싱하기 위한 미들웨어를 추가한다.

**Files:**
- Modify: `server.js`
- Modify: `tests/api.test.js`

- [ ] **Step 1: 테스트 추가**

`tests/api.test.js` 최하단에 추가:

```js
describe('GET /api/config', () => {
  test('clientId 반환', async () => {
    const res = await request(app).get('/api/config');
    expect(res.status).toBe(200);
    expect(res.body.clientId).toBe('test_client_id');
  });
});
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
npx jest tests/api.test.js -t "clientId 반환"
```

Expected: FAIL (404)

- [ ] **Step 3: server.js 수정 — 미들웨어 + 라우트 추가**

`app.use(express.json());` 바로 아래에 추가:

```js
app.use(express.urlencoded({ extended: false }));
```

정적 페이지 라우트 블록(`app.get('/', ...)`) 위에 추가:

```js
app.get('/api/config', (req, res) => {
  res.json({ clientId: process.env.NICEPAY_CLIENT_ID });
});
```

- [ ] **Step 4: 테스트 실행 → PASS 확인**

```bash
npx jest tests/api.test.js -t "clientId 반환"
```

Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add server.js tests/api.test.js
git commit -m "feat: GET /api/config and urlencoded middleware"
```

---

### Task 3: POST /api/payment/direct — directCard 직접 결제

카드 정보를 직접 받아 AES-128-ECB 암호화 후 NicePay `POST /v1/payments`를 호출한다. 기존 `encryptCardData()` 함수를 그대로 재사용한다.

**Files:**
- Modify: `server.js`
- Modify: `tests/api.test.js`

NicePay 호출: `POST /v1/payments`
요청: `{ encData, orderId, amount, goodsName, cardQuota: '0' }`
응답: `{ resultCode: '0000', tid, orderId, amount }`

- [ ] **Step 1: 테스트 추가**

`tests/api.test.js` 최하단에 추가:

```js
describe('POST /api/payment/direct', () => {
  test('directCard 결제 성공 후 payments에 저장', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        resultCode: '0000',
        tid: 'NI_DIRECT_001',
        orderId: 'DIRECT_ORDER_001',
        amount: 15000,
      }),
    });

    const res = await request(app).post('/api/payment/direct').send({
      cardNo: '4567890123456789',
      expYear: '26',
      expMonth: '12',
      idNo: '900101',
      cardPw: '11',
      orderId: 'DIRECT_ORDER_001',
      amount: 15000,
      goodsName: '직접입력 테스트',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.tid).toBe('NI_DIRECT_001');
    expect(payments).toHaveLength(1);
    expect(payments[0].method).toBe('directCard');
    expect(payments[0].status).toBe('paid');
    expect(payments[0].bid).toBeNull();
  });

  test('NicePay 오류 시 400 + 실패 응답', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ resultCode: '2001', resultMsg: '카드정보 오류' }),
    });

    const res = await request(app).post('/api/payment/direct').send({
      cardNo: '0000000000000000',
      expYear: '26',
      expMonth: '12',
      idNo: '900101',
      cardPw: '11',
      orderId: 'DIRECT_FAIL_001',
      amount: 15000,
      goodsName: '직접입력 실패',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('카드정보 오류');
    expect(payments).toHaveLength(0);
  });
});
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
npx jest tests/api.test.js -t "POST /api/payment/direct"
```

Expected: FAIL

- [ ] **Step 3: server.js에 라우트 추가**

`POST /api/payment/cancel` 라우트 아래에 추가:

```js
app.post('/api/payment/direct', async (req, res) => {
  const { cardNo, expYear, expMonth, idNo, cardPw, orderId, amount, goodsName } = req.body;
  try {
    const encData = encryptCardData({ cardNo, expYear, expMonth, idNo, cardPw });
    const response = await fetch(`${NICEPAY_BASE_URL}/v1/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: nicepayAuth() },
      body: JSON.stringify({ encData, orderId, amount, goodsName, cardQuota: '0' }),
    });
    const data = await response.json();
    if (data.resultCode !== '0000') {
      return res.status(400).json({ success: false, message: data.resultMsg });
    }
    payments.unshift({
      tid: data.tid,
      orderId: data.orderId,
      amount: data.amount,
      goodsName,
      bid: null,
      method: 'directCard',
      status: 'paid',
      createdAt: new Date().toISOString(),
    });
    res.json({ success: true, tid: data.tid, amount: data.amount, orderId: data.orderId });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
```

- [ ] **Step 4: 테스트 실행 → PASS 확인**

```bash
npx jest tests/api.test.js -t "POST /api/payment/direct"
```

Expected: PASS (2개)

- [ ] **Step 5: 커밋**

```bash
git add server.js tests/api.test.js
git commit -m "feat: POST /api/payment/direct directCard payment"
```

---

### Task 4: POST /api/payment/card/approve — card 팝업 승인

NicePay SDK가 결제 완료 후 returnUrl로 urlencoded POST를 보내면, 서버가 authToken으로 NicePay 승인 API를 호출하고 결과 페이지로 리다이렉트한다.

**Files:**
- Modify: `server.js`
- Modify: `tests/api.test.js`

NicePay 호출: `POST /v1/payments/{authToken}`
요청 body: `{ orderId, amount }` (JSON)
성공 리다이렉트: `302 /pay-result?tid=...&amount=...&orderId=...&status=success`
실패 리다이렉트: `302 /pay-result?status=fail&message=...`

- [ ] **Step 1: 테스트 추가**

`tests/api.test.js` 최하단에 추가:

```js
describe('POST /api/payment/card/approve', () => {
  test('card 승인 성공 → /pay-result 리다이렉트', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        resultCode: '0000',
        tid: 'NI_CARD_001',
        orderId: 'CARD_ORDER_001',
        amount: 20000,
      }),
    });

    const res = await request(app)
      .post('/api/payment/card/approve')
      .type('form')
      .send({ authToken: 'AUTH_TOKEN_001', orderId: 'CARD_ORDER_001', amount: '20000' });

    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('/pay-result');
    expect(res.headers.location).toContain('status=success');
    expect(res.headers.location).toContain('tid=NI_CARD_001');
    expect(payments).toHaveLength(1);
    expect(payments[0].method).toBe('card');
    expect(payments[0].status).toBe('paid');
  });

  test('NicePay 오류 시 실패 리다이렉트', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ resultCode: '3001', resultMsg: '승인 실패' }),
    });

    const res = await request(app)
      .post('/api/payment/card/approve')
      .type('form')
      .send({ authToken: 'BAD_TOKEN', orderId: 'CARD_FAIL_001', amount: '20000' });

    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('/pay-result');
    expect(res.headers.location).toContain('status=fail');
    expect(payments).toHaveLength(0);
  });
});
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
npx jest tests/api.test.js -t "POST /api/payment/card/approve"
```

Expected: FAIL

- [ ] **Step 3: server.js에 라우트 추가**

`POST /api/payment/direct` 라우트 아래에 추가:

```js
app.post('/api/payment/card/approve', async (req, res) => {
  const { authToken, orderId, amount } = req.body;
  try {
    const response = await fetch(`${NICEPAY_BASE_URL}/v1/payments/${authToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: nicepayAuth() },
      body: JSON.stringify({ orderId, amount: Number(amount) }),
    });
    const data = await response.json();
    if (data.resultCode !== '0000') {
      const msg = encodeURIComponent(data.resultMsg || '승인 실패');
      return res.redirect(`/pay-result?status=fail&message=${msg}`);
    }
    payments.unshift({
      tid: data.tid,
      orderId: data.orderId,
      amount: data.amount,
      goodsName: '일반카드 결제',
      bid: null,
      method: 'card',
      status: 'paid',
      createdAt: new Date().toISOString(),
    });
    res.redirect(
      `/pay-result?tid=${encodeURIComponent(data.tid)}&amount=${data.amount}&orderId=${encodeURIComponent(data.orderId)}&status=success`
    );
  } catch (err) {
    res.redirect(`/pay-result?status=fail&message=${encodeURIComponent(err.message)}`);
  }
});
```

- [ ] **Step 4: 정적 페이지 라우트에 /pay-result 추가**

`server.js`의 정적 라우트 블록(`app.get('/history', ...)` 줄 아래)에 추가:

```js
app.get('/pay-result', (req, res) => res.sendFile(path.join(__dirname, 'public', 'pay-result.html')));
```

- [ ] **Step 5: 테스트 실행 → PASS 확인**

```bash
npx jest tests/api.test.js -t "POST /api/payment/card/approve"
```

Expected: PASS (2개)

- [ ] **Step 6: 전체 테스트 실행**

```bash
npx jest tests/api.test.js
```

Expected: 전체 PASS (기존 8개 + 신규 5개 = 13개)

- [ ] **Step 7: 커밋**

```bash
git add server.js tests/api.test.js
git commit -m "feat: POST /api/payment/card/approve card payment approval"
```

---

### Task 5: public/pay-result.html — card 결제 결과 페이지

card 방식은 서버 리다이렉트로 브라우저가 이 페이지에 도달한다. URL 파라미터로 성공/실패를 표시한다.

**Files:**
- Create: `public/pay-result.html`

- [ ] **Step 1: pay-result.html 작성**

```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>결제 결과 - NicePay 데모</title>
  <style>
    body { font-family: sans-serif; max-width: 480px; margin: 60px auto; padding: 0 20px; }
    h1 { font-size: 1.4rem; margin-bottom: 24px; }
    .result-box { padding: 20px; border-radius: 8px; margin-bottom: 20px; }
    .success { background: #d1fae5; color: #065f46; }
    .fail { background: #fee2e2; color: #991b1b; }
    .detail { margin-top: 12px; font-size: 0.9rem; line-height: 1.8; }
    a.btn { display: inline-block; margin-top: 4px; padding: 10px 20px; background: #2563eb; color: #fff; border-radius: 6px; text-decoration: none; font-size: 0.9rem; }
    nav { margin-bottom: 24px; font-size: 0.9rem; }
    nav a { margin-right: 12px; color: #2563eb; }
  </style>
</head>
<body>
  <nav><a href="/">빌링키 발급</a><a href="/pay">결제</a><a href="/history">결제 내역</a></nav>
  <h1>결제 결과</h1>
  <div id="resultBox"></div>

  <script>
    const params = new URLSearchParams(window.location.search);
    const status = params.get('status');
    const tid = params.get('tid') || '';
    const amount = params.get('amount') || '0';
    const orderId = params.get('orderId') || '';
    const message = params.get('message') || '알 수 없는 오류';
    const box = document.getElementById('resultBox');

    if (status === 'success') {
      box.innerHTML = `
        <div class="result-box success">
          <strong>결제 성공!</strong>
          <div class="detail">
            TID: ${tid}<br>
            주문번호: ${orderId}<br>
            금액: ${Number(amount).toLocaleString()}원
          </div>
        </div>
        <a class="btn" href="/history">결제 내역 보기 →</a>
      `;
    } else {
      box.innerHTML = `
        <div class="result-box fail">
          <strong>결제 실패</strong>
          <div class="detail">${message}</div>
        </div>
        <a class="btn" href="/pay?method=card">다시 시도 →</a>
      `;
    }
  </script>
</body>
</html>
```

- [ ] **Step 2: 브라우저에서 확인**

서버 실행 후:
- `http://localhost:3000/pay-result?status=success&tid=TEST_TID&amount=10000&orderId=ORDER_001` → 성공 박스 + "결제 내역 보기" 버튼 확인
- `http://localhost:3000/pay-result?status=fail&message=테스트오류` → 실패 박스 + "다시 시도" 버튼 확인

- [ ] **Step 3: 커밋**

```bash
git add public/pay-result.html
git commit -m "feat: pay-result page for card payment flow"
```

---

### Task 6: public/pay.html — 3탭 UI (빌링키 / card / directCard)

기존 빌링키 결제 페이지를 3탭 구조로 확장한다. URL query `?method=card` / `?method=direct`로 초기 탭을 결정한다.

**Files:**
- Modify: `public/pay.html`

- [ ] **Step 1: pay.html 전체 교체**

```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>결제 - NicePay 데모</title>
  <script src="https://sandbox-pay.nicepay.co.kr/v1/js/"></script>
  <style>
    body { font-family: sans-serif; max-width: 520px; margin: 60px auto; padding: 0 20px; }
    h1 { font-size: 1.4rem; margin-bottom: 20px; }
    nav { margin-bottom: 24px; font-size: 0.9rem; }
    nav a { margin-right: 12px; color: #2563eb; }
    .tabs { display: flex; border-bottom: 2px solid #e5e7eb; margin-bottom: 24px; }
    .tab-btn { padding: 10px 18px; border: none; background: none; cursor: pointer; font-size: 0.95rem; color: #6b7280; border-bottom: 2px solid transparent; margin-bottom: -2px; }
    .tab-btn.active { color: #2563eb; border-bottom-color: #2563eb; font-weight: 600; }
    .tab-panel { display: none; }
    .tab-panel.active { display: block; }
    label { display: block; margin-bottom: 4px; font-size: 0.9rem; color: #555; }
    input { width: 100%; padding: 10px; margin-bottom: 16px; border: 1px solid #ccc; border-radius: 6px; box-sizing: border-box; font-size: 1rem; }
    .bid-box { background: #f3f4f6; padding: 12px; border-radius: 6px; margin-bottom: 20px; font-size: 0.85rem; word-break: break-all; }
    button.pay-btn { width: 100%; padding: 12px; color: #fff; border: none; border-radius: 6px; font-size: 1rem; cursor: pointer; }
    button.pay-btn:disabled { cursor: not-allowed; opacity: 0.6; }
    #billingPayBtn { background: #16a34a; }
    #cardPayBtn { background: #2563eb; }
    #directPayBtn { background: #7c3aed; }
    .result { margin-top: 16px; padding: 12px; border-radius: 6px; font-size: 0.9rem; display: none; }
    .result.show { display: block; }
    .success { background: #d1fae5; color: #065f46; }
    .error { background: #fee2e2; color: #991b1b; }
    a.link { color: #2563eb; font-size: 0.9rem; }
  </style>
</head>
<body>
  <nav><a href="/">빌링키 발급</a><a href="/pay">결제</a><a href="/history">결제 내역</a></nav>
  <h1>결제</h1>

  <div class="tabs">
    <button class="tab-btn" data-tab="billing">빌링키 결제</button>
    <button class="tab-btn" data-tab="card">일반 카드 (card)</button>
    <button class="tab-btn" data-tab="direct">직접 입력 (directCard)</button>
  </div>

  <!-- 탭 1: 빌링키 결제 -->
  <div class="tab-panel" id="tab-billing">
    <div class="bid-box">
      <strong>빌링키 (BID):</strong> <span id="bidDisplay">—</span>
    </div>
    <form id="billingPayForm">
      <label>상품명</label>
      <input type="text" id="billingGoodsName" placeholder="테스트 상품" required>
      <label>결제 금액 (원)</label>
      <input type="number" id="billingAmount" placeholder="10000" min="100" required>
      <button type="submit" id="billingPayBtn" class="pay-btn">결제하기</button>
    </form>
    <div class="result" id="billingResult"></div>
  </div>

  <!-- 탭 2: 일반 카드 (card) -->
  <div class="tab-panel" id="tab-card">
    <form id="cardPayForm">
      <label>상품명</label>
      <input type="text" id="cardGoodsName" placeholder="테스트 상품" required>
      <label>결제 금액 (원)</label>
      <input type="number" id="cardAmount" placeholder="10000" min="100" required>
      <button type="submit" id="cardPayBtn" class="pay-btn">NicePay 결제창 열기</button>
    </form>
    <div class="result" id="cardResult"></div>
  </div>

  <!-- 탭 3: 직접 입력 (directCard) -->
  <div class="tab-panel" id="tab-direct">
    <form id="directPayForm">
      <label>카드번호</label>
      <input type="text" id="directCardNo" placeholder="4567890123456789" maxlength="16" required>
      <label>유효기간 (YYMM)</label>
      <input type="text" id="directCardExpire" placeholder="2612" maxlength="4" required>
      <label>생년월일 6자리 (개인) / 사업자번호 10자리 (법인)</label>
      <input type="text" id="directIdNo" placeholder="900101" maxlength="10" required>
      <label>비밀번호 앞 2자리</label>
      <input type="password" id="directCardPw" placeholder="11" maxlength="2" required>
      <label>상품명</label>
      <input type="text" id="directGoodsName" placeholder="테스트 상품" required>
      <label>결제 금액 (원)</label>
      <input type="number" id="directAmount" placeholder="10000" min="100" required>
      <button type="submit" id="directPayBtn" class="pay-btn">결제하기</button>
    </form>
    <div class="result" id="directResult"></div>
  </div>

  <script>
    // --- 탭 전환 ---
    const params = new URLSearchParams(window.location.search);
    const initialTab = params.get('method') === 'card' ? 'card'
                     : params.get('method') === 'direct' ? 'direct'
                     : 'billing';

    function switchTab(tabName) {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tabName));
    }

    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    switchTab(initialTab);

    // --- 빌링키 탭: BID 표시 및 결제 ---
    const bid = params.get('bid') || '';
    document.getElementById('bidDisplay').textContent = bid || '(빌링키 없음 — 먼저 발급해주세요)';

    document.getElementById('billingPayForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!bid) { alert('빌링키가 없습니다. 먼저 빌링키를 발급해주세요.'); return; }
      const btn = document.getElementById('billingPayBtn');
      const resultEl = document.getElementById('billingResult');
      btn.disabled = true; btn.textContent = '결제 처리 중...';
      resultEl.className = 'result';

      try {
        const res = await fetch('/api/payment/charge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bid,
            orderId: 'PAY_' + Date.now(),
            amount: Number(document.getElementById('billingAmount').value),
            goodsName: document.getElementById('billingGoodsName').value.trim(),
          }),
        });
        const data = await res.json();
        resultEl.classList.add('show');
        if (data.success) {
          resultEl.classList.add('success');
          resultEl.innerHTML = `결제 성공!<br>TID: ${data.tid}<br>금액: ${data.amount.toLocaleString()}원<br><br><a class="link" href="/history">결제 내역 보기 →</a>`;
        } else {
          resultEl.classList.add('error');
          resultEl.textContent = `오류: ${data.message}`;
        }
      } catch (err) {
        resultEl.classList.add('show', 'error');
        resultEl.textContent = `네트워크 오류: ${err.message}`;
      } finally {
        btn.disabled = false; btn.textContent = '결제하기';
      }
    });

    // --- card 탭: NicePay SDK 팝업 ---
    let nicepayClientId = '';
    fetch('/api/config').then(r => r.json()).then(d => { nicepayClientId = d.clientId; });

    document.getElementById('cardPayForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const resultEl = document.getElementById('cardResult');
      if (!nicepayClientId) {
        resultEl.className = 'result show error';
        resultEl.textContent = '설정을 불러오는 중입니다. 잠시 후 다시 시도해주세요.';
        return;
      }
      AUTHNICE.requestPay({
        clientId: nicepayClientId,
        method: 'card',
        orderId: 'CARD_' + Date.now(),
        amount: Number(document.getElementById('cardAmount').value),
        goodsName: document.getElementById('cardGoodsName').value.trim(),
        returnUrl: window.location.origin + '/api/payment/card/approve',
      });
    });

    // --- directCard 탭: 직접 카드 입력 ---
    document.getElementById('directPayForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('directPayBtn');
      const resultEl = document.getElementById('directResult');
      btn.disabled = true; btn.textContent = '결제 처리 중...';
      resultEl.className = 'result';

      const cardExpire = document.getElementById('directCardExpire').value.trim();
      try {
        const res = await fetch('/api/payment/direct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cardNo: document.getElementById('directCardNo').value.trim(),
            expYear: cardExpire.substring(0, 2),
            expMonth: cardExpire.substring(2, 4),
            idNo: document.getElementById('directIdNo').value.trim(),
            cardPw: document.getElementById('directCardPw').value.trim(),
            orderId: 'DIRECT_' + Date.now(),
            amount: Number(document.getElementById('directAmount').value),
            goodsName: document.getElementById('directGoodsName').value.trim(),
          }),
        });
        const data = await res.json();
        resultEl.classList.add('show');
        if (data.success) {
          resultEl.classList.add('success');
          resultEl.innerHTML = `결제 성공!<br>TID: ${data.tid}<br>금액: ${data.amount.toLocaleString()}원<br><br><a class="link" href="/history">결제 내역 보기 →</a>`;
        } else {
          resultEl.classList.add('error');
          resultEl.textContent = `오류: ${data.message}`;
        }
      } catch (err) {
        resultEl.classList.add('show', 'error');
        resultEl.textContent = `네트워크 오류: ${err.message}`;
      } finally {
        btn.disabled = false; btn.textContent = '결제하기';
      }
    });
  </script>
</body>
</html>
```

- [ ] **Step 2: 브라우저에서 탭 동작 확인**

서버 실행 후:
- `http://localhost:3000/pay` → 빌링키 탭 활성
- `http://localhost:3000/pay?method=card` → 일반 카드 탭 활성
- `http://localhost:3000/pay?method=direct` → 직접 입력 탭 활성
- 탭 버튼 클릭 시 전환 동작 확인

- [ ] **Step 3: 커밋**

```bash
git add public/pay.html
git commit -m "feat: pay.html 3-tab UI (billing/card/directCard)"
```

---

### Task 7: public/history.html — method 컬럼 추가

**Files:**
- Modify: `public/history.html`

- [ ] **Step 1: history.html의 rows 렌더링 블록 교체**

`const rows = payments.map((p) => ...` 블록 전체를 다음으로 교체:

```js
const rows = payments.map((p) => {
  const methodLabel = { billing: '빌링키', card: '일반카드', directCard: '직접입력' }[p.method] || p.method || '-';
  return `
    <tr data-tid="${p.tid}">
      <td style="font-size:0.8rem;color:#6b7280">${p.tid}</td>
      <td>${methodLabel}</td>
      <td>${p.goodsName}</td>
      <td>${p.amount.toLocaleString()}원</td>
      <td><span class="badge-${p.status}">${p.status === 'paid' ? '결제완료' : '취소됨'}</span></td>
      <td style="font-size:0.8rem;color:#6b7280">${new Date(p.createdAt).toLocaleString('ko-KR')}</td>
      <td>
        <button class="cancel-btn" data-tid="${p.tid}" ${p.status === 'cancelled' ? 'disabled' : ''}>
          ${p.status === 'cancelled' ? '취소됨' : '취소'}
        </button>
      </td>
    </tr>
  `;
}).join('');
```

- [ ] **Step 2: 테이블 헤더에 방식 컬럼 추가**

`container.innerHTML` 안의 `<thead>` 행을:

```html
<tr><th>TID</th><th>방식</th><th>상품명</th><th>금액</th><th>상태</th><th>일시</th><th>액션</th></tr>
```

- [ ] **Step 3: 브라우저에서 확인**

`http://localhost:3000/history` 접속 → "방식" 컬럼 표시 확인

- [ ] **Step 4: 커밋**

```bash
git add public/history.html
git commit -m "feat: add method column to payment history"
```

---

### Task 8: 전체 통합 확인

- [ ] **Step 1: 전체 테스트 실행**

```bash
npx jest tests/api.test.js --verbose
```

Expected: 전체 PASS (기존 8개 + 신규 5개 = 13개)

- [ ] **Step 2: 서버 기동 후 E2E 수동 확인**

```bash
node server.js
```

**directCard 흐름:**
1. `http://localhost:3000/pay?method=direct` → 직접 입력 탭 활성 확인
2. 카드번호 `4567890123456789`, 유효기간 `2612`, 생년월일 `900101`, 비밀번호 `11`, 상품명·금액 입력
3. "결제하기" → 성공 결과 + TID 표시 확인
4. `http://localhost:3000/history` → 방식 컬럼 "직접입력" 표시 확인

**card 흐름:**
1. `http://localhost:3000/pay?method=card` → 일반 카드 탭 활성 확인
2. 상품명·금액 입력 → "NicePay 결제창 열기" → 팝업 실행 확인
3. 팝업에서 샌드박스 카드 정보 입력 후 결제 완료
4. `/pay-result?status=success&tid=...` 리다이렉트 및 결과 표시 확인
5. `http://localhost:3000/history` → 방식 컬럼 "일반카드" 표시 확인

- [ ] **Step 3: 최종 커밋**

```bash
git add .
git commit -m "feat: card and directCard payment methods complete"
```
