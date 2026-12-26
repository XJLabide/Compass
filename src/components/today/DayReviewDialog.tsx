"use client";

import { useEffect, useId, useRef, useState } from "react";

import type {
  DailyPriority,
  LocalDate,
  PriorityOutcome,
} from "@/lib/db/types";
import {
  isCarriedFrom,
  isSamePriority,
  planCarryOver,
  withPriorityField,
} from "@/lib/today/priorities";
import type { TodoRow } from "@/lib/todos/completion";
import { QUIET_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import OfflinePlanNote from "./OfflinePlanNote";
import OutcomeChoice from "./OutcomeChoice";
import { InlineError } from "./SectionCard";
import TodayDialog, { TodayDialogBody, TodayDialogFooter } from "./TodayDialog";
import type { DayDoc } from "./useTodayData";

export interface DayReview {
  /** The day's priorities with the chosen outcomes. */
  priorities: DailyPriority[];
  carriedIds: ReadonlySet<string>;
  /** Undefined when the note was not edited, so a saved one is left alone. */
  note: string | undefined;
  todosToMove: TodoRow[];
}

interface ReviewFormProps {
  date: LocalDate;
  /** "tomorrow", or a weekday when the day being ended is an earlier one. */
  nextDayLabel: string;
  priorities: DailyPriority[];
  nextDay: DayDoc;
  todos: readonly TodoRow[];
  dueTodos: TodoRow[];
  note: string;
  error: string | null;
  /** Resolves true once the day has ended. */
  onSubmit: (review: DayReview) => Promise<boolean>;
  onDirtyChange: (dirty: boolean) => void;
}

export default function DayReviewDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  ...form
}: ReviewFormProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  return (
    <TodayDialog
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      title="Review your day"
      description="A quick look back. Everything here is optional."
    >
      <ReviewForm {...form} />
    </TodayDialog>
  );
}

function canCarry(outcome: PriorityOutcome | undefined): boolean {
  return outcome === "partly_done" || outcome === "not_done";
}

