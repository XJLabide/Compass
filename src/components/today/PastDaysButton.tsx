"use client";

import { CalendarDays } from "lucide-react";

import {
  backfillMinDate,
  isWithinBackfillWindow,
} from "@/components/checkin/DatePicker";
import type { LocalDate } from "@/lib/db/types";
import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { openPicker } from "@/lib/ui/openPicker";
import { cn } from "@/lib/utils";

/**
 * A "Past days" pill, an icon alone on phones, covered by a transparent native date input. The tap lands
 * on the input itself, so Safari on iPhone opens its picker without any script,
 * and screen readers meet a normal, labelled date field.
 */
export default function PastDaysButton({
  date,
  today,
  onPick,
  onPickOlder,
}: {
  date: LocalDate;
  today: LocalDate;
  onPick: (date: LocalDate) => void;
  /** Opens a day too old to edit. Without it only the past week can be picked. */
  onPickOlder?: (date: LocalDate) => void;
}) {
  const minDate = backfillMinDate(today);
  return (
    <span
      className={cn(
        SOLID_BUTTON_CLASS,
        "relative w-11 whitespace-nowrap px-0 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white sm:w-auto sm:px-5",
      )}
    >
      <CalendarDays aria-hidden="true" className="h-5 w-5 shrink-0 sm:h-4 sm:w-4" />
      <span aria-hidden="true" className="hidden sm:inline">Past days</span>
      <input
        type="date"
        aria-label="Past days"
        value={date}
        min={onPickOlder ? undefined : minDate}
        max={today}
        onClick={(event) => openPicker(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          openPicker(event.currentTarget);
        }}
        onChange={(event) => {
          const next = event.target.value;
          if (!next) return;
          if (isWithinBackfillWindow(next, today, minDate)) onPick(next);
          else if (next < minDate) onPickOlder?.(next);
        }}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0 [color-scheme:dark]"
      />
    </span>
  );
}
