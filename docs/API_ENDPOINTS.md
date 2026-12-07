# Chat UI – Backend API Reference

Source of truth: `lib/api.ts` (client), `lib/crypto.ts` (encryption), `next.config.ts` (proxy).
Request/response shapes are taken from the client's TypeScript types; the backend is the final authority.

## Common

| Item | Value |
|---|---|
| Base URL | `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:8082`). The browser calls same-origin paths; Next.js rewrites them to this URL. |
| Path prefix | `/dp/waoutreach/api` |
| Default content type | `Content-Type: application/json` |
| Session cookie | HttpOnly cookie set by `chat-session/start`; sent automatically by the browser (never set by JS). |
| JWT | Issued by `chat-session/verify` in body field `token`. Sent as `Authorization: Bearer <token>` on conversation calls. Every accepted token-protected call returns a renewed token in the `X-Chat-Token` response header. |
| Payload encryption | When `NEXT_PUBLIC_ENCRYPTION_ENABLED=true`, the endpoints marked **Encrypted** send the body as a JWE with `Content-Type: application/jose` (body-less GETs send the JWE in the `X-Enc` header). The response is also encrypted (`Content-Type: application/jose`) and is decrypted by the client. Plain JSON is used when encryption is off. |

### Response envelope

Every answer is the backend's `ApiResponse`. The payloads documented below are its `data`; the client unwraps them in
`lib/api.ts`. `message` is `"SUCCESS"` on success. A body-less answer (`204`) has no envelope.

```json
{ "success": true, "status": 200, "message": "SUCCESS", "data": { } }
```

### Error response (any non-2xx)

```json
{ "success": false, "status": 403, "message": "LINK_EXPIRED",
  "errors": [ { "field": null, "message": "Link has expired" } ] }
```

`message` is the **error code**; `errors[0].message` is a technical description for logs and is never shown. The
backend sends no customer wording: what the customer reads for each code is in `lib/errorMessages.ts`, and a code that
isn't listed there shows a generic line. The client still reads the earlier shape (`{ "error": "<CODE>", "message": ".." }`)
while backend and UI are released one after the other.

Codes: `INVALID_LINK`, `LINK_EXPIRED`, `LINK_ALREADY_OPENED`, `SESSION_REQUIRED`, `SESSION_EXPIRED`, `DEVICE_MISMATCH`,
`PHONE_NOT_VERIFIED`, `PHONE_MISMATCH`, `TOO_MANY_ATTEMPTS`, `FORBIDDEN` (403); `TOKEN_REQUIRED`, `TOKEN_EXPIRED`,
`TOKEN_INVALID` (401); `CHAT_COMPLETED`, `CHAT_NOT_ACTIVE`, `VALIDATION_FAILED`, `ENCRYPTION_REQUIRED`, `ENCRYPTION_INVALID`,
`ENCRYPTION_KEY_UNKNOWN` (400); `NOT_FOUND` (404); `RATE_LIMITED` (429); `INTERNAL_ERROR` (500). The client adds
`NETWORK_ERROR`, `ENCRYPTION_FAILED` and `UNKNOWN`.

Token error codes (client clears its stored token and asks for the phone number again):
`TOKEN_REQUIRED`, `TOKEN_EXPIRED`, `TOKEN_INVALID`.

### Summary

| # | Method | Path | Cookie | JWT | Encrypted |
|---|---|---|---|---|---|
| 1 | POST | `/chat-session/start` | sets (with a token) | no | yes |
| 2 | POST | `/chat-session/verify` | yes | issues | yes |
| 5 | POST | `/conversations` | – | yes | yes |
| 6 | POST | `/conversations/{sessionId}/messages` | – | yes | yes |

These four, all `POST`, are the only public endpoints. Sections 3 and 4 below describe two other uses of them: the
session check is endpoint 1 without a token, and the pay event is endpoint 6 with `type: "EVENT"`.

"–" means the client does not rely on it; the backend may still check the cookie.
Encryption defaults come from `lib/crypto.ts` and can be overridden with `NEXT_PUBLIC_ENCRYPTED_PATHS`.

---

## 1. Start chat session

| | |
|---|---|
| **Request URL** | `{baseUrl}/dp/waoutreach/api/chat-session/start` |
| **Method** | `POST` |
| **Request params** | None (path/query) |
| **Headers** | `Content-Type: application/json` (or `application/jose` if encrypted) |
| **Response headers** | `Set-Cookie` (HttpOnly session cookie) |

**Request body** – either a token or a phone number (token wins if both are sent):

```json
{ "token": "<opaque link token>" }
```
```json
{ "phoneNumber": "9999999999", "entryCode": "AMB_SHORTFALL_Q2" }
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `token` | string | one of | From the `?t=` link. |
| `phoneNumber` | string | one of | From the `?p=` link. |
| `entryCode` | string | no | From the `&e=` link; client default `AMB_SHORTFALL_Q2`. |

**Response 200**

```json
{ "verified": false, "entryCode": "AMB_SHORTFALL_Q2", "completed": false }
```

| Field | Type | Notes |
|---|---|---|
| `verified` | boolean | `false` while pending. |
| `entryCode` | string | The chat this link is for. |
| `completed` | boolean | `true` if the customer already finished this chat (no number needs to be asked). |
| `customerId` | string | Absent while pending. |

**Errors (403)**: `INVALID_LINK`, `LINK_ALREADY_OPENED`, `LINK_EXPIRED`.

---

## 2. Verify phone number

| | |
|---|---|
| **Request URL** | `{baseUrl}/dp/waoutreach/api/chat-session/verify` |
| **Method** | `POST` |
| **Request params** | None |
| **Headers** | `Content-Type: application/json` (or `application/jose`); session cookie (automatic) |

**Request body**

```json
{ "phoneNumber": "9999999999" }
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `phoneNumber` | string | yes | The number typed back by the customer. |

