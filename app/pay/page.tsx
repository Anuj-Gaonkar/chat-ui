"use client";

import { useSyncExternalStore } from "react";
import { UpiPayPanel } from "@/components/UpiPay";

const noSubscription = () => () => {};

export default function PayPage() {
  const search = useSyncExternalStore(noSubscription, () => window.location.search, () => null);

  return (
    <main className="flex min-h-dvh items-center justify-center app-bg px-4 py-4">
      <UpiPayPanel search={search} />
    </main>
  );
}
