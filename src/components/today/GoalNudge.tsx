"use client";

import Link from "next/link";
import { useState } from "react";
import { X } from "lucide-react";

import type { LocalDate } from "@/lib/db/types";
import { goalNextStep, goalUrgencyLabel, type GoalRow } from "@/lib/today/priorities";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { CARD_LINK_CLASS } from "@/components/ui/Card";

const DISMISSED_KEY = "compass.goalNudgeDismissedOn";

function readDismissedDate(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

/** One quiet line when nothing chosen today supports the most urgent goal. */
export default function GoalNudge({
  goal,
  today,
  canAdd,
  busy,
  onAdd,
}: {
  goal: GoalRow;
  today: LocalDate;
  canAdd: boolean;
  busy: boolean;
  onAdd: () => void;
}) {
  const [dismissedDate, setDismissedDate] = useState(readDismissedDate);
  if (dismissedDate === today) return null;

  const dismiss = () => {
    setDismissedDate(today);
    try {
      window.localStorage.setItem(DISMISSED_KEY, today);
    } catch {
      // Private browsing can refuse storage; it stays hidden until a reload.
    }
  };

  const label = goalUrgencyLabel(goal.data, today);
  const urgency = goal.data.deadlineLocalDate
    ? label.charAt(0).toUpperCase() + label.slice(1)
    : `It's ${label}`;
  const nextStep = goalNextStep(goal).title;
  return (
    <aside
      aria-label="Goal reminder"
      className="flex items-start gap-2 rounded-2xl bg-[#18181a] py-2 pl-5 pr-2 sm:pl-6"
    >
      <div className="min-w-0 flex-1 pt-2.5">
        <p className="break-words text-sm text-neutral-100">
          Nothing today moves {goal.data.title} forward. {urgency}.
        </p>
        {canAdd && nextStep !== goal.data.title ? (
          <p className="break-words text-sm text-neutral-400">Next step: {nextStep}</p>
        ) : null}
        {canAdd ? (
          <button
            type="button"
            onClick={onAdd}
            aria-disabled={busy || undefined}
            className={`${CARD_BUTTON_CLASS} mb-1 mt-2`}
          >
            Add to today
          </button>
        ) : (
          <Link href="/goals" className={CARD_LINK_CLASS}>
            Open goals
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss for today"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-[#242427] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <X className="h-5 w-5" />
      </button>
    </aside>
  );
}
