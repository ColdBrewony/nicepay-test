# NicePay card / directCard 결제 추가 — 설계 문서

**날짜**: 2026-05-14
**스택**: Node.js (Express) + HTML/Vanilla JS
**환경**: NicePay 샌드박스
**전제**: 기존 빌링키 결제 데모(`server.js`, `public/pay.html`) 위에 추가 구현

---

## 1. 개요

기존 빌링키(`billing`) 결제 외에 두 가지 결제 방식을 추가한다.

| method | 방식 | 설명 |
|--------|------|------|
| `card` | NicePay JS SDK 팝업 | AUTHNICE.requestPay()로 팝업 실행, 서버가 authToken으로 승인 |
| `directCard` | 직접 카드 입력 | 카드 정보를 직접 입력받아 서버에서 AES-128-ECB 암호화 후 NicePay 직접 호출 |

---

## 2. 아키텍처 변경

### 추가 라우트

```
[브라우저]
  ├─ GET /pay?method=card      → public/pay.html (card 탭 활성)
  ├─ GET /pay?method=direct    → public/pay.html (directCard 탭 활성)
  │
  └─ API (Express)
       ├─ POST /api/payment/card/approve   card 팝업 승인 처리
       └─ POST /api/payment/direct         directCard 직접 결제
```

### 기존 라우트 유지

```
GET  /pay                      → 기본 빌링키 탭
POST /api/billing/issue
POST /api/payment/charge
POST /api/payment/cancel
GET  /api/payment/history
```

### 인메모리 저장소 변경

기존 `payments[]` 항목에 `method` 필드 추가:

```js
{
  tid: string,
  orderId: string,
  amount: number,
  goodsName: string,
  bid: string | null,       // card/directCard는 null
  method: 'billing' | 'card' | 'directCard',
  status: 'paid' | 'cancelled',
  createdAt: string
}
```

---

## 3. 결제 흐름

### 3-1. card (표준 결제창)

```
브라우저                           서버                         NicePay 샌드박스
   │                               │                                 │
   │  상품명·금액 입력               │                                 │
   │  AUTHNICE.requestPay()        │                                 │
   │─────────────────────────────────────────────────────────────────▶│ 팝업 실행
   │                               │                                 │ 카드 인증
   │◀─────────────────────────────────────────────────────────────────│ authToken 반환
   │                               │                                 │
   │  POST /api/payment/card/approve { authToken, orderId, amount }  │
   │──────────────────────────────▶│                                 │
   │                               │  POST /v1/payments/{authToken}  │
   │                               │────────────────────────────────▶│
   │                               │◀────────────────────────────────│ resultCode, tid
   │◀──────────────────────────────│ { success, tid, amount }        │
```

**AUTHNICE.requestPay() 파라미터:**

```js
AUTHNICE.requestPay({
  clientId: '<env.NICEPAY_CLIENT_ID>',
  method: 'card',
  orderId: 'PAY_' + Date.now(),
  amount: Number,
  goodsName: String,
  returnUrl: '/api/payment/card/approve',  // POST로 authToken 전달
});
```

> NicePay 샌드박스 SDK: `https://sandbox-pay.nicepay.co.kr/v1/js/`

**서버 승인 처리 (`POST /api/payment/card/approve`):**
- NicePay가 returnUrl로 `authToken`, `orderId`, `amount` POST 전송
- 서버가 `POST /v1/payments/{authToken}` 호출 (Basic 인증)
- 결과를 `payments[]`에 저장 (`method: 'card'`)
- 완료 후 `/pay-result?tid=...&status=success` 또는 `/pay-result?status=fail&message=...`로 리다이렉트

### 3-2. directCard (직접 카드 입력)

```
브라우저                           서버                         NicePay 샌드박스
   │                               │                                 │
   │  카드정보 입력                   │                                 │
   │  POST /api/payment/direct      │                                 │
   │──────────────────────────────▶│                                 │
   │                               │  AES-128-ECB 암호화              │
   │                               │  POST /v1/payments              │
   │                               │────────────────────────────────▶│
   │                               │◀────────────────────────────────│ resultCode, tid
   │◀──────────────────────────────│ { success, tid, amount }        │
```

**요청 body:**

