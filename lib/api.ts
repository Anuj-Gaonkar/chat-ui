import { customerMessage } from "@/lib/errorMessages";
import {
  ENCRYPTED_CONTENT_TYPE,
  ENCRYPTED_KEY_HEADER,
  decryptResponse,
  encryptRequest,
  shouldEncrypt,
} from "@/lib/crypto";

// Typed client for the HDFC chatbot backend API.
//
// Requests go to same-origin `/api/...` paths, which next.config.ts rewrites/proxies to
// the real backend (NEXT_PUBLIC_API_BASE_URL) on the server side. This sidesteps CORS
// entirely instead of requiring a backend change. See NEXTJS_CHAT_UI_BRIEF.md.

// The public gateway only routes /dev/*; it strips the prefix before the request reaches this app.
// Only the URL that goes out is prefixed: encryption matching (lib/crypto.ts) uses the plain path.
// const GATEWAY_PREFIX = "/dev";
const GATEWAY_PREFIX = "";

export type SessionStatus =
  | "ACTIVE"
  | "COMPLETED"
  | "ABANDONED"
  | "EXPIRED"
  | "ERROR";

export interface OptionResponse {
  eventCode: string;
  // Null for YES/NO transitions - only set for the generic numbered-option "OPTION" event
  // code, which is otherwise identical across every option on a QUESTION node (see
  // AMB_FULL_JOURNEY_DB_MIGRATION_PLAN.md in the backend repo for why eventCode alone is
  // no longer unique per option).
  optionIndex: number | null;
  optionLabel: string;
}

// A button under a bot message. `url` is an https URL, or "/pay" for chat-ui's own UPI payment page.
export interface ChatButton {
  label: string;
  url: string;
}

// One bubble of a conversation replayed to a customer who rejoined it. `time` is an ISO timestamp.
export interface TranscriptEntry {
  role: "bot" | "user";
  text: string;
  time: string | null;
}

export interface ConversationResponse {
  sessionId: string;
  status: SessionStatus;
  message: string;
  currentNodeId: number | null;
  options: OptionResponse[];
  // Null when the message the turn stopped on has no button.
  button: ChatButton | null;
  // Only present when the customer rejoined an unfinished conversation: every bubble so far,
  // ending with the question they still have to answer.
  transcript?: TranscriptEntry[];
}

export interface ApiErrorBody {
  // The error code, e.g. "LINK_EXPIRED". The customer-facing line is chosen from it (lib/errorMessages.ts).
  error: string;
  // The backend's technical description. For logs and developers only; never shown to the customer.
  detail?: string;
}

/** Thrown for any failed call. `code` is the error code; `message` is the line to show the customer for it. */
export class ApiError extends Error {
  readonly code: string;
  readonly detail?: string;

  constructor(body: ApiErrorBody) {
    super(customerMessage(body.error));
    this.name = "ApiError";
    this.code = body.error;
    this.detail = body.detail;
  }
}

// The backend answers with its ApiResponse: `{ success, status, message, data, errors }`. On success the payload is in
// `data`; on failure `message` is the error code and `errors[0].message` its technical description. The shape before
// that change (the bare payload, and `{ error, message }` for a failure) is still read, so this client works against
// either backend while the two are released.
interface ApiEnvelope {
  success: boolean;
  message?: string;
  data?: unknown;
  errors?: { field?: string | null; message?: string }[];
}

function isEnvelope(json: unknown): json is ApiEnvelope {
  return typeof json === "object" && json !== null && typeof (json as ApiEnvelope).success === "boolean";
}

function errorBodyOf(json: unknown): ApiErrorBody {
  if (isEnvelope(json)) {
    return { error: json.message || "UNKNOWN", detail: json.errors?.[0]?.message };
  }
  const legacy = json as { error?: unknown; message?: unknown } | null;
  if (legacy && typeof legacy.error === "string") {
    return { error: legacy.error, detail: typeof legacy.message === "string" ? legacy.message : undefined };
  }
  return { error: "UNKNOWN" };
}

// The chat a link opens when it doesn't name one (the `e` query parameter).
export const DEFAULT_ENTRY_CODE = "AMB_SHORTFALL_Q2";

// --- Chat token -------------------------------------------------------------------------------
// After the customer's number is verified the backend hands out a short-lived JWT. The conversation calls
// send it as "Authorization: Bearer", and every one of them answers with a renewed token in the
// X-Chat-Token header, so it only runs out after a stretch of inactivity. It lives in sessionStorage:
// it survives a reload of the tab but not closing it.
const TOKEN_KEY = "chat_token";
const TOKEN_HEADER = "X-Chat-Token";
const TOKEN_ERROR_CODES = ["TOKEN_REQUIRED", "TOKEN_EXPIRED", "TOKEN_INVALID"];

function readToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null; // storage can be blocked (private mode, embedded views)
  }
}

function storeToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // nothing to do: the customer is just asked for their number again next time
  }
}

/** True if this tab holds a chat token (it may still turn out to have expired). */
export function hasChatToken(): boolean {
  return readToken() !== null;
}

/** True when the link's whole window is over (403: LINK_EXPIRED): nothing can be done with it any more. */
export function isLinkExpired(err: unknown): boolean {
  return err instanceof ApiError && err.code === "LINK_EXPIRED";
}

/** True when the customer has already finished this chat (400: CHAT_COMPLETED): the link and the number are
 * no longer needed, only the "Feedback submitted" screen. */
export function isChatCompleted(err: unknown): boolean {
  return err instanceof ApiError && err.code === "CHAT_COMPLETED";
}

/** True for a rejection that means "ask for the phone number again" (missing, expired or invalid token). */
export function isTokenError(err: unknown): boolean {
  return err instanceof ApiError && TOKEN_ERROR_CODES.includes(err.code);
}

/** True when the server's answer could not be read (not JSON, or an encrypted body that would not decrypt),
 * e.g. a gateway or WAF page returned in place of the real response. The call may not have reached the backend. */
export function isUnreadableAnswer(err: unknown): boolean {
  return err instanceof ApiError && err.code === "UNKNOWN";
}

// `auth` marks the conversation calls, which need the chat token; everything else is sent without it.
async function request<T>(path: string, init?: RequestInit, auth = false): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = auth ? readToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  // A call on the encrypted list (see lib/crypto.ts) goes out as a JWE: in the body, or in a header when it
  // has none. The key its answer will be encrypted with stays here.
  let body = init?.body;
  let responseKey: Uint8Array | null = null;
  if (shouldEncrypt(init?.method ?? "GET", path)) {
    try {
      const sealed = await encryptRequest(typeof body === "string" ? JSON.parse(body) : undefined);
      responseKey = sealed.responseKey;
      if (typeof body === "string") {
        body = sealed.jwe;
        headers["Content-Type"] = ENCRYPTED_CONTENT_TYPE;
      } else {
        headers[ENCRYPTED_KEY_HEADER] = sealed.jwe;
      }
    } catch {
      throw new ApiError({ error: "ENCRYPTION_FAILED" });
    }
  }

  let response: Response;
  try {
    response = await fetch(`${GATEWAY_PREFIX}${path}`, {
      ...init,
      body,
      headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
    });
  } catch {
    throw new ApiError({ error: "NETWORK_ERROR" });
  }

  // Every accepted conversation call hands back a renewed token; keep the newest one.
  const renewed = response.headers.get(TOKEN_HEADER);
  if (renewed) storeToken(renewed);

  // The answer to an encrypted request is encrypted too, errors included; one that is plain JSON (the
  // backend refused to decrypt the request, or the call wasn't encrypted) is read as it is.
  const readJson = async (): Promise<unknown> => {
    const encryptedAnswer = response.headers.get("Content-Type")?.startsWith(ENCRYPTED_CONTENT_TYPE);
    if (!encryptedAnswer || !responseKey) return response.json();
    return JSON.parse(await decryptResponse(await response.text(), responseKey));
  };

  if (!response.ok) {
    let body: ApiErrorBody;
    try {
      body = errorBodyOf(await readJson());
    } catch {
      body = { error: "UNKNOWN", detail: `Request failed with status ${response.status}.` };
    }
    // A token the backend turned down is of no further use.
    if (TOKEN_ERROR_CODES.includes(body.error)) storeToken(null);
    throw new ApiError(body);
  }

  if (response.status === 204) return undefined as T;
  let json: unknown;
  try {
    json = await readJson();
  } catch {
    throw new ApiError({ error: "UNKNOWN" });
  }
  if (!isEnvelope(json)) return json as T;
  if (!json.success) throw new ApiError(errorBodyOf(json));
  return json.data as T;
}

