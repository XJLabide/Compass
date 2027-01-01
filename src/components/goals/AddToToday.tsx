"use client";

import Link from "next/link";
import { writeBatch } from "firebase/firestore";
import { Check } from "lucide-react";

import { useDay } from "@/components/today/useTodayData";
import { InlineError } from "@/components/ui/Card";
import { dailyPath } from "@/lib/db/paths";
import type { LocalDate } from "@/lib/db/types";
import { getFirebaseDb } from "@/lib/firebase";
import {
  addPriority,
  goalNextStep,
  isSamePriority,
  MAX_PRIORITIES,
  stagePriorities,
  type GoalRow,
} from "@/lib/today/priorities";
import { QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";

const ignore = () => {};

/** Puts a goal's next step on the day in progress, as the reminder on Today does. */
export default function AddToToday({
  uid,
  goal,
  today,
}: {
  uid: string;
  goal: GoalRow;
  today: LocalDate;
}) {
  const day = useDay(`${uid}/daily/${today}`, () => dailyPath(uid, today), ignore);
  const { busy, error, run } = useGuardedAction("Couldn't add that to Today. Try again.");
  // The list is stored whole, so adding to one that is not known could erase it.
  if (day.status !== "confirmed") return null;

  const priorities = day.data?.priorities ?? [];
  const step = goalNextStep(goal);
  const isAdded = priorities.some((priority) => isSamePriority(priority, step));
  if (isAdded || priorities.length >= MAX_PRIORITIES) {
    return (
      <Link href="/today" className={QUIET_BUTTON_CLASS}>
        {isAdded ? (
          <>
            <Check aria-hidden="true" className="h-4 w-4" />
            On today&apos;s list
          </>
        ) : (
          "Today is full"
        )}
      </Link>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-disabled={busy.has("add") || undefined}
        onClick={() =>
          void run("add", () => {
            const batch = writeBatch(getFirebaseDb());
            stagePriorities(batch, uid, today, addPriority(priorities, step));
            return batch.commit();
          })
        }
        className={QUIET_BUTTON_CLASS}
      >
        {step.title === goal.data.title ? "Add to today" : "Add next step to today"}
      </button>
      <InlineError>{error}</InlineError>
    </>
  );
}
