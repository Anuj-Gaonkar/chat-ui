import type { ReactNode } from "react";
import { RichText, stripInlineLinks } from "@/components/RichText";
import { logPayOpened, type ChatButton, type OptionResponse } from "@/lib/api";
import { parseSegments, stripButtonTokens, type Segment } from "@/lib/buttonToken";

export interface ChatMessage {
  id: string;
  role: "bot" | "user";
  text: string;
  /** Pre-formatted local time, e.g. "10:42 AM". */
  time: string;
  /** A button the backend attached to this message, if any. */
  button?: ChatButton | null;
  /** The options of the question this bubble asked, kept in its card once it is answered: the chosen one
   * highlighted, the others disabled. Only set in this browser session; a reloaded chat doesn't have them (the
   * customer's reply bubble shows what was chosen). */
  kept?: OptionResponse[];
  /** Which of the kept options was chosen (its optionKey). */
  chosenKey?: string;
  /** The answer was the button option's own, so the kept button stays enabled (otherwise it is disabled). */
  keptActive?: boolean;
}

export function formatClock(date = new Date()) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** The payment link the backend embeds in a bot message, if any (trailing punctuation dropped). */
function findPaymentUrl(text: string) {
  return text.match(/(?:https?|upi):\/\/[^\s]+?(?=[.,;:!?)]*(?:\s|$))/)?.[0];
}

const PAYMENT_PROMPT = /secured link/i;

// The button opens chat-ui's UPI payment sheet over the chat (never the https link in the message
// text), which hands off to the phone's UPI apps: the app chooser on Android, a list of apps on iOS.
// The payee is set at build time via NEXT_PUBLIC_UPI_PAYEE_VPA + NEXT_PUBLIC_UPI_PAYEE_NAME
// (optionally NEXT_PUBLIC_UPI_AMOUNT and NEXT_PUBLIC_UPI_NOTE). Without a payee the sheet is a plain
// app launcher that pays no one. The variables are read by their full names so Next can inline them.
function buildPaySearch() {
  const params = new URLSearchParams();
  const vpa = process.env.NEXT_PUBLIC_UPI_PAYEE_VPA;
  const name = process.env.NEXT_PUBLIC_UPI_PAYEE_NAME;
  if (vpa && name) {
    params.set("pa", vpa);
    params.set("pn", name);
    const amount = process.env.NEXT_PUBLIC_UPI_AMOUNT;
    if (amount) params.set("am", amount);
    params.set("tn", process.env.NEXT_PUBLIC_UPI_NOTE ?? "Account funding");
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

const PAY_SEARCH = buildPaySearch();

const BUTTON_CLASS =
  "flex w-full cursor-pointer items-center justify-center rounded-xl bg-wa-action px-4 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-wa-action-hover";

// What the bubble's button does: "/pay" opens chat-ui's UPI payment sheet over the chat, an https URL
// opens in a new tab. Anything else is ignored, so a bad value in the database can't become a clickable link.
// `onPress` runs on every tap (an answer option uses it to send the answer); `disabled` stops the taps.
export function ActionButton({
  button,
  onOpenPay,
  onPress,
  disabled,
}: {
  button: ChatButton;
  onOpenPay: (search: string) => void;
  onPress?: () => void;
  disabled?: boolean;
}) {
  if (button.url === "/pay") {
    return (
      <div className="mt-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            logPayOpened();
            onOpenPay(PAY_SEARCH);
            onPress?.();
          }}
          className={`${BUTTON_CLASS} disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-wa-action`}
        >
          {button.label}
        </button>
      </div>
    );
  }
  if (!/^https:\/\//i.test(button.url)) return null;
  return (
    <div className="mt-2">
      <a
        href={button.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={disabled ? (event) => event.preventDefault() : onPress}
        aria-disabled={disabled || undefined}
        className={`${BUTTON_CLASS}${disabled ? " pointer-events-none opacity-60" : ""}`}
      >
        {button.label}
      </a>
    </div>
  );
}

// The original chat attaches no button of its own; it signals a payment in the text, so the Fund
// button is still shown for those messages.
const LEGACY_FUND_BUTTON: ChatButton = { label: "Fund your account", url: "/pay" };

export function MessageBubble({
  message,
  onOpenPay,
  children,
}: {
  message: ChatMessage;
  /** Opens the payment sheet; `search` is the query string with the payee details. */
  onOpenPay: (search: string) => void;
  /** Drawn at the bottom of a bot card: the question's answer options. */
  children?: ReactNode;
}) {
  const isBot = message.role === "bot";
  // A bot text may hold inline buttons ([[button:Label|url]]) that are drawn where they stand; the customer's
  // own text is never read for them.
  const segments: Segment[] = isBot ? parseSegments(message.text) : [{ kind: "text", text: message.text }];
  // A button from the backend wins. Without one, a link in the bot message marks it as a payment
  // message (the link itself is not used); the original chat's "fund now" reply only says "the below
  // attached secured link" without embedding one, so that wording counts too. Inline button tokens are
  // not part of that text.
  const plainText = isBot ? stripInlineLinks(stripButtonTokens(message.text)) : message.text;
  const hasPaymentLink =
    isBot && (findPaymentUrl(plainText) !== undefined || PAYMENT_PROMPT.test(plainText));
  const button = !isBot ? null : (message.button ?? (hasPaymentLink ? LEGACY_FUND_BUTTON : null));

  return (
    <div className={`flex ${isBot ? "justify-start" : "justify-end"}`}>
      <div
        className={`break-words text-[15px] leading-6 ${
          isBot
            ? "w-full max-w-[92%] rounded-2xl bg-white/90 px-4 py-4 text-wa-text shadow-[0_2px_12px_rgba(15,27,45,0.06)] sm:max-w-[80%]"
            : "max-w-[85%] rounded-2xl rounded-br-md bg-gradient-to-r from-[#3f6df2] to-[#8b63f0] px-4 py-2.5 text-white sm:max-w-[70%]"
        }`}
      >
        {segments.map((segment, index) =>
          segment.kind === "button" ? (
            <ActionButton key={index} button={segment.button} onOpenPay={onOpenPay} />
          ) : (
            <div key={index} className={`whitespace-pre-wrap${index > 0 ? " mt-2" : ""}`}>
              {segment.text.split("\n").map((line, i) => (
                <p key={i} className={i > 0 ? "mt-1.5" : undefined}>
                  <RichText text={line} />
                </p>
              ))}
            </div>
          )
        )}
        {button && <ActionButton button={button} onOpenPay={onOpenPay} />}
        {children}
      </div>
    </div>
  );
}
