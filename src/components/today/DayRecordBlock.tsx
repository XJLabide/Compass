"use client";

import type { DailyPriority, LocalDate, PriorityOutcome } from "@/lib/db/types";
import { OUTCOME_LABELS, type GoalRow } from "@/lib/today/priorities";
import type { TodoRow } from "@/lib/todos/completion";
import {
  BLUE_HERO_BACKGROUND_STYLE,
  BLUE_HERO_CARD_CLASS,
  SOLID_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";
import OutcomeChoice from "./OutcomeChoice";
import { PriorityDetail } from "./PriorityBlock";

const HEADING_CLASS = "text-[26px] font-semibold leading-tight tracking-tight";

/** The bold block after the day is reviewed: what happened, and a way back. */
export function ClosedDayBlock({
  priorities,
  saving,
  error,
  onReopen,
}: {
  priorities: DailyPriority[];
  saving: boolean;
  error: string | null;
  onReopen: () => void;
}) {
  return (
    <section
      aria-labelledby="closed-day-heading"
      style={BLUE_HERO_BACKGROUND_STYLE}
      className={BLUE_HERO_CARD_CLASS}
    >
      <h2 id="closed-day-heading" className={HEADING_CLASS}>
        Today is closed
      </h2>
      {priorities.length > 0 ? (
        <ul aria-label="How your priorities went" className="mt-4 divide-y divide-white/10">
          {priorities.map((priority) => (
            <li key={priority.id} className="py-3 first:pt-0">
              <p className="break-words text-base font-medium">{priority.title}</p>
              {priority.outcome ? (
                <p className="text-sm text-[#c1d2da]">{OUTCOME_LABELS[priority.outcome]}</p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-[#c1d2da]">
          Rest well. You can choose tomorrow&apos;s priorities in the morning.
        </p>
      )}
      <button
        type="button"
        onClick={onReopen}
        disabled={saving}
        className={`${SOLID_BUTTON_CLASS} mt-4`}
      >
        {saving ? "Reopening..." : "Reopen today"}
      </button>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-rose-200">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/** The bold block for a past day: its priorities, with outcomes still editable. */
export function PastDayBlock({
  priorities,
  goals,
  todos,
  date,
  busyIds,
  error,
  onOutcome,
}: {
  priorities: DailyPriority[];
  goals: readonly GoalRow[];
  todos: readonly TodoRow[];
  date: LocalDate;
  busyIds: ReadonlySet<string>;
  error: string | null;
  onOutcome: (priority: DailyPriority, outcome: PriorityOutcome) => void;
}) {
  return (
    <section
      aria-labelledby="past-day-heading"
      style={BLUE_HERO_BACKGROUND_STYLE}
      className={BLUE_HERO_CARD_CLASS}
    >
      <h2 id="past-day-heading" className={HEADING_CLASS}>
        {priorities.length > 0 ? "How your priorities went" : "No priorities this day"}
      </h2>
      {priorities.length > 0 ? (
        <ul className="mt-5 divide-y divide-white/10">
          {priorities.map((priority) => (
            <li key={priority.id} className="py-4 first:pt-0 last:pb-0">
              <OutcomeChoice
                tone="block"
                name={`outcome-${priority.id}`}
                legend={priority.title}
                value={priority.outcome}
                disabled={busyIds.has(priority.id)}
                onChange={(outcome) => onOutcome(priority, outcome)}
              />
              <div className="mt-2 text-sm text-[#c1d2da]">
                <PriorityDetail
                  priority={{ ...priority, outcome: undefined }}
                  goals={goals}
                  todos={todos}
                  today={date}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-[#c1d2da]">
          Its schedule and routines are still here.
        </p>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-rose-200">
          {error}
        </p>
      ) : null}
    </section>
  );
}