**Response 200**

```json
{ "verified": true, "customerId": "9999999999", "entryCode": "AMB_SHORTFALL_Q2", "token": "<JWT>" }
```

| Field | Type | Notes |
|---|---|---|
| `verified` | boolean | |
| `customerId` | string | Digits only, last 10; used as `customerId` afterwards. |
| `entryCode` | string | |
| `token` | string \| null | **JWT** for the conversation calls. |

**Errors (403)**: `PHONE_MISMATCH`, `TOO_MANY_ATTEMPTS`, `SESSION_EXPIRED`.

---

## 3. Get chat session (endpoint 1 without a token)

| | |
|---|---|
| **Request URL** | `{baseUrl}/dp/waoutreach/api/chat-session/start` |
| **Method** | `POST` |
| **Request params** | None |
| **Headers** | Session cookie (automatic); encrypted like the other `start` calls. |
| **Request body** | `{}` (no `token`) |

Says where this browser's session stands; nothing is created and no cookie is set.

**Response 200** – same shape as the `start` response (`verified`, `customerId?`, `entryCode?`).

**Errors**: (403) `SESSION_REQUIRED`, `SESSION_EXPIRED`, `LINK_EXPIRED`; (400) `CHAT_COMPLETED` once the customer has
finished the chat. The same `CHAT_COMPLETED` refusal applies to `start` with a token and to `verify`, so a finished
customer is never shown the phone screen.

---

## 4. Log chat event (endpoint 6 with `type: "EVENT"`)

| | |
|---|---|
| **Request URL** | `{baseUrl}/dp/waoutreach/api/conversations/{sessionId}/messages` |
| **Method** | `POST` |
| **Headers** | `Content-Type: application/json` (or `application/jose`); `Authorization: Bearer <JWT>` |

**Request body**

```json
{ "type": "EVENT", "event": "PAY_OPENED" }
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `type` | string | yes | `EVENT` |
| `event` | string | yes | `PAY_OPENED` (Fund now pressed / pay sheet opened) is the one this client sends. |
| `app` | string | no | A short plain label, e.g. the UPI app. |

**Response 204** – no body; the client ignores it (fire-and-forget; failures are swallowed). It works after the chat is
completed, because the Pay button sits on the last message. Renewed JWT in `X-Chat-Token`. The client takes the
`sessionId` from the last conversation answer; without one it sends nothing.

---

## 5. Start conversation

| | |
|---|---|
| **Request URL** | `{baseUrl}/dp/waoutreach/api/conversations` |
| **Method** | `POST` |
| **Request params** | None |
| **Headers** | `Content-Type: application/json` (or `application/jose`); `Authorization: Bearer <JWT>` |

**Request body**

```json
{ "entryCode": "AMB_SHORTFALL_Q2", "customerId": "9999999999", "context": {}, "restart": false }
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `entryCode` | string | yes | Chat to open; default `AMB_SHORTFALL_Q2`. |
| `customerId` | string | yes | From `verify`. |
| `context` | object | no | Sent as `{}`. |
| `restart` | boolean | no | Fresh conversation; only honoured on a backend that allows it (local testing). |

**Response 200 – `ConversationResponse`**

```json
{
  "sessionId": "…",
  "status": "ACTIVE",
  "message": "bot text",
  "currentNodeId": 12,
  "options": [{ "eventCode": "OPTION", "optionIndex": 1, "optionLabel": "…" }],
  "button": { "label": "Fund now", "url": "/pay" },
  "transcript": [{ "role": "bot", "text": "…", "time": "2026-01-01T10:00:00Z" }]
}
```

| Field | Type | Notes |
|---|---|---|
| `sessionId` | string | Use in endpoints 6 and 7. |
| `status` | `ACTIVE` \| `COMPLETED` \| `ABANDONED` \| `EXPIRED` \| `ERROR` | |
| `message` | string | Bot message. |
| `currentNodeId` | number \| null | |
| `options[]` | array | `eventCode`, `optionIndex` (null for YES/NO), `optionLabel`. |
| `button` | object \| null | `label`, `url` (https URL or `/pay`). |
| `transcript[]` | array, optional | Only when rejoining an unfinished chat: `role` (`bot`/`user`), `text`, `time` (ISO, nullable). |

**Errors**: `400 CHAT_COMPLETED` (customer already finished); token errors (see Common).

---

## 6. Reply to conversation

| | |
|---|---|
| **Request URL** | `{baseUrl}/dp/waoutreach/api/conversations/{sessionId}/messages` |
| **Method** | `POST` |
| **Path params** | `sessionId` – from endpoint 5 (URL-encoded) |
| **Headers** | `Content-Type: application/json` (or `application/jose`); `Authorization: Bearer <JWT>` |

**Request body**

```json
{ "type": "REPLY", "rawInput": "yes" }
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `type` | string | no | `REPLY` (default) or `EVENT` (see endpoint 4). |
| `rawInput` | string | yes for a `REPLY` | What the customer typed or tapped. |

**Response 200** – `ConversationResponse` (see endpoint 5; `transcript` is normally absent).

**Errors (400)**: `CHAT_COMPLETED` (the chat is already finished), `CHAT_NOT_ACTIVE` (it isn't waiting for an answer).

