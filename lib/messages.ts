// Every sentence the customer reads that is not the bot's own. Each sentence is written once, under a key; error
// codes and screen states only point at a key. The backend sends a code and no wording, so a code it adds later
// shows the generic line until it is listed in KEY_BY_CODE.

const MESSAGES = {
  generic: "Something went wrong. Please try again.",

  // The link and the browser session
  "link.invalid": "This link is not valid.",
  "link.expired": "This link has expired.",
  "link.in_use": "This chat is already open on another device.",
  "link.required": "Please open the link we sent you to start chatting.",
  "link.session_ended": "Your session has ended. Please open the link we sent you again.",
  "link.other_browser": "This session belongs to a different browser.",

  // Confirming the phone number
  "phone.confirm": "Please confirm your phone number to continue.",
  "phone.verify": "Please verify your phone number to continue.",
  "phone.mismatch": "That phone number doesn't match. Please try again.",
  // The wait must match the backend's chat.lock-duration (CHAT_LOCK_DURATION).
  "phone.locked": "Too many incorrect attempts. Please try again after 15 minutes.",
  "phone.other_number": "This conversation belongs to a different number.",

  // The chat
  "chat.completed": "Feedback submitted",
  "chat.opening": "Opening your chat…",
  "chat.welcome_back": "Welcome back. Tap below to continue chatting with HDFC Bank.",
  "chat.open_failed": "We couldn't open your chat just now.",
  "chat.link_only": "This chat can only be opened from the link we sent you.",

  // The request
  "request.invalid": "Please check what you entered and try again.",
  "request.rate_limited": "Too many requests. Please wait a little and try again.",
  "request.secure_failed": "Couldn't secure the request. Reload the page and try again.",
  "request.out_of_date": "The page is out of date. Reload it and try again.",
  "request.network": "Couldn't reach the server. Check your connection and try again.",
  "request.unreadable": "Couldn't read the server's answer. Reload the page and try again.",
} as const;

export type MessageKey = keyof typeof MESSAGES;

/** What the backend (or this client) reports -> the sentence to show. Several codes may share one. */
const KEY_BY_CODE: Record<string, MessageKey> = {
  INVALID_LINK: "link.invalid",
  LINK_EXPIRED: "link.expired",
  LINK_ALREADY_OPENED: "link.in_use",
  SESSION_REQUIRED: "link.required",
  SESSION_EXPIRED: "link.session_ended",
  DEVICE_MISMATCH: "link.other_browser",

  PHONE_NOT_VERIFIED: "phone.confirm",
  PHONE_MISMATCH: "phone.mismatch",
  TOO_MANY_ATTEMPTS: "phone.locked",
  TOKEN_REQUIRED: "phone.verify",
  TOKEN_EXPIRED: "phone.verify",
  TOKEN_INVALID: "phone.verify",
  FORBIDDEN: "phone.other_number",

  CHAT_COMPLETED: "chat.completed",
  CHAT_NOT_ACTIVE: "generic",
  NOT_FOUND: "generic",
  INTERNAL_ERROR: "generic",
  VALIDATION_FAILED: "request.invalid",
  RATE_LIMITED: "request.rate_limited",

  ENCRYPTION_REQUIRED: "request.secure_failed",
  ENCRYPTION_INVALID: "request.secure_failed",
  ENCRYPTION_FAILED: "request.secure_failed",
  ENCRYPTION_KEY_UNKNOWN: "request.out_of_date",
  NETWORK_ERROR: "request.network",
  UNKNOWN: "request.unreadable",
};

// "checking": resolving who this browser is. "needsPhone": it has a pending session and must type its
// number. "ready": it has a verified session. "blocked": it has no usable session.
// "completed": the customer already finished this chat. "inUse": the link was first opened in another
// browser, which keeps the number for now. "expired": the link's time window is over, for everyone.
// "failed": opening the link got an unreadable answer (e.g. a gateway page), so it can only be tried again.
// "locked": too many wrong phone numbers were typed, so the number is locked for a while.
export type Access =
  | "checking"
  | "needsPhone"
  | "ready"
  | "blocked"
  | "completed"
  | "inUse"
  | "expired"
  | "failed"
  | "locked";

/** What the empty screen says for each state. "ready" and "needsPhone" are decided in accessMessage. */
const KEY_BY_ACCESS: Record<Exclude<Access, "ready" | "needsPhone">, MessageKey> = {
  checking: "chat.opening",
  blocked: "chat.link_only",
  completed: "chat.completed",
  inUse: "link.in_use",
  expired: "link.expired",
  failed: "chat.open_failed",
  locked: "phone.locked",
};

/** The line for any failure that has no better wording. */
export const GENERIC = MESSAGES.generic;

/** The line shown to the customer for an error code. */
export function customerMessage(code: string): string {
  return MESSAGES[KEY_BY_CODE[code] ?? "generic"];
}

/** The line in the middle of the screen while no chat is open; null where the phone box is shown instead. */
export function accessMessage(access: Access, isLoading: boolean): string | null {
  if (access === "needsPhone") return null;
  if (access === "ready") return MESSAGES[isLoading ? "chat.opening" : "chat.welcome_back"];
  return MESSAGES[KEY_BY_ACCESS[access]];
}
