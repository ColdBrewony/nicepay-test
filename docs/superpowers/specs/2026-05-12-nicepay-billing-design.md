# NicePay 빌링키 결제 데모 — 설계 문서

**날짜**: 2026-05-12  
**스택**: Node.js (Express) + HTML/Vanilla JS  
**환경**: NicePay 샌드박스

---

## 1. 개요

NicePay 빌링키 발급 → 빌링키 결제 → 결제 취소 → 결제 내역 조회를 포함하는 최소 데모 시스템. 단일 Express 서버가 API와 정적 파일을 모두 서빙하며, 결제 내역은 인메모리 배열에 저장한다.

---

## 2. 아키텍처

```
[브라우저]
  │
  ├─ GET /          → public/index.html   (빌링키 발급 폼)
  ├─ GET /pay       → public/pay.html    (결제 폼)
  ├─ GET /history   → public/history.html (결제 내역)
  │
  └─ API (Express)
       ├─ POST /api/billing/issue        빌링키 발급
       ├─ POST /api/payment/charge       빌링키로 결제
       ├─ POST /api/payment/cancel       결제 취소
       └─ GET  /api/payment/history      결제 내역 조회

[NicePay 샌드박스]  ← Express 서버가 직접 호출
```

### 인메모리 저장소

`payments[]` 배열로 결제 건을 관리한다:

```js
{
  tid: string,        // 나이스페이 거래 ID
  orderId: string,    // 주문 ID (클라이언트 생성)
  amount: number,
  goodsName: string,
  bid: string,        // 빌링키
  status: 'paid' | 'cancelled',
  createdAt: string   // ISO 8601
}
```

---

## 3. 빌링 흐름

1. 프론트에서 카드 정보 입력
2. 나이스페이 JS SDK → 나이스페이 서버에 빌링키 발급 요청
3. 나이스페이가 `bid`(빌링키)를 프론트에 반환
4. 프론트가 `bid`를 백엔드 `POST /api/billing/issue`로 전달 (저장/확인용)
5. 프론트가 `pay.html?bid=...`로 이동
6. 사용자가 금액/상품명 입력 후 결제 요청
7. 백엔드가 나이스페이 REST API에 `bid + amount`로 결제 호출
8. 결과를 `payments[]`에 저장하고 응답

---

## 4. API 명세

### `POST /api/billing/issue`
빌링키 확인 및 저장.

| 항목 | 내용 |
|------|------|
| 요청 | `{ bid: string }` |
| 응답 | `{ success: true, bid: string }` |
| 오류 | `{ success: false, message: string }` |

### `POST /api/payment/charge`
빌링키로 결제 실행.

| 항목 | 내용 |
|------|------|
| 요청 | `{ bid, amount, orderId, goodsName }` |
| 응답 | `{ success, tid, amount, orderId }` |
| 오류 | `{ success: false, message: string }` |

나이스페이 호출: `POST https://sandbox-api.nicepay.co.kr/v1/payments/subscribe/{bid}`  
인증: `Authorization: Basic base64(clientId:secretKey)`

### `POST /api/payment/cancel`
결제 취소.

| 항목 | 내용 |
|------|------|
| 요청 | `{ tid, reason }` |
| 응답 | `{ success, tid, cancelAmount }` |
| 오류 | `{ success: false, message: string }` |

나이스페이 호출: `POST https://sandbox-api.nicepay.co.kr/v1/payments/{tid}/cancel`

### `GET /api/payment/history`
전체 결제 내역 반환.

| 항목 | 내용 |
|------|------|
| 응답 | `Payment[]` (최신순) |

---

## 5. 프론트엔드 페이지

### `public/index.html` — 빌링키 발급
- 카드번호, 유효기간(YYMM), 생년월일(6자리), 비밀번호 앞 2자리 입력 폼
- 나이스페이 JS SDK(`https://sandbox-pay.nicepay.co.kr/v1/js/`) 로드
- "빌링키 발급" 버튼 → SDK 호출 → `bid` 수신
- 성공 시 `pay.html?bid={bid}`로 이동

### `public/pay.html` — 결제
- URL에서 `bid` 읽어 표시
- 상품명, 금액 입력
- "결제하기" → `POST /api/payment/charge`
- 결제 결과(성공/실패) 표시 + `history.html` 링크

### `public/history.html` — 결제 내역
- 페이지 로드 시 `GET /api/payment/history` 호출
- 결제 목록을 테이블로 렌더링 (tid, 상품명, 금액, 상태, 일시)
- 각 행에 "취소" 버튼 → `POST /api/payment/cancel`
- `status === 'cancelled'`인 행은 버튼 비활성화

---

## 6. 파일 구조

```
test/
├── server.js           # Express 서버 + 모든 API 라우트
├── package.json
├── .env                # 나이스페이 키 (gitignore)
├── .env.example        # 키 템플릿
└── public/
    ├── index.html
    ├── pay.html
    └── history.html
```

---

## 7. 환경변수 (`.env`)

```
NICEPAY_CLIENT_ID=your_client_id
NICEPAY_SECRET_KEY=your_secret_key
PORT=3000
```

---

## 8. 의존성

```json
{
  "express": "^4.18.x",
  "dotenv": "^16.x",
  "node-fetch": "^3.x"
}
```

---

## 9. 범위 외 (이번 데모에 포함하지 않음)

- 사용자 인증/세션
- 데이터베이스 영속화
- 빌링키 다건 관리 (고객별 카드 목록)
- 웹훅(NicePay → 서버) 처리
- 프로덕션 보안 강화 (rate limit, input validation 등)