```js
{
  cardNo, expYear, expMonth, idNo, cardPw,  // 카드 정보
  orderId, amount, goodsName                // 결제 정보
}
```

**서버 처리:**
- `encryptCardData()` (기존 함수 재사용)로 AES-128-ECB 암호화
- `POST /v1/payments` 호출: `{ encData, orderId, amount, goodsName, cardQuota: '0' }`
- 결과를 `payments[]`에 저장 (`method: 'directCard'`)

---

## 4. API 명세

### `GET /api/config`

브라우저에서 NicePay SDK 초기화에 필요한 공개 설정값 반환.

| 항목 | 내용 |
|------|------|
| 응답 | `{ clientId: string }` |

> `clientId`는 클라이언트 사이드 공개값이므로 노출 무방.

### `POST /api/payment/card/approve`

NicePay SDK가 returnUrl로 폼 POST 호출하는 엔드포인트.

| 항목 | 내용 |
|------|------|
| 요청 Content-Type | `application/x-www-form-urlencoded` (NicePay 전송 형식) |
| 요청 필드 | `authToken`, `orderId`, `amount` |
| 처리 | `POST /v1/payments/{authToken}` 승인 호출 |
| 성공 | `/pay-result?tid=...&status=success` 리다이렉트 |
| 실패 | `/pay-result?status=fail&message=...` 리다이렉트 |

> `express.urlencoded({ extended: false })` 미들웨어 필요.

### `POST /api/payment/direct`

| 항목 | 내용 |
|------|------|
| 요청 | `{ cardNo, expYear, expMonth, idNo, cardPw, orderId, amount, goodsName }` |
| 처리 | AES-128-ECB 암호화 → `POST /v1/payments` 호출 |
| 응답 | `{ success, tid, amount, orderId }` |
| 오류 | `{ success: false, message: string }` |

NicePay 호출: `POST https://sandbox-api.nicepay.co.kr/v1/payments`

---

## 5. 프론트엔드 변경

### `public/pay.html` — 탭 방식으로 확장

세 개 탭을 상단에 표시:

```
[빌링키 결제] [일반 카드(card)] [직접 입력(directCard)]
```

- URL query `?method=card` 또는 `?method=direct`로 초기 탭 결정
- 기본값(쿼리 없음): 빌링키 탭 (기존 동작 유지)

**card 탭 UI:**
- 상품명, 금액 입력
- "결제하기" → `AUTHNICE.requestPay()` 호출
- NicePay SDK 스크립트 조건부 로드 (card 탭 선택 시)

**directCard 탭 UI:**
- 카드번호, 유효기간(YYMM), 생년월일/사업자번호, 비밀번호 앞 2자리, 상품명, 금액 입력
- "결제하기" → `POST /api/payment/direct`

### `public/pay-result.html` — card 승인 결과 페이지 (신규)

card 방식은 서버 리다이렉트가 필요하므로 별도 결과 페이지:
- URL 파라미터(`tid`, `status`, `message`)로 성공/실패 표시
- "결제 내역 보기" 링크

### `public/history.html` — method 컬럼 추가

기존 테이블에 `method` 컬럼 추가:
- `billing` → "빌링키"
- `card` → "일반카드"
- `directCard` → "직접입력"

---

## 6. 파일 변경 목록

| 파일 | 변경 |
|------|------|
| `server.js` | `GET /api/config`, `POST /api/payment/card/approve`, `POST /api/payment/direct` 추가; `express.urlencoded()` 미들웨어 추가; payments 저장 시 `method` 필드 추가 |
| `public/pay.html` | 탭 UI + card/directCard 탭 구현; NicePay SDK 조건부 로드 |
| `public/pay-result.html` | 신규 생성 — card 결제 결과 표시 |
| `public/history.html` | method 컬럼 추가 |
| `tests/api.test.js` | 신규 엔드포인트 테스트 추가 |

---

## 7. NicePay 샌드박스 API 참고

| 항목 | 값 |
|------|----|
| directCard 결제 | `POST /v1/payments` |
| card 팝업 승인 | `POST /v1/payments/{authToken}` |
| SDK URL | `https://sandbox-pay.nicepay.co.kr/v1/js/` |

---

## 8. 범위 외

- card 방식의 가상계좌, 계좌이체 등 다른 method
- 실패 재시도 UI
- 웹훅 처리
