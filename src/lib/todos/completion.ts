import {
  deleteField,
  serverTimestamp,
  writeBatch,
  type WriteBatch,
} from "firebase/firestore";

import { todoPath } from "@/lib/db/paths";
import type { LocalDate, ProjectDoc, TodoDoc } from "@/lib/db/types";
import { getFirebaseDb } from "@/lib/firebase";
import {
  completedColumnId,
  nextProjectOrder,
  orderedColumns,
} from "@/lib/projects/kanban";
import { addDaysIso } from "@/lib/routines/helpers";

export type TodoRow = { id: string; data: TodoDoc };
export type ProjectRow = { id: string; data: ProjectDoc };

export interface TodoCompletionContext {
  uid: string;
  /** The day the user is working in. */
  today: LocalDate;
  /** Every todo, so an existing next occurrence is found without a read. */
  todos: readonly TodoRow[];
  projects: readonly ProjectRow[];
}

/** One step after the due date or, if that has already passed, the first date after today. */
export function nextOccurrenceDate(
  dueDate: LocalDate | undefined,
  recurrence: "daily" | "weekly",
  today: LocalDate,
): LocalDate {
  const step = recurrence === "daily" ? 1 : 7;
  const hasValidDueDate =
    dueDate !== undefined && !Number.isNaN(Date.parse(`${dueDate}T00:00:00Z`));
  let next = addDaysIso(hasValidDueDate ? dueDate : today, step);
  if (next < today) {
    while (next <= today) next = addDaysIso(next, step);
  }
  return next;
}

/** 53-bit string hash (cyrb53), so ids stay short as a series goes on for years. */
function shortHash(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function generatedIdPrefix(todoId: string): string {
  return `repeat-${shortHash(todoId)}-`;
}

/** The same todo and date always give the same id, so redoing never duplicates. */
export function nextOccurrenceId(todoId: string, nextDate: LocalDate): string {
  return `${generatedIdPrefix(todoId)}${nextDate}`;
}

/** Occurrences that completing this todo has already created, whatever their date. */
function generatedOccurrences(
  context: TodoCompletionContext,
  todoId: string,
): TodoRow[] {
  const prefix = generatedIdPrefix(todoId);
  return context.todos.filter(({ id }) => id.startsWith(prefix));
}

/** Still exactly as generated from `source`: open, with nothing the user changed. */
function isUntouched(occurrence: TodoRow, source: TodoRow): boolean {
  const { data } = occurrence;
  return (
    !data.done &&
    data.dueDate !== undefined &&
    occurrence.id === nextOccurrenceId(source.id, data.dueDate) &&
    data.title === source.data.title &&
    (data.note ?? "") === (source.data.note ?? "") &&
    data.priority === source.data.priority &&
    data.recurrence === source.data.recurrence &&
    data.projectId === source.data.projectId &&
    // Every user edit bumps updatedAt, such as moving a card to another column.
    // Both missing or still pending counts as equal, one missing as changed.
    data.updatedAt?.toMillis() === data.createdAt?.toMillis()
  );
}

function openColumnId(project: ProjectDoc): string {
  const doneColumn = completedColumnId(project);
  return (
    orderedColumns(project).find((column) => column.id !== doneColumn)?.id ??
    doneColumn
  );
}

function nextOrderInColumn(
  context: TodoCompletionContext,
  projectId: string,
  columnId: string,
): number {
  return nextProjectOrder(
    context.todos.filter(
      ({ data }) =>
        data.projectId === projectId && data.projectColumnId === columnId,
    ),
  );
}

function stageNextOccurrence(
  batch: WriteBatch,
  context: TodoCompletionContext,
  row: TodoRow,
  project: ProjectDoc | undefined,
): void {
  const todo = row.data;
  if (todo.recurrence !== "daily" && todo.recurrence !== "weekly") return;
  const dueDate = nextOccurrenceDate(todo.dueDate, todo.recurrence, context.today);
  // Any earlier one counts, even with another date: redoing this on a later day
  // or after changing its due date must not start a second series.
  if (generatedOccurrences(context, row.id).length > 0) return;

  const next: Record<string, unknown> = {
    title: todo.title,
    done: false,
    dueDate,
    recurrence: todo.recurrence,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (todo.note) next.note = todo.note;
  if (todo.priority) next.priority = todo.priority;
  if (todo.projectId) {
    next.projectId = todo.projectId;
    let columnId = todo.projectColumnId;
    if (project && (!columnId || columnId === completedColumnId(project))) {
      columnId = openColumnId(project);
    }
    if (columnId) {
      next.projectColumnId = columnId;
      next.projectOrder = nextOrderInColumn(context, todo.projectId, columnId);
    }
    if (todo.projectCompletedColumnId) {
      next.projectCompletedColumnId = todo.projectCompletedColumnId;
    }
  }
  batch.set(todoPath(context.uid, nextOccurrenceId(row.id, dueDate)), next as unknown as TodoDoc);
}

/**
 * Add completing or reopening a todo to a batch. Completing a repeating todo
 * also creates its next occurrence, and reopening it removes that one again
 * unless the user has changed it. Project todos move to the matching column.
 * Does nothing when the todo is already in the requested state.
 */
export function stageTodoDone(
  batch: WriteBatch,
  context: TodoCompletionContext,
  row: TodoRow,
  done: boolean,
  /** Where on its board it goes. Without it, the end of the matching column. */
  place?: { columnId: string; order: number },
): void {
  if (row.data.done === done) return;
  const { projectId } = row.data;
  const project = projectId
    ? context.projects.find(({ id }) => id === projectId)?.data
    : undefined;

  const change = {
    done,
    completedAt: done ? serverTimestamp() : deleteField(),
    updatedAt: serverTimestamp(),
  };
  if (projectId && project) {
    const doneColumn = completedColumnId(project);
    const columnId = place?.columnId ?? (done ? doneColumn : openColumnId(project));
    batch.update(todoPath(context.uid, row.id), {
      ...change,
      projectColumnId: columnId,
      projectCompletedColumnId: doneColumn,
      projectOrder: place?.order ?? nextOrderInColumn(context, projectId, columnId),
    });
  } else {
    batch.update(todoPath(context.uid, row.id), change);
  }

  if (done) {
    stageNextOccurrence(batch, context, row, project);
    return;
  }
  for (const occurrence of generatedOccurrences(context, row.id)) {
    if (isUntouched(occurrence, row)) {
      batch.delete(todoPath(context.uid, occurrence.id));
    }
  }
}

/** Complete or reopen one todo in a single batch. Rejects when the write fails. */
export function setTodoDone(
  context: TodoCompletionContext,
  row: TodoRow,
  done: boolean,
): Promise<void> {
  const batch = writeBatch(getFirebaseDb());
  stageTodoDone(batch, context, row, done);
  return batch.commit();
}
