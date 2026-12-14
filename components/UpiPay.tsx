"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

interface PayParams {
  pa: string | null;
  pn: string | null;
  am: string | null;
  tn: string | null;
  tr: string | null;
  mc: string | null;
}

type Platform = "android" | "ios" | "other";

const IOS_APPS = [
  { name: "Google Pay", pay: "gpay://upi/pay?", open: "gpay://" },
  { name: "PhonePe", pay: "phonepe://pay?", open: "phonepe://" },
  { name: "Paytm", pay: "paytmmp://pay?", open: "paytmmp://" },
  { name: "PayZapp", pay: "payzapp://upi/pay?", open: "payzapp://" },
  { name: "BHIM", pay: "bhim://upi/pay?", open: "bhim://" },
  { name: "CRED", pay: "credpay://upi/pay?", open: "credpay://" },
  { name: "Other UPI app", pay: "upi://pay?", open: "upi://pay" },
];

function detectPlatform(): Platform {
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "android";
  if (
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  ) {
    return "ios";
  }
  return "other";
}

const noSubscription = () => () => {};

function parseParams(search: string): PayParams | "invalid" {
  const qs = new URLSearchParams(search);
  const am = qs.get("am");
  if (am && !/^\d+(\.\d{1,2})?$/.test(am)) return "invalid";
  return {
    pa: qs.get("pa"),
    pn: qs.get("pn"),
    am,
    tn: qs.get("tn"),
    tr: qs.get("tr"),
    mc: qs.get("mc"),
  };
}

function buildQuery(d: PayParams) {

  const p: Record<string, string | null> = {
    pa: d.pa,
    pn: d.pn,
    am: d.am,
    cu: "INR",
    tn: d.tn,
    tr: d.tr,
    mc: d.mc,
  };
  return Object.keys(p)
    .filter((k) => p[k])
    .map((k) => `${k}=${encodeURIComponent(p[k] as string)}`)
    .join("&");
}

const BUTTON =
  "block w-full rounded-xl px-4 py-3.5 text-center text-[15px] font-semibold no-underline transition-colors";
const PRIMARY = `${BUTTON} bg-wa-action text-white hover:bg-wa-action-hover`;
const SECONDARY = `${BUTTON} border border-wa-option-border bg-white/60 text-wa-link hover:bg-wa-option-selected`;

export function UpiPayPanel({
  search,
  returnHint = "WhatsApp",
}: {
  search: string | null;
  returnHint?: string;
}) {
  const platform = useSyncExternalStore<Platform | null>(noSubscription, detectPlatform, () => null);

  const [missingApp, setMissingApp] = useState<string | null>(null);

  const parsed = search === null ? null : parseParams(search);
  const invalid = parsed === "invalid";
  const params = parsed === "invalid" ? null : parsed;
  const launcher = !params || !params.pa || !params.pn;
  const query = !params || launcher ? "" : buildQuery(params);

  const intentUrl = `intent://pay${query ? `?${query}` : ""}#Intent;scheme=upi;end`;

  useEffect(() => {
    if (platform !== "android" || launcher) return;
    const timer = setTimeout(() => {
      window.location.href = intentUrl;
    }, 600);
    return () => clearTimeout(timer);
  }, [platform, launcher, intentUrl]);

  function tryOpen(name: string, url: string) {
    setMissingApp(null);
    let opened = false;
    const onVis = () => {
      if (document.hidden) opened = true;
    };
    const onHide = () => {
      opened = true;
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    window.location.assign(url);
    setTimeout(() => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
      if (!opened) setMissingApp(name);
    }, 1500);
  }

  let title = "Complete your payment";
  let note = "";
  if (invalid) {
    title = "Something went wrong";
    note = "This payment link is invalid.";
  } else if (params) {
    if (launcher) title = "Open a UPI app";
    if (platform === "android") {
      note = `You will be asked to choose a UPI app. After paying, return to ${returnHint}.`;
    } else if (platform === "ios") {
      note = `Choose the UPI app you use. After paying, return to ${returnHint}.`;
    } else if (platform === "other") {
      note = "Please open this link on your mobile phone to pay with a UPI app.";
    }
  }

  return (
    <div className="w-full max-w-[420px] rounded-2xl bg-white p-6 text-center text-wa-text shadow-[0_4px_24px_rgba(15,27,45,0.12)]">
      <h1 className="mb-1 font-[family-name:var(--font-heading)] text-xl font-semibold text-[#0b1a6b]">{title}</h1>
      {params && !launcher && (
        <>
          <p className="mb-4 text-wa-meta">Pay to {params.pn}</p>
          {params.am && <div className="mb-5 mt-2 text-3xl font-bold">₹{params.am}</div>}
        </>
      )}

      {params && !invalid && platform === "android" && (
        <div className="my-2.5">
          <a href={intentUrl} className={PRIMARY}>
            {launcher ? "Open UPI apps" : "Pay with UPI app"}
          </a>
        </div>
      )}

      {params && !invalid && platform === "ios" && (
        <div className="flex flex-col gap-2.5">
          {IOS_APPS.map((app) => {
            const url = launcher ? app.open : app.pay + query;
            return (
              <a
                key={app.name}
                href={url}
                className={SECONDARY}
                onClick={(e) => {
                  e.preventDefault();
                  tryOpen(app.name, url);
                }}
              >
                {app.name}
              </a>
            );
          })}
        </div>
      )}

      {missingApp && (
        <p role="alert" className="mt-4 text-sm leading-snug text-red-600">
          {missingApp} doesn&apos;t seem to be installed. Please try another UPI app.
        </p>
      )}
      {note && (
        <p className={`mt-4 text-sm leading-snug ${invalid ? "text-red-600" : "text-wa-text"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function UpiPaySheet({ search, onClose }: { search: string; onClose: () => void }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Complete your payment"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 px-4 pb-4 sm:items-center"
      onClick={onClose}
    >
      <div className="flex w-full max-w-[420px] flex-col gap-2" onClick={(e) => e.stopPropagation()}>
        <UpiPayPanel search={search} returnHint="this chat" />
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-white px-4 py-3 text-[15px] font-medium text-wa-link shadow-[0_4px_24px_rgba(15,27,45,0.12)] transition-colors hover:bg-wa-option-selected"
        >
          Back to chat
        </button>
      </div>
    </div>
  );
}