export interface ChatSession {
  // True once the customer has typed the link's phone number back.
  verified: boolean;
  // The verified phone number (digits only, last 10), used as the customerId. Absent while the
  // session is still pending - the backend never reveals the number before it is confirmed.
  customerId?: string;
  // The chat this link is for (a chat_entry_point code); not sensitive, so it is known while pending.
  entryCode?: string;
  // Only sent by a backend from before a finished chat was refused with CHAT_COMPLETED: the customer already
  // finished this chat, so no number needs to be asked for. Newer backends never send it.
  completed?: boolean;
  // Only set by verify: the chat token for the conversation calls. Kept by this module, not the pages.
  token?: string | null;
}

// What the CTA link carried: `?t=<token>` (an opaque token; the number and the chat come from it) or
// `?p=<number>` with an optional `&e=<chat>`.
export interface ChatLink {
  token?: string;
  phoneNumber?: string;
  entryCode?: string;
}

/** POST /api/chat-session/start — turns the CTA link into a pending session; the backend sets an
 * HttpOnly cookie (invisible to JS). Calling it again from the same browser resumes the session. A
 * token wins over a phone number if both are given. Rejects with an ApiError (403: INVALID_LINK) for an
 * unusable number or token or an unknown chat, (403: LINK_ALREADY_OPENED) when another browser opened
 * the link first and still holds it, and (403: LINK_EXPIRED) once its time window is over. */
export function startChatSession(link: ChatLink): Promise<ChatSession> {
  return request<ChatSession>("/dp/waoutreach/api/chat-session/start", {
    method: "POST",
    body: JSON.stringify(link),
  });
}

/** POST /api/chat-session/verify — the customer types the number back. Resolves with the verified
 * session; rejects with an ApiError (403: PHONE_MISMATCH / TOO_MANY_ATTEMPTS / SESSION_EXPIRED). */
export async function verifyChatPhone(phoneNumber: string): Promise<ChatSession> {
  const session = await request<ChatSession>("/dp/waoutreach/api/chat-session/verify", {
    method: "POST",
    body: JSON.stringify({ phoneNumber }),
  });
  storeToken(session.token ?? null);
  return session;
}

/** POST /api/chat-session/start without a token — where this browser's session cookie stands (nothing is
 * created). Rejects with an ApiError (403: SESSION_REQUIRED / SESSION_EXPIRED / LINK_EXPIRED) if the browser has no
 * live session, and (400: CHAT_COMPLETED) once the customer has finished the chat. */
export function getChatSession(): Promise<ChatSession> {
  return request<ChatSession>("/dp/waoutreach/api/chat-session/start", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

// The conversation this tab is in: the id comes back with every conversation answer, and the pay event needs it.
let activeConversationId: string | null = null;

/** POST /api/conversations/{sessionId}/messages with type EVENT — tells the backend the customer pressed the Fund
 * now button, which opens the UPI pay sheet. Fire-and-forget: it never throws and never delays the tap, and a
 * failure (an expired token, no connection) just means that one event is not recorded. */
export function logPayOpened(): void {
  if (!activeConversationId) return;
  request<void>(
    `/dp/waoutreach/api/conversations/${encodeURIComponent(activeConversationId)}/messages`,
    { method: "POST", body: JSON.stringify({ type: "EVENT", event: "PAY_OPENED" }), keepalive: true },
    true
  ).catch(() => {});
}

/** POST /api/conversations — open the conversation for the chat the link was sent for. A customer who
 * left it unfinished gets it back with its `transcript`; one who finished it is rejected with an
 * ApiError (400: CHAT_COMPLETED). `restart` asks for a fresh one and only works on a backend that
 * allows it (local testing). */
export async function startConversation(
  customerId: string,
  entryCode: string = DEFAULT_ENTRY_CODE,
  restart = false
): Promise<ConversationResponse> {
  const response = await request<ConversationResponse>(
    "/dp/waoutreach/api/conversations",
    {
      method: "POST",
      body: JSON.stringify({
        entryCode,
        customerId,
        context: {},
        restart,
      }),
    },
    true
  );
  activeConversationId = response.sessionId;
  return response;
}

/** POST /api/conversations/{sessionId}/messages — reply to the current question. Rejects with an ApiError
 * (400: CHAT_COMPLETED) if the chat is already finished, or (400: CHAT_NOT_ACTIVE) if it isn't waiting for an
 * answer. */
export async function replyToConversation(
  sessionId: string,
  rawInput: string
): Promise<ConversationResponse> {
  const response = await request<ConversationResponse>(
    `/dp/waoutreach/api/conversations/${encodeURIComponent(sessionId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ type: "REPLY", rawInput }),
    },
    true
  );
  activeConversationId = response.sessionId;
  return response;
}
