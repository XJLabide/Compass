"use client";

import { CalendarDays } from "lucide-react";

import {
  backfillMinDate,
  isWithinBackfillWindow,
} from "@/components/checkin/DatePicker";
import type { LocalDate } from "@/lib/db/types";
import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";

function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // Unsupported or not allowed: the browser's own tap or typing still works.
  }
}

/**
 * A "Past days" pill covered by a transparent native date input. The tap lands
 * on the input itself, so Safari on iPhone opens its picker without any script,
 * and screen readers meet a normal, labelled date field.
 */
export default function PastDaysButton({
  date,
  today,
  onPick,
}: {
  date: LocalDate;
  today: LocalDate;
  onPick: (date: LocalDate) => void;
}) {
  const minDate = backfillMinDate(today);
  return (
    <span
      className={`${SOLID_BUTTON_CLASS} relative whitespace-nowrap has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white`}
    >
      <CalendarDays aria-hidden="true" className="h-4 w-4" />
      <span aria-hidden="true">Past days</span>
      <input
        type="date"
        aria-label="Past days"
        value={date}
        min={minDate}
        max={today}
        onClick={(event) => openPicker(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          openPicker(event.currentTarget);
        }}
        onChange={(event) => {
          const next = event.target.value;
          if (next && isWithinBackfillWindow(next, today, minDate)) onPick(next);
        }}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 [color-scheme:dark]"
      />
    </span>
  );
}
