import { serverTimestamp, type WriteBatch } from "firebase/firestore";

import { dailyPath } from "@/lib/db/paths";
import type {
  DailyDoc,
  DailyPriority,
  GoalDoc,
  GoalMilestone,
  LocalDate,
  PriorityOutcome,
} from "@/lib/db/types";
import { dayName, daysBetween, lateLabel, timeLeftLabel } from "@/lib/today/dates";
import type { TodoRow } from "@/lib/todos/completion";

export const MAX_PRIORITIES = 3;
export const PRIORITY_TITLE_MAX_LENGTH = 200;

const EARLIER_PLAN_WINDOW_DAYS = 7;
const GOAL_DEADLINE_WINDOW_DAYS = 30;

export type GoalRow = { id: string; data: GoalDoc };

export const OUTCOME_LABELS: Record<PriorityOutcome, string> = {
  done: "Done",
  partly_done: "Partly done",
  not_done: "Not done",
  not_relevant: "No longer relevant",
};

export const OUTCOMES = Object.keys(OUTCOME_LABELS) as PriorityOutcome[];

export type PriorityDraft = Pick<
  DailyPriority,
  "title" | "todoId" | "goalId" | "milestoneId" | "carriedFrom"
>;

// ---------------------------------------------------------------------------
// Building and storing
// ---------------------------------------------------------------------------

