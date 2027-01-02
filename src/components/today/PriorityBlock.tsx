"use client";

import { Clock } from "lucide-react";

import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import type { DailyPriority, LocalDate } from "@/lib/db/types";
import { dayName } from "@/lib/today/dates";
import {
  OUTCOME_LABELS,
  goalSupportLabel,
  linkedMilestone,
  type GoalRow,
} from "@/lib/today/priorities";
import type { ScheduleEntry } from "@/lib/today/schedule";
import type { TodoRow } from "@/lib/todos/completion";
import {
  BLUE_PRIMARY_BUTTON_CLASS,
  QUIET_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";
import CheckRow from "@/components/ui/CheckRow";

/** The bold block while the day is running: the chosen priorities, in order. */
export default function PriorityBlock({
  priorities,
  goals,
  todos,
  today,
  next,
  isReviewTime,
  busyIds,
  error,
  onToggle,
  onEdit,
  onReview,
}: {
  priorities: DailyPriority[];
  goals: readonly GoalRow[];
  todos: readonly TodoRow[];
  today: LocalDate;
  next: ScheduleEntry | null;
  /** Evening, or an earlier day still open: ending the day becomes the main action. */
  isReviewTime: boolean;
  busyIds: ReadonlySet<string>;
  error: string | null;
  onToggle: (priority: DailyPriority) => void;
  onEdit: () => void;
  onReview: () => void;
}) {
  const doneCount = priorities.filter(({ outcome }) => outcome === "done").length;
  const hasPriorities = priorities.length > 0;

  return (
    <Block labelledBy="priorities-heading">
      {hasPriorities ? (
        <>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 id="priorities-heading" className="text-base font-semibold">
              Your priorities
            </h2>
            <span className="shrink-0 text-sm tabular-nums text-[#c1d2da]">
              {doneCount} of {priorities.length} done
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Priorities done"
            aria-valuemin={0}
            aria-valuemax={priorities.length}
            aria-valuenow={doneCount}
            aria-valuetext={`${doneCount} of ${priorities.length} done`}
            className="mb-4 h-2 overflow-hidden rounded-full bg-[#34606f]"
          >
            <div
              className="h-full rounded-full bg-[#19c6ed] transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${(doneCount / priorities.length) * 100}%` }}
            />
          </div>
          <ol className="space-y-2">
            {priorities.map((priority, index) => (
              <li key={priority.id}>
                <CheckRow
                  tone="block"
                  large={index === 0}
                  label={priority.title}
                  checked={priority.outcome === "done"}
                  busy={busyIds.has(priority.id)}
                  onToggle={() => onToggle(priority)}
                  detail={
                    <PriorityDetail
                      priority={priority}
                      goals={goals}
                      todos={todos}
                      today={today}
                    />
                  }
                />
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <h2
            id="priorities-heading"
            className={BLOCK_STATEMENT_CLASS}
          >
            {isReviewTime ? "Ready to end the day?" : "What should come first?"}
          </h2>
          <p className="mt-2 text-sm text-[#c1d2da]">
            You haven&apos;t chosen priorities for this day.
          </p>
        </>
      )}

      {next ? (
        <p className="mt-4 flex items-start gap-2 text-sm text-[#c1d2da]">
          <Clock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">
            Next: {next.title} at <span className="tabular-nums">{next.startTime}</span>
          </span>
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap gap-2">
        {isReviewTime ? (
          <button type="button" onClick={onReview} className={BLUE_PRIMARY_BUTTON_CLASS}>
            End day
          </button>
        ) : null}
        <button
          type="button"
          onClick={onEdit}
          aria-label={hasPriorities ? "Edit priorities" : undefined}
          className={
            hasPriorities || isReviewTime ? QUIET_BUTTON_CLASS : BLUE_PRIMARY_BUTTON_CLASS
          }
        >
          {hasPriorities ? "Edit" : "Choose priorities"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-rose-200">
          {error}
        </p>
      ) : null}
    </Block>
  );
}

/** Goal, origin, and what happened to the linked todo, one line each. */
export function PriorityDetail({
  priority,
  goals,
  todos,
  today,
}: {
  priority: DailyPriority;
  goals: readonly GoalRow[];
  todos: readonly TodoRow[];
  today: LocalDate;
}) {
  const goal = goals.find(({ id }) => id === priority.goalId);
  const isTodoFinished = todos.some(
    ({ id, data }) => id === priority.todoId && data.done,
  );
  const isStepFinished = Boolean(goal && linkedMilestone(goal, priority)?.done);
  const lines = [
    goal ? goalSupportLabel(goal.data, today) : null,
    priority.carriedFrom ? `Carried from ${dayName(priority.carriedFrom, today)}` : null,
    priority.outcome && priority.outcome !== "done"
      ? OUTCOME_LABELS[priority.outcome]
      : null,
    isTodoFinished && priority.outcome !== "done" ? "Todo finished" : null,
    isStepFinished && priority.outcome !== "done" ? "Milestone finished" : null,
  ].filter((line): line is string => line !== null);
  if (lines.length === 0) return null;
  return (
    <>
      {lines.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </>
  );
}
