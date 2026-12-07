"use client";

import { useEffect, useRef, useState } from "react";
import { ChatInput } from "@/components/ChatInput";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { ChatMessage, formatClock } from "@/components/MessageBubble";
import { UpiPaySheet } from "@/components/UpiPay";
import { MessageList } from "@/components/MessageList";
import { PhoneGate } from "@/components/PhoneGate";
import { stripButtonTokens } from "@/lib/buttonToken";
import { optionDisplayText, parseOption } from "@/lib/optionTag";
import {
  ApiError,
  ConversationResponse,
  OptionResponse,
  SessionStatus,
  hasChatToken,
  isChatCompleted,
  isLinkExpired,
  isTokenError,
  isUnreadableAnswer,
  replyToConversation,
  getChatSession,
  startChatSession,
  startConversation,
  verifyChatPhone,
} from "@/lib/api";

let nextMessageId = 0;
function newMessageId() {
  nextMessageId += 1;
  return `m${nextMessageId}`;
}

const STATUS_LABEL: Record<Exclude<SessionStatus, "ACTIVE">, string> = {
  COMPLETED: "Conversation completed.",
  ABANDONED: "Conversation abandoned.",
  EXPIRED: "Conversation expired.",
  ERROR: "Conversation ended due to an error.",
};

// The "start a new conversation" footer is a testing aid; production customers don't get it.
const SHOW_RESTART_FOOTER = process.env.NODE_ENV !== "production";

// "checking": resolving who this browser is. "needsPhone": it has a pending session and must type its
// number. "ready": it has a verified session. "blocked": it has no usable session.
// "completed": the customer already finished this chat. "inUse": the link was first opened in another
// browser, which keeps the number for now. "expired": the link's time window is over, for everyone.
// "failed": opening the link got an unreadable answer (e.g. a gateway page), so it can only be tried again.
type Access =
  | "checking"
  | "needsPhone"
  | "ready"
  | "blocked"
  | "completed"
  | "inUse"
  | "expired"
  | "failed";

