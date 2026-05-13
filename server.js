require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public')));

// 인메모리 결제 내역 저장소
const payments = [];

// NicePay 설정
const NICEPAY_BASE_URL = 'https://sandbox-api.nicepay.co.kr';

function nicepayAuth() {
  const { NICEPAY_CLIENT_ID, NICEPAY_SECRET_KEY } = process.env;
  return 'Basic ' + Buffer.from(`${NICEPAY_CLIENT_ID}:${NICEPAY_SECRET_KEY}`).toString('base64');
}

// AES-128-ECB 암호화 (NicePay 스펙)
// 키: SecretKey 앞 16자리, 결과: Hex 인코딩
function encryptCardData({ cardNo, expYear, expMonth, idNo, cardPw }) {
  const secretKey = process.env.NICEPAY_SECRET_KEY;
  const key = Buffer.from(secretKey.substring(0, 16), 'utf-8');
  const plaintext = `cardNo=${cardNo}&expYear=${expYear}&expMonth=${expMonth}&idNo=${idNo}&cardPw=${cardPw}`;
  const cipher = crypto.createCipheriv('aes-128-ecb', key, Buffer.alloc(0));
  const encrypted = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf-8')), cipher.final()]);
  return encrypted.toString('hex');
}

// API: 설정 조회
app.get('/api/config', (req, res) => {
  res.json({ clientId: process.env.NICEPAY_CLIENT_ID });
});

// 정적 페이지 라우트
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/pay', (req, res) => res.sendFile(path.join(__dirname, 'public', 'pay.html')));
app.get('/history', (req, res) => res.sendFile(path.join(__dirname, 'public', 'history.html')));
app.get('/pay-result', (req, res) => res.sendFile(path.join(__dirname, 'public', 'pay-result.html')));

// API: 빌링키 발급
app.post('/api/billing/issue', async (req, res) => {
  const { cardNo, expYear, expMonth, idNo, cardPw, orderId } = req.body;
  try {
    const encData = encryptCardData({ cardNo, expYear, expMonth, idNo, cardPw });
    const response = await fetch(`${NICEPAY_BASE_URL}/v1/subscribe/regist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: nicepayAuth() },
      body: JSON.stringify({ encData, orderId }),
    });
    const data = await response.json();
    const resultCode = data.resultCode || data.ResultCode;
    const resultMsg = data.resultMsg || data.ResultMsg;
    const bid = data.bid || data.BID;
    if (resultCode !== '0000') {
      return res.status(400).json({ success: false, message: resultMsg });
    }
    res.json({ success: true, bid });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// API: 빌링키로 결제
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
      method: 'billing',
      status: 'paid',
      createdAt: new Date().toISOString(),
    });
    res.json({ success: true, tid: data.tid, amount: data.amount, orderId: data.orderId });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// API: 결제 취소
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

// API: 직접 카드 결제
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

// API: 카드 팝업 승인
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

// API: 결제 내역 조회
app.get('/api/payment/history', (req, res) => {
  res.json(payments);
});

// 직접 실행할 때만 listen (테스트 시 포트 충돌 방지)
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`서버 실행 중: http://localhost:${PORT}`);
  });
}

module.exports = { app, payments };
