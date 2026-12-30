"use client";

import Link from "next/link";

import { useUserData } from "@/lib/data/UserDataProvider";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/**
 * Shown where something needs a day in progress. Days start on Today, where
 * priorities are chosen, so this only points there and never covers the page.
 */
export default function StartDayPrompt({
  action,
  onNavigate,
}: {
  /** What a day is needed for, such as "log meals". */
  action: string;
  onNavigate?: () => void;
}) {
  const { profileLoaded } = useUserData();
  // Until the profile arrives, a day may well be in progress.
  if (!profileLoaded) return null;

  return (
    <section
      aria-labelledby="start-day-title"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-2xl bg-[#18181a] p-5 sm:p-6"
    >
      <div className="min-w-0">
        <h2 id="start-day-title" className="text-base font-semibold text-white">
          No day in progress
        </h2>
        <p className="mt-1 text-sm text-neutral-400">
          Start or reopen your day on Today to {action}.
        </p>
      </div>
      <Link href="/today" onClick={onNavigate} className={SUBMIT_BUTTON_CLASS}>
        Go to Today
      </Link>
    </section>
  );
}
