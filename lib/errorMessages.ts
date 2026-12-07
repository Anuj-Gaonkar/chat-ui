// What the customer reads for each error the backend (or this client) reports. The backend only sends a code; the
// words are chosen here, so a code the backend adds later shows the generic line until it is listed.

const GENERIC = "Something went wrong. Please try again.";

const BY_CODE: Record<string, string> = {
  // The link and the browser session
  INVALID_LINK: "This link is not valid.",
  LINK_EXPIRED: "This link is expired.",
  LINK_ALREADY_OPENED: "This chat is already open on another device.",
  SESSION_REQUIRED: "Please open the link we sent you on WhatsApp to start chatting.",
  SESSION_EXPIRED: "Your session has ended. Please open the link we sent you on WhatsApp again.",
  DEVICE_MISMATCH: "This session belongs to a different browser.",

  // Confirming the phone number
  PHONE_NOT_VERIFIED: "Please confirm your phone number to continue.",
  PHONE_MISMATCH: "That phone number doesn't match. Please try again.",
  TOO_MANY_ATTEMPTS: "Too many incorrect attempts. Please try again later.",
  TOKEN_REQUIRED: "Please verify your phone number to continue.",
  TOKEN_EXPIRED: "Please verify your phone number to continue.",
  TOKEN_INVALID: "Please verify your phone number to continue.",
  FORBIDDEN: "This conversation belongs to a different number.",

  // The conversation
  CHAT_COMPLETED: "Feedback submitted",
  CHAT_NOT_ACTIVE: GENERIC,
  VALIDATION_FAILED: "Please check what you entered and try again.",
  NOT_FOUND: GENERIC,
  RATE_LIMITED: "Too many requests. Please wait a little and try again.",
  INTERNAL_ERROR: GENERIC,

  // Encryption, from the backend and from this client
  ENCRYPTION_REQUIRED: "Couldn't secure the request. Reload the page and try again.",
  ENCRYPTION_INVALID: "Couldn't secure the request. Reload the page and try again.",
  ENCRYPTION_KEY_UNKNOWN: "The page is out of date. Reload it and try again.",
  ENCRYPTION_FAILED: "Couldn't secure the request. Reload the page and try again.",

  // Raised by this client
  NETWORK_ERROR: "Couldn't reach the server. Check your connection and try again.",
  UNKNOWN: "Couldn't read the server's answer. Reload the page and try again.",
};

/** The line shown to the customer for an error code. */
export function customerMessage(code: string): string {
  return BY_CODE[code] ?? GENERIC;
}
