# NicePay 빌링키 결제 데모 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** NicePay 샌드박스를 사용하여 빌링키 발급 → 결제 → 취소 → 내역 조회를 처리하는 단일 Express 서버 데모를 구축한다.

**Architecture:** 단일 `server.js`가 API 4개와 정적 HTML 3개를 서빙. 빌링키 발급은 서버사이드에서 카드 데이터를 RSA 암호화 후 NicePay REST API 직접 호출. 결제 내역은 인메모리 `payments[]` 배열로 관리. NicePay API 호출은 Node.js 18+ 내장 `fetch` 사용.

**Tech Stack:** Node.js 18+, Express 4, dotenv, crypto (built-in), Jest + supertest

---

## 파일 구조

```
test/
├── server.js            # Express 서버 + 인메모리 스토어 + 모든 API 라우트
├── package.json
├── .env                 # NicePay 키 (gitignore)
├── .env.example         # 키 템플릿
├── .gitignore
├── tests/
│   └── api.test.js      # Jest + supertest API 테스트
└── public/
    ├── index.html       # 빌링키 발급 폼
    ├── pay.html         # 결제 폼
    └── history.html     # 결제 내역 + 취소
```

---

## NicePay 샌드박스 API 참고

| 항목 | 값 |
|------|----|
| 기본 URL | `https://sandbox-api.nicepay.co.kr` |
| 빌링키 발급 | `POST /v1/subscribe/regist` |
| 빌링 결제 | `POST /v1/subscribe/{bid}/payments` |
| 결제 취소 | `POST /v1/payments/{tid}/cancel` |
| 인증 | `Authorization: Basic base64(clientId:secretKey)` |

**테스트 카드 (NicePay 샌드박스):**
- 카드번호: `4567890123456789`
- 유효기간: `2612` (YYMM)
- 생년월일: `900101`
- 비밀번호 앞 2자리: `11`

**RSA 공개키:** NicePay 샌드박스 포털 → 개발정보 → RSA 공개키에서 확인 후 `.env`에 설정.

---

### Task 1: 프로젝트 초기화

**Files:**
- Create: `package.json`
- Create: `.env.example`
- Create: `.gitignore`

- [ ] **Step 1: package.json 작성**

```json
{
  "name": "nicepay-billing-demo",
  "version": "1.0.0",
  "description": "NicePay 빌링키 결제 데모",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "test": "jest --testPathPattern=tests/"
  },
  "dependencies": {
    "dotenv": "^16.4.5",
    "express": "^4.19.2"
  },
  "devDependencies": {
    "jest": "^29.7.0",
    "supertest": "^7.0.0"
  },
  "engines": {
    "node": ">=18.0.0"
  }
}
```

- [ ] **Step 2: .env.example 작성**

```
NICEPAY_CLIENT_ID=your_sandbox_client_id
NICEPAY_SECRET_KEY=your_sandbox_secret_key
NICEPAY_RSA_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
PORT=3000
```

- [ ] **Step 3: .gitignore 작성**

```
node_modules/
.env
```

- [ ] **Step 4: .env 생성 (실제 샌드박스 키 입력)**

```bash
cp .env.example .env
# 편집기로 .env 열어 실제 키 입력
```

- [ ] **Step 5: 의존성 설치**

```bash
npm install
```

Expected output: `added N packages`

- [ ] **Step 6: 커밋**

```bash
git init
git add package.json .env.example .gitignore
git commit -m "chore: project setup with nicepay billing demo"
```

---

### Task 2: Express 서버 스켈레톤 + 인메모리 스토어

**Files:**
- Create: `server.js`

- [ ] **Step 1: server.js 기본 구조 작성**

