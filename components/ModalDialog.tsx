"use client";

import { ReactNode, useEffect, useRef } from "react";

/**
 * A modal over the page, built on the native <dialog>: the browser traps focus inside it, makes the page
 * behind it inert, puts it above everything (no z-index), closes it on Escape and gives focus back to what
 * opened it.
 *
 * - `onClose` is called when the browser closes the dialog (Escape) or when the dim area outside the content
 *   is tapped; the caller then stops rendering it.
 * - `dismissible = false` makes it impossible to dismiss with Escape or by tapping outside.
 * - Sizing and look are the caller's `className`. The dialog fills the screen, so a caller that wants a
 *   column adds `mx-auto max-w-...`, and one that wants a dim background adds a `bg-...` colour.
 * - In a browser that has no <dialog>.showModal() (very old WebViews) it is simply shown open in place, which
 *   looks the same because the dialog is positioned fixed over the screen.
 */
export function ModalDialog({
  label,
  onClose,
  dismissible = true,
  className = "",
  children,
}: {
  label: string;
  onClose?: () => void;
  dismissible?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    // Already open: React StrictMode runs effects twice in dev, and showModal() on an open dialog throws.
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        if (!dismissible) e.preventDefault();
      }}
      onClose={onClose}
      onClick={(e) => {
        // Only a tap on the dialog itself (the dim area), not on anything inside it.
        if (dismissible && e.target === e.currentTarget) onClose?.();
      }}
      className={`fixed inset-0 h-dvh max-h-none w-full border-0 bg-transparent p-0 text-inherit backdrop:bg-transparent ${className}`}
    >
      {children}
    </dialog>
  );
}
