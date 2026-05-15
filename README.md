# nicepay-billing-demo

NicePay 결제 API 연동 데모 (빌링키 / 카드 / 직접 카드 결제)

## 요구사항

- Node.js 18 이상

## 설치

```bash
npm install
```

## 환경 변수

`.env.example`을 복사해 `.env`를 만들고 값을 채운다.

```bash
cp .env.example .env
```

| 변수 | 설명 |
|------|------|
| `NICEPAY_CLIENT_ID` | NicePay 클라이언트 ID |
| `NICEPAY_SECRET_KEY` | NicePay 시크릿 키 |
| `PORT` | 서버 포트 (기본 3000) |

> 샌드박스 키는 NicePay 개발자센터에서 발급.

## 실행

```bash
npm start
# http://localhost:3000
```

## 페이지

| 경로 | 설명 |
|------|------|
| `/` | 빌링키 발급 |
| `/pay` | 결제 (빌링 / 카드 팝업 / 직접 카드 3탭) |
| `/history` | 결제 내역 |

## 결제 흐름

```
빌링키 발급 (/) → 빌링 결제 (/pay > 빌링 탭)
카드 팝업 결제  → NicePay JS SDK → /api/payment/card/approve → /pay-result
직접 카드 결제  → /api/payment/direct → /pay-result
```

## 테스트

```bash
npm test
```

Jest + Supertest로 각 API 엔드포인트 동작 검증. fetch는 mock 처리.

## 주요 구현 사항

- 카드 정보 AES-128-ECB 암호화 (SecretKey 앞 16자리 사용, Hex 인코딩)
- 결제 내역 인메모리 저장 (서버 재시작 시 초기화)
- XSS 방지: innerHTML에 textContent / encodeURIComponent 사용