```js
require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 인메모리 결제 내역 저장소
const payments = [];

// NicePay 설정
const NICEPAY_BASE_URL = 'https://sandbox-api.nicepay.co.kr';

function nicepayAuth() {
  const { NICEPAY_CLIENT_ID, NICEPAY_SECRET_KEY } = process.env;
  return 'Basic ' + Buffer.from(`${NICEPAY_CLIENT_ID}:${NICEPAY_SECRET_KEY}`).toString('base64');
}

function encryptCardData({ cardNo, cardExpire, cardPwd, cardBirth }) {
  const key = process.env.NICEPAY_RSA_PUBLIC_KEY;
  const plaintext = `cardNo=${cardNo}&cardExpire=${cardExpire}&cardPwd=${cardPwd}&cardBirth=${cardBirth}`;
  const encrypted = crypto.publicEncrypt(
    { key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING },
    Buffer.from(plaintext, 'utf-8')
  );
  return encrypted.toString('base64');
}

// 정적 페이지 라우트
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/pay', (req, res) => res.sendFile(path.join(__dirname, 'public', 'pay.html')));
app.get('/history', (req, res) => res.sendFile(path.join(__dirname, 'public', 'history.html')));

// 직접 실행할 때만 listen (테스트 시 포트 충돌 방지)
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`서버 실행 중: http://localhost:${PORT}`);
  });
}

module.exports = { app, payments };
```

- [ ] **Step 2: 서버 실행 확인**

```bash
node server.js
```

Expected: `서버 실행 중: http://localhost:3000`
`Ctrl+C`로 종료.

- [ ] **Step 3: 커밋**

```bash
git add server.js
git commit -m "feat: express server skeleton with in-memory store"
```

---

### Task 3: POST /api/billing/issue — 빌링키 발급

**Files:**
- Modify: `server.js` (라우트 추가)
- Create: `tests/api.test.js` (테스트 작성)

NicePay 호출: `POST /v1/subscribe/regist`
요청: `{ encData, orderId, cardQuota: "0" }`
응답: `{ resultCode: "0000", bid: "BIL..." }`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/api.test.js`:

```js
const { generateKeyPairSync } = require('crypto');
const request = require('supertest');

// 테스트용 RSA 키 쌍 생성 (실제 NicePay 키 불필요)
const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.NICEPAY_RSA_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
process.env.NICEPAY_CLIENT_ID = 'test_client_id';
process.env.NICEPAY_SECRET_KEY = 'test_secret_key';

// fetch를 모킹
global.fetch = jest.fn();

const { app, payments } = require('../server');

beforeEach(() => {
  payments.length = 0;
  jest.clearAllMocks();
});