function newPriorityId(): string {
  return `priority-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function createPriority(draft: PriorityDraft): DailyPriority {
  const priority: DailyPriority = {
    id: newPriorityId(),
    title: draft.title.trim().slice(0, PRIORITY_TITLE_MAX_LENGTH),
  };
  if (draft.todoId) priority.todoId = draft.todoId;
  if (draft.goalId) priority.goalId = draft.goalId;
  if (draft.milestoneId) priority.milestoneId = draft.milestoneId;
  if (draft.carriedFrom) priority.carriedFrom = draft.carriedFrom;
  return priority;
}

/** Copy with one field set, or removed when the value is undefined. */
export function withPriorityField<K extends "goalId" | "outcome">(
  priority: DailyPriority,
  field: K,
  value: DailyPriority[K] | undefined,
): DailyPriority {
  const next = { ...priority };
  // A milestone belongs to one goal.
  if (field === "goalId" && value !== priority.goalId) delete next.milestoneId;
  if (value === undefined) delete next[field];
  else next[field] = value;
  return next;
}

/** Add a day's priorities to a batch, leaving everything else on that day alone. */
export function stagePriorities(
  batch: WriteBatch,
  uid: string,
  date: LocalDate,
  priorities: readonly DailyPriority[],
): void {
  batch.set(
    dailyPath(uid, date),
    {
      localDate: date,
      priorities: priorities.slice(0, MAX_PRIORITIES),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

function normalizedTitle(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function isSamePriority(
  a: Pick<PriorityDraft, "title" | "todoId" | "milestoneId">,
  b: Pick<PriorityDraft, "title" | "todoId" | "milestoneId">,
): boolean {
  if (a.todoId && a.todoId === b.todoId) return true;
  if (a.milestoneId && a.milestoneId === b.milestoneId) return true;
  return normalizedTitle(a.title) === normalizedTitle(b.title);
}

/** Append a priority, or return the same list when it is full or already has it. */
export function addPriority(
  priorities: DailyPriority[],
  draft: PriorityDraft,
): DailyPriority[] {
  if (
    priorities.length >= MAX_PRIORITIES ||
    draft.title.trim() === "" ||
    priorities.some((priority) => isSamePriority(priority, draft))
  ) {
    return priorities;
  }
  return [...priorities, createPriority(draft)];
}

export function movePriority(
  priorities: DailyPriority[],
  index: number,
  offset: -1 | 1,
): DailyPriority[] {
  const target = index + offset;
  if (target < 0 || target >= priorities.length) return priorities;
  const next = [...priorities];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/**
 * Combine an edited list with changes saved since editing began: outcomes stay
 * as they are now, priorities added meanwhile are kept, and ones removed
 * meanwhile stay removed. Unsaved additions give way when three is exceeded.
 */
export function mergeEditedPriorities(
  opened: readonly DailyPriority[],
  edited: readonly DailyPriority[],
  current: readonly DailyPriority[],
): DailyPriority[] {
  const has = (list: readonly DailyPriority[], id: string) =>
    list.some((priority) => priority.id === id);
  const addedMeanwhile = current.filter(
    ({ id }) => !has(opened, id) && !has(edited, id),
  );
  const merged = edited
    .filter(
      (priority) =>
        has(current, priority.id) ||
        (!has(opened, priority.id) &&
          !addedMeanwhile.some((other) => isSamePriority(other, priority))),
    )
    .map((priority) => {
      const saved = current.find(({ id }) => id === priority.id);
      return saved ? withPriorityField(priority, "outcome", saved.outcome) : priority;
    });
  while (merged.length + addedMeanwhile.length > MAX_PRIORITIES) {
    const unsaved = merged.filter(({ id }) => !has(current, id)).pop();
    if (!unsaved) break;
    merged.splice(merged.indexOf(unsaved), 1);
  }
  return [...merged, ...addedMeanwhile].slice(0, MAX_PRIORITIES);
}

// ---------------------------------------------------------------------------
// Todos
// ---------------------------------------------------------------------------

/** Open todos due through the day: late first, then today, high priority first in each. */
export function dueTodos(todos: readonly TodoRow[], today: LocalDate): TodoRow[] {
  return todos
    .filter(({ data }) => !data.done && data.dueDate && data.dueDate <= today)
    .sort(
      (a, b) =>
        Number(b.data.dueDate! < today) - Number(a.data.dueDate! < today) ||
        Number(b.data.priority === "high") - Number(a.data.priority === "high") ||
        a.data.dueDate!.localeCompare(b.data.dueDate!) ||
        a.data.title.localeCompare(b.data.title),
    );
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

/**
 * Active goals that are behind or off track, or due within 30 days. Nearest
 * deadline first; without one, off track comes before behind.
 */
export function urgentGoals(
  goals: readonly GoalRow[],
  today: LocalDate,
): GoalRow[] {
  const daysLeft = (goal: GoalDoc) =>
    goal.deadlineLocalDate
      ? daysBetween(today, goal.deadlineLocalDate)
      : Number.MAX_SAFE_INTEGER;
  const statusRank = (goal: GoalDoc) =>
    goal.status === "off_track" ? 0 : goal.status === "behind" ? 1 : 2;

  return goals
    .filter(
      ({ data }) =>
        data.state === "active" &&
        data.status !== "done" &&
        (statusRank(data) < 2 || daysLeft(data) <= GOAL_DEADLINE_WINDOW_DAYS),
    )
    .sort(
      (a, b) =>
        daysLeft(a.data) - daysLeft(b.data) ||
        statusRank(a.data) - statusRank(b.data) ||
        a.data.priorityRank - b.data.priorityRank,
    );
}

/** "20 days left", or how the goal is doing when it has no deadline. */
export function goalUrgencyLabel(goal: GoalDoc, today: LocalDate): string {
  if (goal.deadlineLocalDate) return timeLeftLabel(goal.deadlineLocalDate, today);
  return goal.status === "off_track" ? "off track" : "behind";
}

/** "For Launch freelance business, 20 days left" */
export function goalSupportLabel(goal: GoalDoc, today: LocalDate): string {
  return goal.deadlineLocalDate
    ? `For ${goal.title}, ${timeLeftLabel(goal.deadlineLocalDate, today)}`
    : `For ${goal.title}`;
}

/** The next concrete thing to do for a goal: its first open milestone, else the goal itself. */
export function goalNextStep(goal: GoalRow): PriorityDraft {
  const milestone = goal.data.milestones?.find(
    ({ done, title }) => !done && title.trim() !== "",
  );
  return {
    title: milestone?.title ?? goal.data.title,
    goalId: goal.id,
    milestoneId: milestone?.id,
  };
}

/**
 * The milestone a priority stands for, if it belongs to this goal. Priorities
 * added before the link was stored are matched by their title.
 */
export function linkedMilestone(
  goal: GoalRow,
  priority: DailyPriority,
): GoalMilestone | undefined {
  if (priority.goalId !== goal.id) return undefined;
  return goal.data.milestones?.find(({ id, title }) =>
    priority.milestoneId
      ? id === priority.milestoneId
      : normalizedTitle(title) === normalizedTitle(priority.title),
  );
}

/** The most urgent goal, when none of today's priorities supports it. */
export function unsupportedUrgentGoal(
  goals: readonly GoalRow[],
  priorities: readonly DailyPriority[],
  today: LocalDate,
): GoalRow | null {
  const mostUrgent = urgentGoals(goals, today)[0];
  if (!mostUrgent) return null;
  return priorities.some(({ goalId }) => goalId === mostUrgent.id)
    ? null
    : mostUrgent;
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

export interface Suggestion extends PriorityDraft {
  key: string;
  detail?: string;
}

export interface SuggestionGroup {
  id: "unfinished" | "todos" | "goals";
  label: string;
  items: Suggestion[];
}

function unfinishedFromLastPlan(
  earlierDays: readonly DailyDoc[],
  todos: readonly TodoRow[],
  goals: readonly GoalRow[],
  today: LocalDate,
): SuggestionGroup | null {
  const lastPlan = earlierDays
    .filter(({ localDate, priorities }) => {
      const age = daysBetween(localDate, today);
      return age > 0 && age <= EARLIER_PLAN_WINDOW_DAYS && (priorities?.length ?? 0) > 0;
    })
    .sort((a, b) => b.localDate.localeCompare(a.localDate))[0];
  if (!lastPlan) return null;

  const items = (lastPlan.priorities ?? []).flatMap((priority): Suggestion[] => {
    if (priority.outcome === "done" || priority.outcome === "not_relevant") return [];
    const todo = todos.find(({ id }) => id === priority.todoId);
    const isStepDone = goals.some((goal) => linkedMilestone(goal, priority)?.done);
    // Never reviewed, but what it stands for is finished: nothing left to suggest.
    if (!priority.outcome && (todo?.data.done || isStepDone)) return [];
    return [
      {
        key: `unfinished-${priority.id}`,
        title: priority.title,
        todoId: todo?.id,
        goalId: priority.goalId,
        milestoneId: priority.milestoneId,
        carriedFrom: lastPlan.localDate,
        detail: priority.outcome === "partly_done" ? "Partly done" : undefined,
      },
    ];
  });
  return {
    id: "unfinished",
    label: `Unfinished from ${dayName(lastPlan.localDate, today)}`,
    items,
  };
}

/** Things worth choosing today. Never includes a current pick or the same thing twice. */
export function buildSuggestions({
  current,
  earlierDays,
  todos,
  goals,
  today,
}: {
  current: readonly DailyPriority[];
  earlierDays: readonly DailyDoc[];
  todos: readonly TodoRow[];
  goals: readonly GoalRow[];
  today: LocalDate;
}): SuggestionGroup[] {
  const unfinished = unfinishedFromLastPlan(earlierDays, todos, goals, today);
  const groups: SuggestionGroup[] = [
    ...(unfinished ? [unfinished] : []),
    {
      id: "todos",
      label: "Due todos",
      items: dueTodos(todos, today).map(({ id, data }) => {
        const due =
          data.dueDate! < today ? lateLabel(data.dueDate!, today) : "Due today";
        return {
          key: `todo-${id}`,
          title: data.title,
          todoId: id,
          detail: data.priority === "high" ? `${due}, high priority` : due,
        };
      }),
    },
    {
      id: "goals",
      label: "From your goals",
      items: urgentGoals(goals, today).map((goal) => ({
        key: `goal-${goal.id}`,
        ...goalNextStep(goal),
        detail: `${goal.data.title}, ${goalUrgencyLabel(goal.data, today)}`,
      })),
    },
  ];

  const taken: Pick<PriorityDraft, "title" | "todoId" | "milestoneId">[] = [...current];
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (taken.some((other) => isSamePriority(other, item))) return false;
        taken.push(item);
        return true;
      }),
    }))
    .filter(({ items }) => items.length > 0);
}

// ---------------------------------------------------------------------------
// Carrying over
// ---------------------------------------------------------------------------

/** Whether a next-day item was put there by ending `fromDate` and not acted on since. */
export function isCarriedFrom(
  item: DailyPriority,
  priority: DailyPriority,
  fromDate: LocalDate,
): boolean {
  return (
    item.carriedFrom === fromDate && !item.outcome && isSamePriority(item, priority)
  );
}

/**
 * The next day's list after ending `fromDate`. Adds what is carried, never past
 * three and never twice. When the day is ended a second time, items it carried
 * before are taken back if their priority is no longer carried.
 */
export function planCarryOver({
  nextDayPriorities,
  reviewed,
  carriedIds,
  fromDate,
}: {
  nextDayPriorities: readonly DailyPriority[];
  reviewed: readonly DailyPriority[];
  carriedIds: ReadonlySet<string>;
  fromDate: LocalDate;
}): { priorities: DailyPriority[]; changed: boolean } {
  const kept = nextDayPriorities.filter((item) => {
    const source = reviewed.find((priority) => isCarriedFrom(item, priority, fromDate));
    return !source || carriedIds.has(source.id);
  });
  const priorities = reviewed
    .filter(({ id }) => carriedIds.has(id))
    .reduce<DailyPriority[]>(
      (list, { title, todoId, goalId, milestoneId }) =>
        addPriority(list, { title, todoId, goalId, milestoneId, carriedFrom: fromDate }),
      kept,
    );
  return {
    priorities,
    changed:
      kept.length !== nextDayPriorities.length || priorities.length !== kept.length,
  };
}
