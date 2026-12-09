# Modern web revamp

Status tracker and plan for modernising the chat UI with the Chrome team's
[Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance), without disturbing `master`.
Update the status table whenever a step merges.

## Ground rules

- **Browser target: Baseline 2020** (also stated in `CLAUDE.md`). Customers open the chat from WhatsApp, often on
  older Android phones and WebViews. Anything newer needs a plain fallback. No "volatile" (single-engine) or
  origin-trial features.
- **No feature flags.** Each step is a small PR that can be reverted on its own.
- **No behaviour change mixed with a visual change** in the same PR.
- **Read `node_modules/next/dist/docs/` first** (see `AGENTS.md`): this Next.js version has breaking changes.
- Nothing is changed without the owner's approval; show the diff plan first.

## Branch strategy

```
master ─────●────●────●────●───── (ongoing feature work)
             \        ↑ merge master INTO the integration branch regularly
              revamp/modern-web          (integration branch)
                 ├─ revamp/01-dialogs
                 ├─ revamp/02-input-and-forms
                 ├─ revamp/03-a11y
                 └─ revamp/04-css-tokens ...
```

1. Each step: branch `revamp/NN-name` from the up-to-date `revamp/modern-web`, open a PR **into
   `revamp/modern-web`** (not `master`).
2. Merge `master` into `revamp/modern-web` at least weekly (never the reverse) to keep conflicts small. Watch
   `OptionButtons.tsx`, `UpiPay.tsx`, `MessageBubble.tsx` and `globals.css`, which feature work also touches.
3. When the steps are done and tested, one final PR `revamp/modern-web` → `master`.
4. Preview side by side with master using a worktree on another port:
   `git worktree add ../chat-ui-revamp revamp/modern-web` (`npm run dev` uses port 3001; pass `-p` for another).
5. Rollback: revert a step's merge (`git revert -m 1 <merge>`), or delete the integration branch; master is
   untouched.

## Setup (once per machine)

```
claude plugin marketplace add GoogleChrome/modern-web-guidance
claude plugin install modern-web-guidance@googlechrome
```

Or `npx modern-web-guidance@latest install` (recommended by the project; supports automatic updates).
Guides can also be read without installing: `npx modern-web-guidance@latest search "<query>"`, then
`npx modern-web-guidance@latest retrieve "<guide-id>"`. Restart Claude Code after installing.

## Status

| Step | Branch | What | Status |
| --- | --- | --- | --- |
| 0 | `revamp/01-dialogs` | Baseline target in `CLAUDE.md` | Merged (PR #24) |
| 1 | `revamp/01-dialogs` | Native `<dialog>` via `components/ModalDialog.tsx` for the UPI payment sheet and the re-enter-number overlay | Merged (PR #24) |
| 2 | `revamp/02-input-and-forms` | Input attributes: `enterKeyHint`, `autoComplete`, `inputMode`, aria-labels on `ChatInput` and `PhoneGate` | Pushed, PR not yet opened or merged |
| 3 | `revamp/03-a11y` | Accessibility pass | Not started |
| 4 | `revamp/04-css-tokens` | CSS tokens and layout | Not started |
| 5 | `revamp/05-performance` | Performance, only if measured | Not started |

## What is done

**Step 1.** `ModalDialog` wraps the native `<dialog>` (focus trap, inert background, Escape, focus restore, top
layer) with an open-in-place fallback when `showModal()` is missing. `UpiPaySheet` and the "confirm your number
again" overlay in `app/page.tsx` use it; the latter is non-dismissible.

**Step 2.** Attributes only. Deliberately left out because they are newer than Baseline 2020 or unnecessary:
`field-sizing: content` (Baseline 2024), `:user-invalid` (Baseline 2023; `PhoneGate` already validates after
the field is touched), and IME-safe Enter (a single-line `<input>` in a `<form>` already does not submit
mid-composition).

## Remaining steps

**Step 3: accessibility** (`revamp/03-a11y`)
- Live region (`role="log"` / `aria-live="polite"`) so new bot messages are announced. Check `MessageList.tsx`.
- Check focus handling after options are tapped and after dialogs close.
- `prefers-reduced-motion` for any transitions/animations (`transition-*` classes, typing indicator).
- Keep `aria-pressed`, `aria-invalid`, `aria-describedby` accurate; make sure the `Add money` action button and
  option buttons have clear names.
- Visible focus styles (`focus-visible`) on buttons and inputs; contrast check of `--wa-meta` on the bubble
  colours.

**Step 4: CSS tokens and layout** (`revamp/04-css-tokens`), its own PR because it touches the most files
- Consider `oklch` tokens in `globals.css` only if Baseline 2020 allows it (oklch is Baseline 2023): otherwise
  keep hex tokens and use a fallback declaration first.
- Container queries are Baseline 2023, so likely skip; keep the `sm:` breakpoints.
- `text-wrap: pretty` is progressive enhancement (ignored where unsupported) and is safe on message bubbles.

**Step 5: performance** only if measurements show a need; the chat is small.

For each step, ask the skill what is safe at Baseline 2020 before coding.

## Manual regression checklist (run per PR, ideally on Android Chrome, iOS Safari, WhatsApp in-app browser)

Open link → phone gate → chat → tap an option → UPI pay (Android auto-launch + return; iOS app buttons + "not
installed" message) → return to chat → completed screen → expired link. Also: token expiry mid-chat (number
re-entry dialog, the tapped reply is sent after confirming), Esc / tap outside on the payment sheet.

Always run `npx tsc --noEmit`, `npx eslint app components` and `npm run build` before opening a PR.

## Resuming

1. `git fetch origin && git switch revamp/modern-web && git pull --ff-only`
2. Check the Status table above against merged PRs.
3. `git switch -c revamp/NN-name`, do the next step, open a PR into `revamp/modern-web`.
4. Update the Status table in that PR.
