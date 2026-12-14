"use client";

import { useEffect, useRef } from "react";
import { OptionResponse } from "@/lib/api";
import { ChatMessage, MessageBubble } from "./MessageBubble";
import { OptionButtons } from "./OptionButtons";

export function MessageList({
  messages,
  isLoading,
  options,
  onSelectOption,
  onOpenPay,
}: {
  messages: ChatMessage[];
  isLoading: boolean;
  options: OptionResponse[];
  onSelectOption: (option: OptionResponse) => void;
  onOpenPay: (search: string) => void;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, options.length, isLoading]);

  return (
    <div className="wa-wallpaper flex-1 space-y-3 overflow-y-auto px-5 py-4">
      {messages.map((message, i) => {
        // The question still waiting for an answer shows its live options inside its card. Once answered, the card
        // keeps them (this browser session only): the chosen one highlighted, the others disabled.
        const pending = i === messages.length - 1 && message.role === "bot" && options.length > 0;
        const shown = pending ? options : (message.kept ?? []);
        return (
          <MessageBubble key={message.id} message={message} onOpenPay={onOpenPay}>
            {shown.length > 0 && (
              <OptionButtons
                options={shown}
                onSelect={pending ? onSelectOption : () => {}}
                onOpenPay={onOpenPay}
                disabled={pending && isLoading}
                frozen={!pending}
                chosenKey={message.chosenKey}
                buttonActive={message.keptActive}
              />
            )}
          </MessageBubble>
        );
      })}

      {isLoading && (
        <div className="flex justify-start">
          <div className="flex items-center gap-1 rounded-2xl bg-white/90 px-4 py-3.5 shadow-[0_2px_12px_rgba(15,27,45,0.06)]">
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-wa-meta [animation-delay:-0.3s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-wa-meta [animation-delay:-0.15s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-wa-meta" />
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