function ReviewForm(liveProps: ReviewFormProps) {
  const [submitting, setSubmitting] = useState(false);
  // Ending changes the active day at once. Hold the reviewed day on screen
  // until the dialog is gone instead of showing the next day's data in it.
  const heldProps = useRef(liveProps);
  if (!submitting) heldProps.current = liveProps;
  const {
    date,
    nextDayLabel,
    priorities,
    nextDay,
    todos,
    dueTodos,
    note: savedNote,
  } = heldProps.current;
  const nextDayPriorities = nextDay.data?.priorities ?? [];

  const noteId = useId();
  const [outcomes, setOutcomes] = useState<Record<string, PriorityOutcome>>({});
  /** Only the choices made here; ones carried before are preselected. */
  const [carryChoices, setCarryChoices] = useState<Record<string, boolean>>({});
  const [editedNote, setEditedNote] = useState<string | undefined>(undefined);
  const [moveTodos, setMoveTodos] = useState(false);

  const { onDirtyChange } = liveProps;
  const isDirty =
    Object.keys(outcomes).length > 0 ||
    Object.keys(carryChoices).length > 0 ||
    (editedNote !== undefined && editedNote !== savedNote) ||
    moveTodos;
  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

  const reviewed = priorities.map((priority) =>
    withPriorityField(priority, "outcome", outcomes[priority.id] ?? priority.outcome),
  );
  const wantsCarry = (priority: DailyPriority) =>
    carryChoices[priority.id] ??
    nextDayPriorities.some((item) => isCarriedFrom(item, priority, date));
  const carriedIds = new Set(
    reviewed
      .filter((priority) => canCarry(priority.outcome) && wantsCarry(priority))
      .map(({ id }) => id),
  );
  /** Whether the priority would be on the next day's list if it were carried too. */
  const fitsNextDay = (priority: DailyPriority) =>
    planCarryOver({
      nextDayPriorities,
      reviewed,
      carriedIds: new Set([...carriedIds, priority.id]),
      fromDate: date,
    }).priorities.some((item) => isSamePriority(item, priority));
  // Choosing "Done" finishes the linked todo, so it no longer needs moving.
  const movable = dueTodos.filter(
    ({ id }) =>
      !reviewed.some(({ todoId, outcome }) => todoId === id && outcome === "done"),
  );

  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    const ended = await liveProps.onSubmit({
      priorities: reviewed,
      carriedIds,
      note: editedNote,
      todosToMove: moveTodos ? movable : [],
    });
    if (!ended) setSubmitting(false);
  };

  return (
    <>
      <TodayDialogBody>
        {reviewed.length > 0 ? (
          <ul className="divide-y divide-white/10">
            {reviewed.map((priority) => (
              <li key={priority.id} className="py-4 first:pt-1">
                <OutcomeChoice
                  name={`review-${priority.id}`}
                  legend={priority.title}
                  value={priority.outcome}
                  onChange={(outcome) =>
                    setOutcomes({ ...outcomes, [priority.id]: outcome })
                  }
                />
                {todos.some(({ id, data }) => id === priority.todoId && data.done) ? (
                  <p className="mt-2 text-sm text-neutral-400">Todo finished</p>
                ) : null}
                {canCarry(priority.outcome) ? (
                  <CarryOption
                    priority={priority}
                    checked={carriedIds.has(priority.id)}
                    hasRoom={fitsNextDay(priority)}
                    isChosenAlready={nextDayPriorities.some(
                      (item) =>
                        isSamePriority(item, priority) &&
                        !isCarriedFrom(item, priority, date),
                    )}
                    nextDayLabel={nextDayLabel}
                    isLoading={nextDay.status === "loading"}
                    onChange={(carry) =>
                      setCarryChoices({ ...carryChoices, [priority.id]: carry })
                    }
                  />
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {nextDay.status === "unconfirmed" && carriedIds.size > 0 ? (
          <OfflinePlanNote dayLabel={nextDayLabel} />
        ) : null}

        {savedNote || editedNote !== undefined ? (
          <div className="mt-3">
            <label htmlFor={noteId} className="text-sm font-medium text-white">
              Note
            </label>
            <textarea
              id={noteId}
              rows={3}
              // Opened by "Add a note", so typing can start at once.
              autoFocus={!savedNote}
              value={editedNote ?? savedNote}
              onChange={(event) => setEditedNote(event.target.value)}
              className="mt-2 block w-full resize-y rounded-lg border border-white/15 bg-[#202023] px-3 py-2 text-sm text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditedNote("")}
            className={`${QUIET_BUTTON_CLASS} mt-3`}
          >
            Add a note
          </button>
        )}

        {movable.length > 0 ? (
          <CheckOption
            className="mt-3"
            checked={moveTodos}
            onChange={setMoveTodos}
            label={`Move ${movable.length} unfinished due ${
              movable.length === 1 ? "todo" : "todos"
            } to ${nextDayLabel}`}
          />
        ) : null}
      </TodayDialogBody>
      <TodayDialogFooter>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={submitting}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {submitting ? "Ending..." : "End day"}
        </button>
        <InlineError>{submitting ? null : liveProps.error}</InlineError>
      </TodayDialogFooter>
    </>
  );
}

function CarryOption({
  priority,
  checked,
  hasRoom,
  isChosenAlready,
  nextDayLabel,
  isLoading,
  onChange,
}: {
  priority: DailyPriority;
  checked: boolean;
  hasRoom: boolean;
  /** The next day has it for another reason than being carried from here. */
  isChosenAlready: boolean;
  nextDayLabel: string;
  isLoading: boolean;
  onChange: (carry: boolean) => void;
}) {
  if (isChosenAlready) {
    return (
      <p className="mt-3 text-sm text-neutral-400">
        Already a priority for {nextDayLabel}.
      </p>
    );
  }
  return (
    <>
      <CheckOption
        className="mt-1"
        checked={checked && hasRoom}
        disabled={!hasRoom || isLoading}
        onChange={onChange}
        label={`Carry to ${nextDayLabel}`}
        accessibleLabel={`Carry to ${nextDayLabel}: ${priority.title}`}
      />
      {!hasRoom ? (
        <p className="text-sm text-neutral-400">
          There is no room. {nextDayLabel.charAt(0).toUpperCase() + nextDayLabel.slice(1)}{" "}
          already has three priorities.
        </p>
      ) : null}
    </>
  );
}

function CheckOption({
  label,
  accessibleLabel,
  checked,
  disabled = false,
  onChange,
  className,
}: {
  label: string;
  accessibleLabel?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  className: string;
}) {
  return (
    <label
      className={`${className} flex min-h-11 items-center gap-3 text-sm ${
        disabled ? "cursor-not-allowed text-neutral-400" : "cursor-pointer text-neutral-100"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={accessibleLabel}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 shrink-0 accent-[rgb(var(--app-accent-rgb))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      />
      {label}
    </label>
  );
}
