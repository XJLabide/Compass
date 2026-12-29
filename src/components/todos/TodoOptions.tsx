"use client";

import { CalendarDays, Repeat, X } from "lucide-react";

import type { TodoRecurrence } from "@/lib/db/types";
import { shortDate } from "@/lib/today/dates";
import { openPicker } from "@/lib/ui/openPicker";
import { cn } from "@/lib/utils";

const FOCUS_CLASS =
  "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white";

/**
 * The real control, over the whole pill and its border. The text is 16px so an
 * iPhone does not zoom in, though it is never seen.
 */
const COVER_CLASS =
  "absolute -inset-px h-[calc(100%+2px)] w-[calc(100%+2px)] cursor-pointer appearance-none text-base opacity-0 [color-scheme:dark]";

const REPEAT_LABELS: Record<TodoRecurrence, string> = {
  none: "No repeat",
  daily: "Daily",
  weekly: "Weekly",
};

/** When a todo is due and how it repeats, as two pills. */
export default function TodoOptions({
  dueDate,
  recurrence,
  onDueDateChange,
  onRecurrenceChange,
  pillClassName,
}: {
  /** Empty for no date. */
  dueDate: string;
  recurrence: TodoRecurrence;
  onDueDateChange: (date: string) => void;
  onRecurrenceChange: (recurrence: TodoRecurrence) => void;
  /** A button class that suits the surface behind it. */
  pillClassName: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center">
        {/* The tap lands on the date field itself, which opens its picker. */}
        <span className={cn(pillClassName, FOCUS_CLASS, "relative px-4")}>
          <CalendarDays aria-hidden="true" className="h-4 w-4" />
          <span aria-hidden="true">{dueDate ? shortDate(dueDate) : "No date"}</span>
          <input
            type="date"
            aria-label="Due date"
            value={dueDate}
            onClick={(event) => openPicker(event.currentTarget)}
            onChange={(event) => onDueDateChange(event.target.value)}
            className={COVER_CLASS}
          />
        </span>
        {dueDate ? (
          <button
            type="button"
            aria-label="Clear date"
            onClick={() => onDueDateChange("")}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      <span className={cn(pillClassName, FOCUS_CLASS, "relative px-4")}>
        <Repeat aria-hidden="true" className="h-4 w-4" />
        <span aria-hidden="true">{REPEAT_LABELS[recurrence]}</span>
        <select
          aria-label="Repeat"
          value={recurrence}
          onChange={(event) => onRecurrenceChange(event.target.value as TodoRecurrence)}
          className={cn(COVER_CLASS, "[&>option]:bg-[#2a2a2e] [&>option]:text-white")}
        >
          {Object.entries(REPEAT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}
