"use client";

import { FormEvent, useState } from "react";

// The mobile-number screen: a large heading and a hint at the top, and the number field as a pill at the
// bottom, just above the keyboard. The send arrow appears once something is typed.
export function PhoneGate({
  onSubmit,
  disabled,
}: {
  onSubmit: (phoneNumber: string) => void;
  disabled: boolean;
}) {
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);

  const isValid = /^\d{10}$/.test(value);
  const showError = touched && value.length > 0 && !isValid;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!isValid || disabled) return;
    onSubmit(value);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col px-5 pb-4 pt-6">
      <h1 className="font-[family-name:var(--font-heading)] text-[28px] font-semibold leading-9 text-[#0b1a6b]">
        Let&apos;s start with your mobile number
      </h1>
      <p className="mt-3 text-sm text-wa-text">Ensure you enter the bank registered number</p>

      <div className="flex-1" />

      {showError && (
        <p id="phone-error" role="alert" className="mb-2 px-4 text-[13px] text-red-600">
          Please enter a valid 10-digit mobile number.
        </p>
      )}
      <div className="flex items-center gap-3 rounded-full bg-white/80 px-5 py-3.5 shadow-[0_2px_12px_rgba(15,27,45,0.08)] backdrop-blur-sm">
        <span className="text-[15px] text-[#0b1a6b]">+91</span>
        <span aria-hidden className="h-5 w-px bg-[#c5cbe0]" />
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 10))}
          onBlur={() => setTouched(true)}
          maxLength={10}
          aria-label="Mobile number"
          aria-invalid={showError}
          aria-describedby={showError ? "phone-error" : undefined}
          disabled={disabled}
          placeholder="Mobile No."
          className="min-w-0 flex-1 bg-transparent text-[15px] text-[#0b1a6b] outline-none placeholder:text-[#5a67b3] disabled:opacity-50"
        />
        {value.length > 0 && (
          <button
            type="submit"
            disabled={disabled || !isValid}
            aria-label={disabled ? "Checking" : "Continue"}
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
