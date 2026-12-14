import type { ReactNode } from "react";
import { RichText, stripInlineLinks } from "@/components/RichText";
import { logPayOpened, type ChatButton, type OptionResponse } from "@/lib/api";
import { parseSegments, stripButtonTokens, type Segment } from "@/lib/buttonToken";

export interface ChatMessage {
  id: string;
  role: "bot" | "user";
  text: string;

  time: string;

  button?: ChatButton | null;

  kept?: OptionResponse[];

  chosenKey?: string;

  keptActive?: boolean;
}

export function formatClock(date = new Date()) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function findPaymentUrl(text: string) {
  return text.match(/(?:https?|upi):\/\/[^\s]+?(?=[.,;:!?)]*(?:\s|$))/)?.[0];
}

const PAYMENT_PROMPT = /secured link/i;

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

const LEGACY_FUND_BUTTON: ChatButton = { label: "Fund your account", url: "/pay" };

export function MessageBubble({
  message,
  onOpenPay,
  children,
}: {
  message: ChatMessage;

  onOpenPay: (search: string) => void;

  children?: ReactNode;
}) {
  const isBot = message.role === "bot";

  const segments: Segment[] = isBot ? parseSegments(message.text) : [{ kind: "text", text: message.text }];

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
