const request = require('supertest');

// AES-128 키는 16바이트여야 함 (SecretKey 앞 16자리 사용)
process.env.NICEPAY_CLIENT_ID = 'test_client_id';
process.env.NICEPAY_SECRET_KEY = 'test1234567890ab'; // 16자리 테스트 키

// fetch를 모킹
global.fetch = jest.fn();

const { app, payments } = require('../server');

beforeEach(() => {
  payments.length = 0;
  jest.clearAllMocks();
});

// ─── 빌링키 발급 ────────────────────────────────────────────────────────────

describe('POST /api/billing/issue', () => {
  test('빌링키 발급 성공', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ resultCode: '0000', bid: 'BIL_TEST_001' }),
    });

    const res = await request(app).post('/api/billing/issue').send({
      cardNo: '4567890123456789',
      expYear: '26',
      expMonth: '12',
      idNo: '900101',
      cardPw: '11',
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
      expYear: '26',
      expMonth: '12',
      idNo: '900101',
      cardPw: '11',
      orderId: 'ORDER_FAIL_001',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('카드번호 오류');
  });
});

// ─── 빌링 결제 ──────────────────────────────────────────────────────────────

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
    expect(payments[0].method).toBe('billing');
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

// ─── 결제 취소 ──────────────────────────────────────────────────────────────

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

// ─── 결제 내역 ──────────────────────────────────────────────────────────────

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

// ─── 설정 ────────────────────────────────────────────────────────────────────

describe('GET /api/config', () => {
  test('clientId 반환', async () => {
    const res = await request(app).get('/api/config');
    expect(res.status).toBe(200);
    expect(res.body.clientId).toBe('test_client_id');
  });
});

// ─── 직접 결제 ──────────────────────────────────────────────────────────────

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

// ─── 카드 팝업 승인 ──────────────────────────────────────────────────────────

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
