"use client";

import { FormEvent, useState } from "react";

export function ChatInput({
  onSend,
  disabled,
}: {
  onSend: (text: string) => void;
  disabled: boolean;
}) {
  const [value, setValue] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue("");
  }

  return (
    <form onSubmit={handleSubmit} className="px-5 pb-4 pt-2">
      <div className="flex items-center gap-3 rounded-full bg-white/80 px-5 py-3.5 shadow-[0_2px_12px_rgba(15,27,45,0.08)] backdrop-blur-sm">
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={disabled}
          aria-label="Message"
          placeholder="Type a message"
          className="min-w-0 flex-1 bg-transparent text-[15px] text-[#0b1a6b] outline-none placeholder:text-[#5a67b3] disabled:opacity-50"
        />
        {value.trim() && (
          <button
            type="submit"
            disabled={disabled}
            aria-label="Send"
            className="flex h-8 w-8 shrink-0 items-center justify-center text-[#1a47e0] transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden>
              <path d="M2.5 11.2 20.8 3.3c.8-.3 1.5.4 1.2 1.2l-7.9 18.3c-.4.9-1.7.8-1.9-.2l-1.5-7-7-1.5c-1-.2-1.1-1.5-.2-1.9Z" />
            </svg>
          </button>
        )}
      </div>
    </form>
  );
}
