"use client";

import { useEffect, useRef, useState } from "react";
import { AllSet } from "@/components/AllSet";
import { ChatInput } from "@/components/ChatInput";
import { Header } from "@/components/Header";
import { ChatMessage, formatClock } from "@/components/MessageBubble";
import { UpiPaySheet } from "@/components/UpiPay";
import { MessageList } from "@/components/MessageList";
import { PhoneGate } from "@/components/PhoneGate";
import { stripButtonTokens } from "@/lib/buttonToken";
import { type Access, GENERIC, accessMessage } from "@/lib/messages";
import { optionKey } from "@/components/OptionButtons";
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

const DEMO_MODE = process.env.NEXT_PUBLIC_CHAT_DEMO_MODE === "true";

const ERROR_BANNER =
  "rounded-2xl border border-red-200 bg-white/90 px-4 py-3 text-sm leading-5 text-red-700 shadow-[0_2px_12px_rgba(15,27,45,0.06)]";

const ALL_SET_MS = 1800;

const SHOW_RESTART_FOOTER = DEMO_MODE || process.env.NODE_ENV !== "production";

export default function Home() {
  const [access, setAccess] = useState<Access>("checking");

  const [customerId, setCustomerId] = useState("");

  const [entryCode, setEntryCode] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [options, setOptions] = useState<OptionResponse[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [paySearch, setPaySearch] = useState<string | null>(null);

  const [pendingReply, setPendingReply] = useState<string | null>(null);

  const [showAllSet, setShowAllSet] = useState(false);

  const hasStarted = sessionId !== null;
  const isActive = status === "ACTIVE";

  function applyResponse(response: ConversationResponse) {
    setSessionId(response.sessionId);
    setStatus(response.status);
    setOptions(response.options);

    if (response.transcript) {
      const lastBot = response.transcript.map((entry) => entry.role).lastIndexOf("bot");
      setMessages(
        response.transcript.map((entry, index) => ({
          id: newMessageId(),
          role: entry.role,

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

  const sessionStarted = useRef(false);
  useEffect(() => {

    if (sessionStarted.current) return;
    sessionStarted.current = true;

    const linkParams = new URLSearchParams(window.location.search);
    const linkToken = linkParams.get("t");
    const linkNumber = linkParams.get("p");
    const linkEntry = linkParams.get("e") ?? undefined;
    const hasLink = Boolean(linkToken || linkNumber);
    void (async () => {
      try {

        const session = linkToken
          ? await startChatSession({ token: linkToken })
          : linkNumber
            ? await startChatSession({ phoneNumber: linkNumber, entryCode: linkEntry })
            : await getChatSession();

        if (hasLink) window.history.replaceState(null, "", window.location.pathname);
        setEntryCode(session.entryCode);

        if (session.completed) {
          setAccess("completed");
          return;
        }

        if (!session.verified || !hasChatToken()) {
          setAccess("needsPhone");
          return;
        }

        const id = session.customerId ?? (await getChatSession()).customerId ?? "";
        setCustomerId(id);
        setAccess("ready");

        await handleStart(id, session.entryCode);
      } catch (err) {
        if (isLinkExpired(err)) {
          setAccess("expired");
          return;
        }

        if (isChatCompleted(err)) {
          setAccess("completed");
          return;
        }
        if (err instanceof ApiError && err.code === "LINK_ALREADY_OPENED") {
          setAccess("inUse");
          return;
        }

        if (isUnreadableAnswer(err)) {
          setError(err instanceof ApiError ? err.message : null);
          setAccess(hasLink ? "failed" : "needsPhone");
          return;
        }
        setError(err instanceof ApiError ? err.message : GENERIC);
        setAccess("blocked");
      }
    })();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

      if (isTokenError(err)) {
        await askForNumberAgain();
        return;
      }
      setError(err instanceof ApiError ? err.message : GENERIC);
    }
  }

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

      const celebrate = pendingReply === null && !hasStarted;
      const minimumShown = celebrate ? new Promise((resolve) => setTimeout(resolve, ALL_SET_MS)) : null;
      if (celebrate) setShowAllSet(true);
      if (pendingReply !== null) {

        const raw = pendingReply;
        setPendingReply(null);
        await sendReply(raw, "", false);
      } else if (!hasStarted) {
        await handleStart(id, session.entryCode ?? entryCode);
        await minimumShown;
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
      if (err instanceof ApiError && err.code === "TOO_MANY_ATTEMPTS" && !hasStarted) {
        setError(null);
        setAccess("locked");
        return;
      }

      if (
        err instanceof ApiError &&
        err.code !== "PHONE_MISMATCH" &&
        err.code !== "VALIDATION_FAILED" &&
        !isUnreadableAnswer(err)
      ) {
        setAccess("blocked");
      }
      setError(err instanceof ApiError ? err.message : GENERIC);
    } finally {
      setShowAllSet(false);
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

      if (err instanceof ApiError && err.code === "CHAT_COMPLETED") {
        setAccess("completed");
        return;
      }
      if (isLinkExpired(err)) {
        showExpired();
        return;
      }

      if (isTokenError(err)) {
        await askForNumberAgain();
        return;
      }

      if (isUnreadableAnswer(err)) {
        setError(err instanceof ApiError ? err.message : null);
        setAccess("needsPhone");
        return;
      }
      setError(err instanceof ApiError ? err.message : GENERIC);
    } finally {
      setIsLoading(false);
    }
  }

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

      if (err instanceof ApiError && err.code === "CHAT_NOT_ACTIVE") {
        await resyncConversation();
        return;
      }

      if (isTokenError(err)) {
        setPendingReply(rawInput);
        await askForNumberAgain();
        return;
      }

      if (isUnreadableAnswer(err)) {
        await resyncConversation();
        return;
      }
      setError(err instanceof ApiError ? err.message : GENERIC);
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
    setPaySearch(null);
    setPendingReply(null);

    void handleStart(customerId, entryCode, true);
  }

  function handleSendText(text: string) {
    void sendReply(text, text);
  }

  function handleSelectOption(option: OptionResponse) {

    const rawInput = option.eventCode === "OPTION" ? String(option.optionIndex) : option.eventCode;

    const keptActive = parseOption(option.optionLabel).kind === "button";
    const kept = options;
    const chosenKey = optionKey(option);
    setMessages((prev) => {
      let last = -1;
      prev.forEach((m, i) => {
        if (m.role === "bot") last = i;
      });
      return last < 0 ? prev : prev.map((m, i) => (i === last ? { ...m, kept, chosenKey, keptActive } : m));
    });
    void sendReply(rawInput, optionDisplayText(option.optionLabel));
  }

  if (showAllSet) {
    return (
      <div className="relative mx-auto flex h-dvh w-full max-w-2xl flex-col app-bg shadow-xl">
        <AllSet />
      </div>
    );
  }

  return (
    <div className="relative mx-auto flex h-dvh w-full max-w-2xl flex-col app-bg shadow-xl">
      <Header />

      {!hasStarted && access === "needsPhone" ? (
        <PhoneGate onSubmit={handleVerify} disabled={isLoading} />
      ) : !hasStarted ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
          <p className="max-w-sm rounded-2xl bg-white/90 px-5 py-4 text-[15px] leading-6 text-wa-text shadow-[0_2px_12px_rgba(15,27,45,0.06)]">
            {accessMessage(access, isLoading)}
          </p>
          {(access === "failed" || access === "locked") && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-wa-action px-8 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-wa-action-hover"
            >
              Try again
            </button>
          )}
          {access === "ready" && !isLoading && (
            <button
              type="button"
              onClick={() => handleStart()}
              className="rounded-xl bg-wa-action px-8 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-wa-action-hover"
            >
              Start chat
            </button>
          )}
          {SHOW_RESTART_FOOTER && access === "completed" && customerId && (
            <button
              type="button"
              onClick={handleRestart}
              disabled={isLoading}
              className="rounded-xl bg-wa-action px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-wa-action-hover disabled:cursor-not-allowed disabled:opacity-50"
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

      {SHOW_RESTART_FOOTER && hasStarted && status && (DEMO_MODE || status !== "ACTIVE") && (
        <div className="flex flex-col items-center gap-2 px-5 py-3">
          {status !== "ACTIVE" && <p className="text-sm text-wa-meta">{STATUS_LABEL[status]}</p>}
          <button
            type="button"
            onClick={handleRestart}
            disabled={isLoading}
            className="rounded-xl bg-wa-action px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-wa-action-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {status === "ACTIVE" ? "Restart" : "Start a new conversation"}
          </button>
        </div>
      )}

      {paySearch !== null && <UpiPaySheet search={paySearch} onClose={() => setPaySearch(null)} />}

      {hasStarted && access === "needsPhone" && (
        <div className="absolute inset-0 z-40 flex flex-col app-bg">
          <PhoneGate onSubmit={handleVerify} disabled={isLoading} />
          {error && (
            <div className="px-5 pb-3">
              <div role="alert" className={ERROR_BANNER}>
                {error}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="px-5 pb-3">
          <div role="alert" className={ERROR_BANNER}>
            {error}
          </div>
        </div>
      )}

      {hasStarted && isActive && options.length === 0 && (
        <ChatInput onSend={handleSendText} disabled={isLoading} />
      )}
    </div>
  );
}
