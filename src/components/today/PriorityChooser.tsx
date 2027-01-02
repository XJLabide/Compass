"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import clsx from "clsx";

import { FIELD_TEXT_CLASS } from "@/components/ui/Field";
import type { DailyPriority, LocalDate } from "@/lib/db/types";
import { dayName } from "@/lib/today/dates";
import {
  MAX_PRIORITIES,
  PRIORITY_TITLE_MAX_LENGTH,
  addPriority,
  isSamePriority,
  mergeEditedPriorities,
  movePriority,
  withPriorityField,
  type GoalRow,
  type Suggestion,
  type SuggestionGroup,
} from "@/lib/today/priorities";
import { QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";

const VISIBLE_SUGGESTIONS = 2;

const ICON_BUTTON_CLASS =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40";

/** Null until something is changed. */
export type PrioritiesDraft = {
  opened: DailyPriority[];
  edited: DailyPriority[];
} | null;

/**
 * An editable copy of the day's priorities. Until something is changed it
 * follows the saved list; after that, changes saved elsewhere are merged in.
 */
export function usePrioritiesDraft(
  saved: DailyPriority[],
  held?: [PrioritiesDraft, (next: PrioritiesDraft) => void],
): [DailyPriority[], (next: DailyPriority[]) => void] {
  const own = useState<PrioritiesDraft>(null);
  const [draft, setDraft] = held ?? own;
  const priorities = useMemo(
    () => (draft ? mergeEditedPriorities(draft.opened, draft.edited, saved) : saved),
    [draft, saved],
  );
  return [priorities, (edited) => setDraft({ opened: saved, edited })];
}

/**
 * Pick, write, rank, and remove up to three priorities. Holds no saved state:
 * the parent owns the list and the text being typed, so typed text is never
 * lost when the parent saves.
 */
export default function PriorityChooser({
  priorities,
  onChange,
  text,
  onTextChange,
  suggestions,
  ideas = [],
  goals,
  today,
  tone,
}: {
  priorities: DailyPriority[];
  onChange: (next: DailyPriority[]) => void;
  text: string;
  onTextChange: (text: string) => void;
  suggestions: SuggestionGroup[];
  /** Plain examples, for someone who has never planned a day here. */
  ideas?: readonly string[];
  goals: readonly GoalRow[];
  today: LocalDate;
  tone: "block" | "dialog";
}) {
  const fieldId = useId();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const isFull = priorities.length >= MAX_PRIORITIES;
  const isRepeated =
    text.trim() !== "" &&
    priorities.some((priority) => isSamePriority(priority, { title: text }));
  const ideasLeft = ideas.filter(
    (title) => !priorities.some((priority) => isSamePriority(priority, { title })),
  );
  const supporting = tone === "block" ? "text-[#c1d2da]" : "text-neutral-400";
  const fieldClass = clsx(
    FIELD_TEXT_CLASS,
    "h-11 min-w-0 rounded-lg border border-white/15 px-3 text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60",
    tone === "block"
      ? "bg-[#0e2b3c] placeholder:text-[#c1d2da]"
      : "bg-[#202023] placeholder:text-neutral-400",
  );

  const addText = (event: FormEvent) => {
    event.preventDefault();
    const next = addPriority(priorities, { title: text });
    if (next === priorities) return;
    onChange(next);
    onTextChange("");
  };

  const addSuggestion = ({ title, todoId, goalId, carriedFrom }: Suggestion) =>
    onChange(addPriority(priorities, { title, todoId, goalId, carriedFrom }));

  return (
    <div className="space-y-5">
      {priorities.length > 0 ? (
        <ol aria-label="Chosen priorities" className="divide-y divide-white/10">
          {priorities.map((priority, index) => (
            <li key={priority.id} className="py-3 first:pt-0">
              <div className="flex gap-3">
                <span className={clsx("w-4 shrink-0 text-base tabular-nums", supporting)}>
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-base font-medium text-white">
                    {priority.title}
                  </p>
                  {priority.carriedFrom ? (
                    <p className={clsx("text-sm", supporting)}>
                      Carried from {dayName(priority.carriedFrom, today)}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 pl-7">
                <GoalSelect
                  priority={priority}
                  goals={goals}
                  className={fieldClass}
                  labelClassName={supporting}
                  onChange={(goalId) =>
                    onChange(
                      priorities.map((item) =>
                        item.id === priority.id
                          ? withPriorityField(item, "goalId", goalId)
                          : item,
                      ),
                    )
                  }
                />
                <div className="flex">
                  <button
                    type="button"
                    aria-label={`Move ${priority.title} up`}
                    disabled={index === 0}
                    onClick={() => onChange(movePriority(priorities, index, -1))}
                    className={ICON_BUTTON_CLASS}
                  >
                    <ArrowUp className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${priority.title} down`}
                    disabled={index === priorities.length - 1}
                    onClick={() => onChange(movePriority(priorities, index, 1))}
                    className={ICON_BUTTON_CLASS}
                  >
                    <ArrowDown className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${priority.title}`}
                    onClick={() =>
                      onChange(priorities.filter(({ id }) => id !== priority.id))
                    }
                    className={ICON_BUTTON_CLASS}
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      <p role="status" className={clsx("text-sm", supporting, !isFull && "sr-only")}>
        {isFull ? "You have three. Remove one to choose another." : null}
      </p>

      {suggestions.map((group) => {
        const isExpanded = expanded.has(group.id);
        const items = isExpanded ? group.items : group.items.slice(0, VISIBLE_SUGGESTIONS);
        const hiddenCount = group.items.length - items.length;
        return (
          <div key={group.id}>
            <h3 id={`${fieldId}-${group.id}`} className="text-sm font-medium text-white">
              {group.label}
            </h3>
            <ul aria-labelledby={`${fieldId}-${group.id}`} className="mt-1">
              {items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    disabled={isFull}
                    aria-label={`Add ${item.title}`}
                    onClick={() => addSuggestion(item)}
                    className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Plus aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-white" />
                    <span className="min-w-0">
                      <span className="line-clamp-2 break-words text-sm text-white">
                        {item.title}
                      </span>
                      {item.detail ? (
                        <span className={clsx("block text-sm", supporting)}>{item.detail}</span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {hiddenCount > 0 ? (
              <button
                type="button"
                aria-label={`Show ${hiddenCount} more: ${group.label}`}
                onClick={() => setExpanded(new Set([...expanded, group.id]))}
                className={`${QUIET_BUTTON_CLASS} mt-1`}
              >
                Show {hiddenCount} more
              </button>
            ) : null}
          </div>
        );
      })}

      <form onSubmit={addText}>
        <label htmlFor={fieldId} className="text-sm font-medium text-white">
          Add your own
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id={fieldId}
            value={text}
            maxLength={PRIORITY_TITLE_MAX_LENGTH}
            disabled={isFull}
            autoComplete="off"
            onChange={(event) => onTextChange(event.target.value)}
            className={clsx(fieldClass, "flex-1")}
          />
          <button
            type="submit"
            disabled={isFull || isRepeated || text.trim() === ""}
            className={QUIET_BUTTON_CLASS}
          >
            Add
          </button>
        </div>
        <p role="status" className={clsx("text-sm", supporting, isRepeated && "mt-2")}>
          {isRepeated ? "That one is already on your list." : null}
        </p>
      </form>

      {ideasLeft.length > 0 && !isFull ? (
        <div>
          <h3 id={`${fieldId}-ideas`} className="text-sm font-medium text-white">
            Or start with one of these
          </h3>
          <ul aria-labelledby={`${fieldId}-ideas`} className="mt-2 flex flex-wrap gap-2">
            {ideasLeft.map((title) => (
              <li key={title}>
                <button
                  type="button"
                  aria-label={`Add ${title}`}
                  onClick={() => onChange(addPriority(priorities, { title }))}
                  className={QUIET_BUTTON_CLASS}
                >
                  {title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function GoalSelect({
  priority,
  goals,
  className,
  labelClassName,
  onChange,
}: {
  priority: DailyPriority;
  goals: readonly GoalRow[];
  className: string;
  labelClassName: string;
  onChange: (goalId: string | undefined) => void;
}) {
  // Keep a goal that was picked earlier even if it is no longer active.
  const options = goals.filter(
    ({ id, data }) => data.state === "active" || id === priority.goalId,
  );
  if (options.length === 0) return null;
  return (
    <label className={clsx("min-w-0 flex-[1_1_11rem] text-xs", labelClassName)}>
      Supports a goal
      <select
        value={options.some(({ id }) => id === priority.goalId) ? priority.goalId : ""}
        onChange={(event) => onChange(event.target.value || undefined)}
        className={clsx(className, "mt-1 block w-full [color-scheme:dark]")}
      >
        <option value="">No goal</option>
        {options.map(({ id, data }) => (
          <option key={id} value={id}>
            {data.title}
          </option>
        ))}
      </select>
    </label>
  );
}