describe('POST /api/billing/issue', () => {
  test('빌링키 발급 성공', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ resultCode: '0000', bid: 'BIL_TEST_001' }),
    });

    const res = await request(app).post('/api/billing/issue').send({
      cardNo: '4567890123456789',
      cardExpire: '2612',
      cardPwd: '11',
      cardBirth: '900101',
      orderId: 'ORDER_TEST_001',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.bid).toBe('BIL_TEST_001');
  });

  test('NicePay 오류 시 실패 응답 반환', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ resultCode: '2001', resultMsg: '카드번호 오류' }),
    });

    const res = await request(app).post('/api/billing/issue').send({
      cardNo: '0000000000000000',
      cardExpire: '2612',
      cardPwd: '11',
      cardBirth: '900101',
      orderId: 'ORDER_FAIL_001',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('카드번호 오류');
  });
});
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
npx jest tests/api.test.js --testNamePattern="POST /api/billing/issue" -t "빌링키 발급 성공"
```

Expected: FAIL (라우트 없음)

- [ ] **Step 3: server.js에 라우트 구현 (app.listen 위에 추가)**

```js
app.post('/api/billing/issue', async (req, res) => {
  const { cardNo, cardExpire, cardPwd, cardBirth, orderId } = req.body;
  try {
    const encData = encryptCardData({ cardNo, cardExpire, cardPwd, cardBirth });
    const response = await fetch(`${NICEPAY_BASE_URL}/v1/subscribe/regist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: nicepayAuth() },
      body: JSON.stringify({ encData, orderId, cardQuota: '0' }),
    });
    const data = await response.json();
    if (data.resultCode !== '0000') {
      return res.status(400).json({ success: false, message: data.resultMsg });
    }
    res.json({ success: true, bid: data.bid });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
npx jest tests/api.test.js --testNamePattern="POST /api/billing/issue"
```

Expected: PASS (2개)

- [ ] **Step 5: 커밋**

```bash
git add server.js tests/api.test.js
git commit -m "feat: POST /api/billing/issue billing key registration"
```

---

### Task 4: POST /api/payment/charge — 빌링 결제

**Files:**
- Modify: `server.js`
- Modify: `tests/api.test.js`

NicePay 호출: `POST /v1/subscribe/{bid}/payments`
요청: `{ orderId, amount, goodsName, cardQuota: "0", useShopInterest: false }`
응답: `{ resultCode: "0000", tid: "NI...", amount }`

- [ ] **Step 1: 테스트 추가 (tests/api.test.js에 append)**

```js
describe('POST /api/payment/charge', () => {
  test('결제 성공 후 payments에 저장', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        resultCode: '0000',
        tid: 'NI_TID_001',
        orderId: 'ORDER_PAY_001',
        amount: 10000,
      }),
    });

    const res = await request(app).post('/api/payment/charge').send({
      bid: 'BIL_TEST_001',
      amount: 10000,
      orderId: 'ORDER_PAY_001',
      goodsName: '테스트상품',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.tid).toBe('NI_TID_001');
    expect(payments).toHaveLength(1);
    expect(payments[0].status).toBe('paid');
  });

  test('NicePay 오류 시 실패 응답 반환', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ resultCode: '3001', resultMsg: '빌링키 오류' }),
    });

    const res = await request(app).post('/api/payment/charge').send({
      bid: 'INVALID_BID',
      amount: 10000,
      orderId: 'ORDER_FAIL_002',
      goodsName: '테스트상품',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(payments).toHaveLength(0);
  });
});
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
npx jest tests/api.test.js --testNamePattern="POST /api/payment/charge"
```

Expected: FAIL

- [ ] **Step 3: server.js에 라우트 구현 (billing/issue 라우트 아래에 추가)**

```js
app.post('/api/payment/charge', async (req, res) => {
  const { bid, amount, orderId, goodsName } = req.body;
  try {
    const response = await fetch(`${NICEPAY_BASE_URL}/v1/subscribe/${bid}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: nicepayAuth() },
      body: JSON.stringify({ orderId, amount, goodsName, cardQuota: '0', useShopInterest: false }),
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
      bid,
      status: 'paid',
      createdAt: new Date().toISOString(),
    });
    res.json({ success: true, tid: data.tid, amount: data.amount, orderId: data.orderId });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
npx jest tests/api.test.js --testNamePattern="POST /api/payment/charge"
```

Expected: PASS (2개)

- [ ] **Step 5: 커밋**

```bash
git add server.js tests/api.test.js
git commit -m "feat: POST /api/payment/charge subscribe billing payment"
```

---

### Task 5: POST /api/payment/cancel — 결제 취소

**Files:**
- Modify: `server.js`
- Modify: `tests/api.test.js`

NicePay 호출: `POST /v1/payments/{tid}/cancel`
요청: `{ reason, cancelAmt }`
응답: `{ resultCode: "0000", cancelAmt }`

- [ ] **Step 1: 테스트 추가**

```js
describe('POST /api/payment/cancel', () => {
  test('결제 취소 성공 후 status 업데이트', async () => {
    payments.push({
      tid: 'NI_TID_CANCEL',
      orderId: 'ORDER_CANCEL_001',
      amount: 5000,
      goodsName: '취소테스트',
      bid: 'BIL_TEST_002',
      status: 'paid',
      createdAt: new Date().toISOString(),
    });

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ resultCode: '0000', cancelAmt: 5000 }),
    });

    const res = await request(app).post('/api/payment/cancel').send({
      tid: 'NI_TID_CANCEL',
      reason: '고객요청',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.cancelAmount).toBe(5000);
    expect(payments[0].status).toBe('cancelled');
  });

  test('존재하지 않는 tid 취소 시 404 반환', async () => {
    const res = await request(app).post('/api/payment/cancel').send({
      tid: 'NONEXISTENT_TID',
      reason: '오류테스트',
    });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
npx jest tests/api.test.js --testNamePattern="POST /api/payment/cancel"
```

Expected: FAIL

- [ ] **Step 3: server.js에 라우트 구현**

```js
app.post('/api/payment/cancel', async (req, res) => {
  const { tid, reason } = req.body;
  const payment = payments.find((p) => p.tid === tid);
  if (!payment) {
    return res.status(404).json({ success: false, message: '결제 내역을 찾을 수 없습니다.' });
  }
  try {
    const response = await fetch(`${NICEPAY_BASE_URL}/v1/payments/${tid}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: nicepayAuth() },
      body: JSON.stringify({ reason, cancelAmt: payment.amount }),
    });
    const data = await response.json();
    if (data.resultCode !== '0000') {
      return res.status(400).json({ success: false, message: data.resultMsg });
    }
    payment.status = 'cancelled';
    res.json({ success: true, tid, cancelAmount: data.cancelAmt });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
```

- [ ] **Step 4: 테스트 실행 → 통과 확인**

```bash
npx jest tests/api.test.js --testNamePattern="POST /api/payment/cancel"
```

Expected: PASS (2개)

- [ ] **Step 5: 커밋**

```bash
git add server.js tests/api.test.js
git commit -m "feat: POST /api/payment/cancel payment cancellation"
```

---

### Task 6: GET /api/payment/history — 결제 내역 조회

**Files:**
- Modify: `server.js`
- Modify: `tests/api.test.js`

- [ ] **Step 1: 테스트 추가**

```js
describe('GET /api/payment/history', () => {
  test('빈 목록 반환', async () => {
    const res = await request(app).get('/api/payment/history');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('저장된 결제 목록 반환', async () => {
    payments.push({
      tid: 'NI_HIST_001',
      orderId: 'ORDER_HIST_001',
      amount: 3000,
      goodsName: '내역테스트',
      bid: 'BIL_HIST',
      status: 'paid',
      createdAt: '2026-05-12T00:00:00.000Z',
    });

    const res = await request(app).get('/api/payment/history');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].tid).toBe('NI_HIST_001');
    expect(res.body[0].status).toBe('paid');
  });
});
```

- [ ] **Step 2: 테스트 실행 → 실패 확인**

```bash
npx jest tests/api.test.js --testNamePattern="GET /api/payment/history"
```

Expected: FAIL

- [ ] **Step 3: server.js에 라우트 구현**

```js
app.get('/api/payment/history', (req, res) => {
  res.json(payments);
});
```

- [ ] **Step 4: 전체 테스트 실행 → 모두 통과 확인**

```bash
npx jest tests/api.test.js
```

Expected: PASS (모든 테스트)

- [ ] **Step 5: 커밋**

```bash
git add server.js tests/api.test.js
git commit -m "feat: GET /api/payment/history payment history endpoint"
```

---

### Task 7: public/index.html — 빌링키 발급 페이지

**Files:**
- Create: `public/index.html`

- [ ] **Step 1: index.html 작성**

```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>빌링키 발급 - NicePay 데모</title>
  <style>
    body { font-family: sans-serif; max-width: 480px; margin: 60px auto; padding: 0 20px; }
    h1 { font-size: 1.4rem; margin-bottom: 24px; }
    label { display: block; margin-bottom: 4px; font-size: 0.9rem; color: #555; }
    input { width: 100%; padding: 10px; margin-bottom: 16px; border: 1px solid #ccc; border-radius: 6px; box-sizing: border-box; font-size: 1rem; }
    button { width: 100%; padding: 12px; background: #2563eb; color: #fff; border: none; border-radius: 6px; font-size: 1rem; cursor: pointer; }
    button:disabled { background: #93c5fd; cursor: not-allowed; }
    #result { margin-top: 16px; padding: 12px; border-radius: 6px; font-size: 0.9rem; }
    .success { background: #d1fae5; color: #065f46; }
    .error { background: #fee2e2; color: #991b1b; }
    nav { margin-bottom: 24px; font-size: 0.9rem; }
    nav a { margin-right: 12px; color: #2563eb; }
  </style>
</head>
<body>
  <nav><a href="/">빌링키 발급</a><a href="/pay">결제</a><a href="/history">결제 내역</a></nav>
  <h1>빌링키 발급</h1>
  <form id="billingForm">
    <label>카드번호</label>
    <input type="text" id="cardNo" placeholder="4567890123456789" maxlength="16" required>
    <label>유효기간 (YYMM)</label>
    <input type="text" id="cardExpire" placeholder="2612" maxlength="4" required>
    <label>생년월일 6자리 (개인) / 사업자번호 10자리 (법인)</label>
    <input type="text" id="cardBirth" placeholder="900101" maxlength="10" required>
    <label>비밀번호 앞 2자리</label>
    <input type="password" id="cardPwd" placeholder="11" maxlength="2" required>
    <button type="submit" id="submitBtn">빌링키 발급</button>
  </form>
  <div id="result"></div>

  <script>
    document.getElementById('billingForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('submitBtn');
      const resultEl = document.getElementById('result');
      btn.disabled = true;
      btn.textContent = '처리 중...';
      resultEl.className = '';
      resultEl.textContent = '';

      const orderId = 'BILL_' + Date.now();
      try {
        const res = await fetch('/api/billing/issue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cardNo: document.getElementById('cardNo').value.trim(),
            cardExpire: document.getElementById('cardExpire').value.trim(),
            cardBirth: document.getElementById('cardBirth').value.trim(),
            cardPwd: document.getElementById('cardPwd').value.trim(),
            orderId,
          }),
        });
        const data = await res.json();
        if (data.success) {
          resultEl.className = 'success';
          resultEl.textContent = `빌링키 발급 성공! BID: ${data.bid}`;
          setTimeout(() => {
            window.location.href = `/pay?bid=${encodeURIComponent(data.bid)}`;
          }, 1200);
        } else {
          resultEl.className = 'error';
          resultEl.textContent = `오류: ${data.message}`;
        }
      } catch (err) {
        resultEl.className = 'error';
        resultEl.textContent = `네트워크 오류: ${err.message}`;
      } finally {
        btn.disabled = false;
        btn.textContent = '빌링키 발급';
      }
    });
  </script>
</body>
</html>
```

- [ ] **Step 2: 브라우저에서 확인**

```bash
node server.js
```

`http://localhost:3000`을 열어 폼이 렌더링되는지 확인.

- [ ] **Step 3: 커밋**

```bash
git add public/index.html
git commit -m "feat: billing key issuance form page"
```

---

### Task 8: public/pay.html — 결제 페이지

**Files:**
- Create: `public/pay.html`

- [ ] **Step 1: pay.html 작성**

```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>결제 - NicePay 데모</title>
  <style>
    body { font-family: sans-serif; max-width: 480px; margin: 60px auto; padding: 0 20px; }
    h1 { font-size: 1.4rem; margin-bottom: 24px; }
    label { display: block; margin-bottom: 4px; font-size: 0.9rem; color: #555; }
    input { width: 100%; padding: 10px; margin-bottom: 16px; border: 1px solid #ccc; border-radius: 6px; box-sizing: border-box; font-size: 1rem; }
    .bid-box { background: #f3f4f6; padding: 12px; border-radius: 6px; margin-bottom: 20px; font-size: 0.85rem; word-break: break-all; }
    button { width: 100%; padding: 12px; background: #16a34a; color: #fff; border: none; border-radius: 6px; font-size: 1rem; cursor: pointer; }
    button:disabled { background: #86efac; cursor: not-allowed; }
    #result { margin-top: 16px; padding: 12px; border-radius: 6px; font-size: 0.9rem; }
    .success { background: #d1fae5; color: #065f46; }
    .error { background: #fee2e2; color: #991b1b; }
    nav { margin-bottom: 24px; font-size: 0.9rem; }
    nav a { margin-right: 12px; color: #2563eb; }
    a.link { color: #2563eb; font-size: 0.9rem; }
  </style>
</head>
<body>
  <nav><a href="/">빌링키 발급</a><a href="/pay">결제</a><a href="/history">결제 내역</a></nav>
  <h1>빌링 결제</h1>
  <div class="bid-box">
    <strong>빌링키 (BID):</strong> <span id="bidDisplay">—</span>
  </div>
  <form id="payForm">
    <label>상품명</label>
    <input type="text" id="goodsName" placeholder="테스트 상품" required>
    <label>결제 금액 (원)</label>
    <input type="number" id="amount" placeholder="10000" min="100" required>
    <button type="submit" id="submitBtn">결제하기</button>
  </form>
  <div id="result"></div>

  <script>
    const params = new URLSearchParams(window.location.search);
    const bid = params.get('bid') || '';
    document.getElementById('bidDisplay').textContent = bid || '(빌링키 없음 — 먼저 발급해주세요)';

    document.getElementById('payForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!bid) {
        alert('빌링키가 없습니다. 먼저 빌링키를 발급해주세요.');
        return;
      }
      const btn = document.getElementById('submitBtn');
      const resultEl = document.getElementById('result');
      btn.disabled = true;
      btn.textContent = '결제 처리 중...';
      resultEl.className = '';
      resultEl.textContent = '';

      const orderId = 'PAY_' + Date.now();
      try {
        const res = await fetch('/api/payment/charge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bid,
            orderId,
            amount: Number(document.getElementById('amount').value),
            goodsName: document.getElementById('goodsName').value.trim(),
          }),
        });
        const data = await res.json();
        if (data.success) {
          resultEl.className = 'success';
          resultEl.innerHTML = `
            결제 성공!<br>
            TID: ${data.tid}<br>
            주문번호: ${data.orderId}<br>
            금액: ${data.amount.toLocaleString()}원<br><br>
            <a class="link" href="/history">결제 내역 보기 →</a>
          `;
        } else {
          resultEl.className = 'error';
          resultEl.textContent = `오류: ${data.message}`;
        }
      } catch (err) {
        resultEl.className = 'error';
        resultEl.textContent = `네트워크 오류: ${err.message}`;
      } finally {
        btn.disabled = false;
        btn.textContent = '결제하기';
      }
    });
  </script>
</body>
</html>
```

- [ ] **Step 2: 브라우저에서 확인**

`http://localhost:3000/pay?bid=TEST_BID`를 열어 폼이 렌더링되고 BID가 표시되는지 확인.

- [ ] **Step 3: 커밋**

```bash
git add public/pay.html
git commit -m "feat: billing payment form page"
```

---

### Task 9: public/history.html — 결제 내역 페이지

**Files:**
- Create: `public/history.html`

- [ ] **Step 1: history.html 작성**

```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>결제 내역 - NicePay 데모</title>
  <style>
    body { font-family: sans-serif; max-width: 800px; margin: 60px auto; padding: 0 20px; }
    h1 { font-size: 1.4rem; margin-bottom: 24px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    th { background: #f3f4f6; padding: 10px 12px; text-align: left; border-bottom: 2px solid #e5e7eb; }
    td { padding: 10px 12px; border-bottom: 1px solid #e5e7eb; vertical-align: middle; }
    tr:hover td { background: #f9fafb; }
    .badge-paid { background: #d1fae5; color: #065f46; padding: 2px 8px; border-radius: 9999px; font-size: 0.8rem; }
    .badge-cancelled { background: #fee2e2; color: #991b1b; padding: 2px 8px; border-radius: 9999px; font-size: 0.8rem; }
    button.cancel-btn { padding: 4px 12px; background: #ef4444; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 0.85rem; }
    button.cancel-btn:disabled { background: #fca5a5; cursor: not-allowed; }
    .empty { color: #9ca3af; text-align: center; padding: 40px 0; }
    nav { margin-bottom: 24px; font-size: 0.9rem; }
    nav a { margin-right: 12px; color: #2563eb; }
  </style>
</head>
<body>
  <nav><a href="/">빌링키 발급</a><a href="/pay">결제</a><a href="/history">결제 내역</a></nav>
  <h1>결제 내역</h1>
  <div id="tableContainer"></div>

  <script>
    async function loadHistory() {
      const container = document.getElementById('tableContainer');
      try {
        const res = await fetch('/api/payment/history');
        const payments = await res.json();

        if (payments.length === 0) {
          container.innerHTML = '<p class="empty">결제 내역이 없습니다.</p>';
          return;
        }

        const rows = payments.map((p) => `
          <tr data-tid="${p.tid}">
            <td style="font-size:0.8rem;color:#6b7280">${p.tid}</td>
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
        `).join('');

        container.innerHTML = `
          <table>
            <thead>
              <tr><th>TID</th><th>상품명</th><th>금액</th><th>상태</th><th>일시</th><th>액션</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        `;

        container.querySelectorAll('.cancel-btn:not([disabled])').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const tid = btn.dataset.tid;
            if (!confirm(`TID ${tid} 결제를 취소하시겠습니까?`)) return;
            btn.disabled = true;
            btn.textContent = '처리 중...';
            try {
              const res = await fetch('/api/payment/cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tid, reason: '고객요청' }),
              });
              const data = await res.json();
              if (data.success) {
                alert(`취소 완료. 취소금액: ${data.cancelAmount.toLocaleString()}원`);
                loadHistory();
              } else {
                alert(`취소 실패: ${data.message}`);
                btn.disabled = false;
                btn.textContent = '취소';
              }
            } catch (err) {
              alert(`네트워크 오류: ${err.message}`);
              btn.disabled = false;
              btn.textContent = '취소';
            }
          });
        });
      } catch (err) {
        container.innerHTML = `<p class="empty">오류: ${err.message}</p>`;
      }
    }

    loadHistory();
  </script>
</body>
</html>
```

- [ ] **Step 2: 브라우저에서 확인**

`http://localhost:3000/history`를 열어 "결제 내역이 없습니다." 메시지가 표시되는지 확인.

- [ ] **Step 3: 커밋**

```bash
git add public/history.html
git commit -m "feat: payment history page with cancel button"
```

---

### Task 10: 전체 통합 확인

- [ ] **Step 1: 전체 테스트 실행**

```bash
npx jest tests/api.test.js --verbose
```

Expected: 모든 테스트 PASS

- [ ] **Step 2: 서버 기동 후 E2E 흐름 수동 확인**

```bash
node server.js
```

1. `http://localhost:3000` → 카드 정보 입력 → 빌링키 발급 → `pay.html?bid=...`으로 이동 확인
2. 상품명 + 금액 입력 → 결제하기 → 성공 결과 + TID 표시 확인
3. `http://localhost:3000/history` → 결제 내역 테이블 표시 확인
4. "취소" 버튼 클릭 → 취소됨 상태로 업데이트 확인

- [ ] **Step 3: 최종 커밋**

```bash
git add .
git commit -m "feat: nicepay billing demo complete"
```

---

## 실행 방법 요약

```bash
npm install
cp .env.example .env
# .env에 실제 NicePay 샌드박스 키 입력
node server.js
# http://localhost:3000 접속
```

## NicePay 샌드박스 키 발급

1. https://sandbox-api.nicepay.co.kr 접속
2. 개발자 계정 생성
3. 클라이언트 ID / 시크릿 키 / RSA 공개키 확인
4. `.env`에 설정
