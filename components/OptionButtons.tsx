"use client";

import { useEffect, useRef, useState } from "react";
import { ActionButton } from "@/components/MessageBubble";
import { RichText } from "@/components/RichText";
import { OptionResponse } from "@/lib/api";
import { parseOption } from "@/lib/optionTag";

// How long the tapped option stays highlighted before the answer is sent: without a pause the options
// are replaced by the answer so fast that the highlight is never seen.
const HIGHLIGHT_MS = 300;

// eventCode alone isn't unique - every numbered option on a node shares "OPTION", disambiguated by
// optionIndex (YES/NO options have no index, so fall back to their label, which is unique since a node
// has at most one YES and one NO).
export function optionKey(option: OptionResponse) {
  return `${option.eventCode}-${option.optionIndex ?? option.optionLabel}`;
}

/** Renders one entry per line, in the order the backend sent them (display order), inside the bot's card.
 * An ordinary option is a full-width outlined button; the tapped one gets a highlighted border and the answer is
 * sent right after (there is no separate submit). An option labelled [[button:Label|url]] is the primary (filled)
 * button that opens its link and, on the first tap, sends the answer; it stays tappable afterwards (later taps only
 * open the link) unless an ordinary option is chosen, which disables it; one labelled [[note:text]] is a block of
 * information that can't be tapped (see lib/optionTag.ts).
 * `frozen` is how an answered question's options stay on screen: the chosen one (`chosenKey`) highlighted, the
 * others disabled. `buttonActive` keeps the button option tappable even then (the answer was the button's own). */
export function OptionButtons({
  options,
  onSelect,
  onOpenPay,
  disabled,
  frozen = false,
  chosenKey,
  buttonActive = false,
}: {
  options: OptionResponse[];
  onSelect: (option: OptionResponse) => void;
  onOpenPay: (search: string) => void;
  disabled: boolean;
  frozen?: boolean;
  chosenKey?: string;
  buttonActive?: boolean;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Nothing is sent after the options have gone.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  function choose(option: OptionResponse) {
    if (chosen !== null) return;
    setChosen(optionKey(option));
    timer.current = setTimeout(() => onSelect(option), HIGHLIGHT_MS);
  }

  // A button option answers on its first tap (its link has just been opened) and stays tappable afterwards:
  // later taps only open the link again.
  const pressed = useRef(false);
  function press(option: OptionResponse) {
    if (pressed.current) return;
    pressed.current = true;
    onSelect(option);
  }

  return (
    <div className="mt-4 flex flex-col gap-2.5">
      {options.map((option) => {
        const key = optionKey(option);
        const parsed = parseOption(option.optionLabel);
        if (parsed.kind === "note") {
          return (
            <div
              key={key}
              className="whitespace-pre-wrap break-words rounded-xl border border-wa-group-border bg-wa-group px-3 py-2.5 text-[14.5px] leading-6 text-wa-text"
            >
              <RichText text={parsed.text} />
            </div>
          );
        }
        if (parsed.kind === "button") {
          return (
            <div key={key} className="-mt-2">
              <ActionButton
                button={parsed.button}
                onOpenPay={onOpenPay}
                onPress={() => press(option)}
                disabled={(frozen && !buttonActive) || disabled || chosen !== null}
              />
            </div>
          );
        }
        const isChosen = key === (chosen ?? chosenKey);
        return (
          <button
            key={key}
            type="button"
            disabled={frozen || disabled || chosen !== null}
            aria-pressed={isChosen}
            onClick={() => choose(option)}
            className={`w-full rounded-xl border px-3 py-3 text-center text-[14.5px] font-medium text-wa-link transition-colors disabled:cursor-not-allowed ${
              isChosen
                ? "border-wa-link bg-wa-option-selected ring-2 ring-wa-link/30 disabled:opacity-100"
                : "border-wa-option-border bg-white/60 hover:brightness-95 disabled:opacity-45"
            }`}
          >
            {option.optionLabel}
          </button>
        );
      })}
    </div>
  );
}