export default function Home() {
  const [access, setAccess] = useState<Access>("checking");
  // The verified number, as told by the backend once the customer has confirmed it.
  const [customerId, setCustomerId] = useState("");
  // The chat this link is for, as told by the backend; undefined means the default chat.
  const [entryCode, setEntryCode] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [options, setOptions] = useState<OptionResponse[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The query string of the open payment sheet (payee details), or null while it is closed.
  const [paySearch, setPaySearch] = useState<string | null>(null);
  // A reply the customer tapped when their chat token had run out. Once they confirm their number again it
  // is sent as if nothing had happened (its bubble is already on screen).
  const [pendingReply, setPendingReply] = useState<string | null>(null);

  const hasStarted = sessionId !== null;
  const isActive = status === "ACTIVE";

  function applyResponse(response: ConversationResponse) {
    setSessionId(response.sessionId);
    setStatus(response.status);
    setOptions(response.options);
    // A rejoined chat comes back with every bubble so far, the last of which is the pending question
    // (and carries its button). It replaces what is on screen rather than adding to it.
    if (response.transcript) {
      const lastBot = response.transcript.map((entry) => entry.role).lastIndexOf("bot");
      setMessages(
        response.transcript.map((entry, index) => ({
          id: newMessageId(),
          role: entry.role,
          // Only the pending question shows buttons (its own, and any inline in its text); an earlier
          // turn has its inline button tokens removed.
          // The customer's earlier answers show a button option's label, not its tag.
          text:
            entry.role === "bot"
              ? index !== lastBot
                ? stripButtonTokens(entry.text)
                : entry.text
              : optionDisplayText(entry.text),
          time: entry.time ? formatClock(new Date(entry.time)) : "",
          button: index === lastBot ? response.button : null,
        }))
      );
      return;
    }
    // Inline button tokens stay in the text: the bubble draws them where they stand.
    setMessages((prev) => [
      ...prev,
      {
        id: newMessageId(),
        role: "bot",
        text: response.message,
        time: formatClock(),
        button: response.button,
      },
    ]);
  }

  // Opened from the WhatsApp CTA link - /?t=<token>, or /?p=<number> plus &e=<chat> for a non-default
  // chat - the link is exchanged for a pending session cookie and dropped from the address bar; the
  // customer must then type their number to get in. Without it (e.g. a reload) the cookie from the
  // earlier visit is what identifies the browser, and the backend remembers which chat the link was for.
  const sessionStarted = useRef(false);
  useEffect(() => {
    // React StrictMode runs effects twice in dev; a second start would race the first.
    if (sessionStarted.current) return;
    sessionStarted.current = true;

    const linkParams = new URLSearchParams(window.location.search);
    const linkToken = linkParams.get("t");
    const linkNumber = linkParams.get("p");
    const linkEntry = linkParams.get("e") ?? undefined;
    const hasLink = Boolean(linkToken || linkNumber);
    void (async () => {
      try {
        // A token wins over a number if a URL somehow carries both.
        const session = linkToken
          ? await startChatSession({ token: linkToken })
          : linkNumber
            ? await startChatSession({ phoneNumber: linkNumber, entryCode: linkEntry })
            : await getChatSession();
        // The link has been handed to the backend; drop it so it isn't left in the address bar.
        if (hasLink) window.history.replaceState(null, "", window.location.pathname);
        setEntryCode(session.entryCode);
        // Finished before: say so straight away, without asking for the number first.
        if (session.completed) {
          setAccess("completed");
          return;
        }
        // No chat token means the number has to be confirmed (again), even if the browser's session is
        // still verified: the token is what runs out after a few idle minutes.
        if (!session.verified || !hasChatToken()) {
          setAccess("needsPhone");
          return;
        }
        // A verified session always comes back with its number (GET /api/chat-session).
        const id = session.customerId ?? (await getChatSession()).customerId ?? "";
        setCustomerId(id);
        setAccess("ready");
        // Open the chat straight away, on a fresh tap of the link and on a reload alike (e.g. coming
        // back from a UPI app). The backend returns the customer's unfinished conversation with its
        // transcript, or "Feedback submitted" if they finished it, so this can't open a second one.
        await handleStart(id, session.entryCode);
      } catch (err) {
        if (isLinkExpired(err)) {
          setAccess("expired");
          return;
        }
        // Finished before: the link and a reload both end here, without asking for the number.
        if (isChatCompleted(err)) {
          setAccess("completed");
          return;
        }
        if (err instanceof ApiError && err.code === "LINK_ALREADY_OPENED") {
          setAccess("inUse");
          return;
        }
        // An unreadable answer is not a refusal. From a link the start may not have happened, so it can
        // only be tried again (the link is still in the address bar); from the browser's own session the
        // number is asked for, which also gets the chat opened again.
        if (isUnreadableAnswer(err)) {
          setError(err instanceof ApiError ? err.message : null);
          setAccess(hasLink ? "failed" : "needsPhone");
          return;
        }
        setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
        setAccess("blocked");
      }
    })();
    // handleStart only uses state setters, which are stable, so running this once is correct.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A finished chat left open in a tab: coming back to it later (switching back to the tab or app, or
  // the browser restoring the page from memory) shows "Feedback submitted" instead of the old chat.
  useEffect(() => {
    if (status !== "COMPLETED") return;
    function showFeedbackSubmitted() {
      setMessages([]);
      setSessionId(null);
      setStatus(null);
      setOptions([]);
      setError(null);
      setPaySearch(null);
      setAccess("completed");
    }
    let wasHidden = document.visibilityState === "hidden";
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") wasHidden = true;
      else if (wasHidden) showFeedbackSubmitted();
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) showFeedbackSubmitted();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [status]);

  // The link's time window is over: whatever was on screen goes, and nothing can be retried.
  function showExpired() {
    setMessages([]);
    setSessionId(null);
    setStatus(null);
    setOptions([]);
    setError(null);
    setPaySearch(null);
    setPendingReply(null);
    setAccess("expired");
  }

  // A chat that was finished (or is found finished) while one is on screen: it goes, "Feedback submitted" stays.
  function showCompleted() {
    setMessages([]);
    setSessionId(null);
    setStatus(null);
    setOptions([]);
    setError(null);
    setPaySearch(null);
    setPendingReply(null);
    setAccess("completed");
  }

  // A reply got an unreadable answer, so it is not known whether the backend took it. Opening the
  // conversation again returns it as it stands (transcript and buttons), so whatever happened shows and
  // nothing is sent twice.
  async function resyncConversation() {
    try {
      applyResponse(await startConversation(customerId, entryCode));
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === "CHAT_COMPLETED") {
        showCompleted();
        return;
      }
      if (isLinkExpired(err)) {
        showExpired();
        return;
      }
      // Nothing to resend here: if the reply was lost, the customer taps it again after the number.
      if (isTokenError(err)) {
        await askForNumberAgain();
        return;
      }
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    }
  }

  // The chat token runs out after a few idle minutes, so the number is asked for again. But if the whole
  // link window is over as well there is nothing to confirm: say the link is expired instead.
  async function askForNumberAgain() {
    try {
      await getChatSession();
    } catch (err) {
      if (isLinkExpired(err)) {
        showExpired();
        return;
      }
      if (isChatCompleted(err)) {
        showCompleted();
        return;
      }
    }
    setAccess("needsPhone");
  }

  async function handleVerify(typedNumber: string) {
    setIsLoading(true);
    setError(null);
    try {
      const session = await verifyChatPhone(typedNumber);
      const id = session.customerId ?? "";
      setCustomerId(id);
      setAccess("ready");
      if (pendingReply !== null) {
        // The customer was asked again mid-chat: carry on with the tap that triggered it.
        const raw = pendingReply;
        setPendingReply(null);
        await sendReply(raw, "", false);
      } else if (!hasStarted) {
        await handleStart(id, session.entryCode ?? entryCode);
      }
    } catch (err) {
      if (isLinkExpired(err)) {
        showExpired();
        return;
      }
      if (isChatCompleted(err)) {
        showCompleted();
        return;
      }
      // An expired or locked session can't be retried from here; a mismatch, a malformed number or an
      // unreadable answer can.
      if (
        err instanceof ApiError &&
        err.code !== "PHONE_MISMATCH" &&
        err.code !== "VALIDATION_FAILED" &&
        !isUnreadableAnswer(err)
      ) {
        setAccess("blocked");
      }
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleStart(
    id: string = customerId,
    entry: string | undefined = entryCode,
    restart = false
  ) {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const response = await startConversation(id, entry, restart);
      applyResponse(response);
    } catch (err) {
      // Finished before: nothing to retry, just tell them (not an error banner).
      if (err instanceof ApiError && err.code === "CHAT_COMPLETED") {
        setAccess("completed");
        return;
      }
      if (isLinkExpired(err)) {
        showExpired();
        return;
      }
      // The chat token ran out (or is missing): ask for the number again.
      if (isTokenError(err)) {
        await askForNumberAgain();
        return;
      }
      // An unreadable answer: no "Start chat" without the number. Confirming it opens the chat again.
      if (isUnreadableAnswer(err)) {
        setError(err instanceof ApiError ? err.message : null);
        setAccess("needsPhone");
        return;
      }
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  // showBubble is false when re-sending a reply whose bubble is already on screen.
  async function sendReply(rawInput: string, displayText: string, showBubble = true) {
    if (!sessionId) return;
    if (showBubble) {
      setMessages((prev) => [
        ...prev,
        { id: newMessageId(), role: "user", text: displayText, time: formatClock() },
      ]);
    }
    setOptions([]);
    setIsLoading(true);
    setError(null);
    try {
      const response = await replyToConversation(sessionId, rawInput);
      applyResponse(response);
    } catch (err) {
      if (isLinkExpired(err)) {
        showExpired();
        return;
      }
      if (isChatCompleted(err)) {
        showCompleted();
        return;
      }
      // The backend isn't waiting for an answer (e.g. the chat moved on in another tab): read it back as it stands.
      if (err instanceof ApiError && err.code === "CHAT_NOT_ACTIVE") {
        await resyncConversation();
        return;
      }
      // The chat token ran out: ask for the number again, then send this reply.
      if (isTokenError(err)) {
        setPendingReply(rawInput);
        await askForNumberAgain();
        return;
      }
      // An unreadable answer: keep the chat on screen and read it back from the backend.
      if (isUnreadableAnswer(err)) {
        await resyncConversation();
        return;
      }
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleRestart() {
    setMessages([]);
    setSessionId(null);
    setStatus(null);
    setOptions([]);
    setError(null);
    // Only a backend started with chat.allow-restart=true honours `restart`; otherwise a finished chat stays finished.
    void handleStart(customerId, entryCode, true);
  }

  function handleSendText(text: string) {
    void sendReply(text, text);
  }

  function handleSelectOption(option: OptionResponse) {
    // The backend matches replies literally for YES/NO, or by plain 1-based index for the
    // generic "OPTION" event code (see WorkflowEngine.matchReply) - eventCode alone is no
    // longer enough to identify which option was picked.
    const rawInput = option.eventCode === "OPTION" ? String(option.optionIndex) : option.eventCode;
    // Once answered, the question keeps its button and note options in its master bubble; the ordinary ones go.
    // After an ordinary answer the button is greyed; after the button's own answer (Add Money) it stays enabled,
    // so a customer who comes back from paying can tap it again.
    const kept = options.filter((o) => parseOption(o.optionLabel).kind !== "plain");
    const keptActive = parseOption(option.optionLabel).kind === "button";
    if (kept.length > 0) {
      setMessages((prev) => {
        let last = -1;
        prev.forEach((m, i) => {
          if (m.role === "bot") last = i;
        });
        return last < 0 ? prev : prev.map((m, i) => (i === last ? { ...m, kept, keptActive } : m));
      });
    }
    void sendReply(rawInput, optionDisplayText(option.optionLabel));
  }

  return (
    <div className="relative mx-auto flex h-dvh w-full max-w-2xl flex-col bg-wa-chat shadow-xl">
      <Header />

      {!hasStarted && access === "needsPhone" ? (
        <PhoneGate onSubmit={handleVerify} disabled={isLoading} />
      ) : !hasStarted ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-wa-chat px-6 text-center">
          <p className="max-w-xs rounded-lg bg-wa-in px-4 py-2 text-[13px] text-wa-meta shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]">
            {access === "checking" && "Opening your chat…"}
            {access === "ready" &&
              (isLoading
                ? "Opening your chat…"
                : "Welcome back. Tap below to continue chatting with HDFC Bank.")}
            {access === "blocked" && "This chat can only be opened from the link we sent you on WhatsApp."}
            {access === "completed" && "Feedback submitted"}
            {access === "inUse" && "This chat is already open on another device."}
            {access === "expired" && "This link is expired"}
            {access === "failed" && "We couldn't open your chat just now."}
          </p>
          {access === "failed" && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full bg-wa-accent px-8 py-2.5 text-sm font-medium text-white transition-opacity hover:brightness-95"
            >
              Try again
            </button>
          )}
          {/* Only a fallback for when opening the chat automatically failed; while it is loading there
              is just the "Opening your chat…" line, so the button doesn't flash up. */}
          {access === "ready" && !isLoading && (
            <button
              type="button"
              onClick={() => handleStart()}
              className="rounded-full bg-wa-accent px-8 py-2.5 text-sm font-medium text-white transition-opacity hover:brightness-95"
            >
              Start chat
            </button>
          )}
          {/* Testing aid, like the restart footer: lets a finished chat be reopened where the backend allows it. */}
          {SHOW_RESTART_FOOTER && access === "completed" && customerId && (
            <button
              type="button"
              onClick={handleRestart}
              disabled={isLoading}
              className="rounded-full bg-wa-accent px-5 py-2 text-sm font-medium text-white transition-opacity hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Start a new conversation
            </button>
          )}
        </div>
      ) : (
        <MessageList
          messages={messages}
          isLoading={isLoading}
          options={isActive ? options : []}
          onSelectOption={handleSelectOption}
          onOpenPay={setPaySearch}
        />
      )}

      {SHOW_RESTART_FOOTER && hasStarted && !isActive && status && (
        <div className="flex flex-col items-center gap-2 bg-wa-bar px-4 py-3">
          <p className="text-[13px] text-wa-meta">{STATUS_LABEL[status]}</p>
          <button
            type="button"
            onClick={handleRestart}
            disabled={isLoading}
            className="rounded-full bg-wa-accent px-5 py-2 text-sm font-medium text-white transition-opacity hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Start a new conversation
          </button>
        </div>
      )}

      {paySearch !== null && <UpiPaySheet search={paySearch} onClose={() => setPaySearch(null)} />}

      {/* The chat token ran out while a chat is on screen: ask for the number over it. The chat stays
          mounted underneath, and the tap that triggered this is sent once the number is confirmed. */}
      {hasStarted && access === "needsPhone" && (
        <div className="absolute inset-0 z-40 flex flex-col bg-wa-chat">
          <PhoneGate onSubmit={handleVerify} disabled={isLoading} />
          {error && (
            <div className="bg-wa-bar px-4 pb-2 pt-2">
              <div className="rounded-lg bg-red-100 px-3 py-2 text-[13px] text-red-800">
                {error}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="bg-wa-bar px-4 pb-2">
          <div className="rounded-lg bg-red-100 px-3 py-2 text-[13px] text-red-800">
            {error}
          </div>
        </div>
      )}

      {hasStarted && isActive && options.length === 0 && (
        <ChatInput onSend={handleSendText} disabled={isLoading} />
      )}

      <Footer />
    </div>
  );
}
