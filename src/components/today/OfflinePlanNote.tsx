"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Shown before planning a day whose saved priorities could not be checked. */
export default function OfflinePlanNote({ dayLabel }: { dayLabel?: string }) {
  const isOnline = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  return (
    <p role="status" className="text-sm text-amber-200">
      {isOnline ? "Couldn\u2019t check for a saved plan." : "You\u2019re offline."} If you
      already chose priorities{dayLabel ? ` for ${dayLabel}` : ""} on another device,
      these will replace them.
    </p>
  );
}
