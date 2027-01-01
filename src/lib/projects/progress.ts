import type { LocalDate, ProjectDoc, ProjectType, TodoPriority } from "@/lib/db/types";
import { addDaysIso } from "@/lib/routines/helpers";
import type { ProjectRow, TodoRow } from "@/lib/todos/completion";
import { computeLocalDate } from "@/lib/workout/scheduling";

export type ProjectStats = {
  total: number;
  done: number;
  open: number;
  percent: number;
};

export function projectStats(todos: readonly TodoRow[]): ProjectStats {
  const total = todos.length;
  const done = todos.filter((row) => row.data.done).length;
  return { total, done, open: total - done, percent: total ? Math.round((done / total) * 100) : 0 };
}

const PRIORITY_RANK: Record<TodoPriority, number> = { high: 0, medium: 1, low: 2 };
const priorityRank = ({ data }: TodoRow) => (data.priority ? PRIORITY_RANK[data.priority] : 3);

/** Open todos with the next one first: by due date, then priority, then place on the board. */
export function openTodosByNext(todos: readonly TodoRow[]): TodoRow[] {
  return todos
    .filter((row) => !row.data.done)
    .sort((a, b) => {
      const aDate = a.data.dueDate || "9999";
      const bDate = b.data.dueDate || "9999";
      return (
        aDate.localeCompare(bDate) ||
        (a.data.dueDate ? 0 : priorityRank(a) - priorityRank(b)) ||
        (a.data.projectOrder ?? Number.MAX_VALUE) - (b.data.projectOrder ?? Number.MAX_VALUE) ||
        a.data.title.localeCompare(b.data.title)
      );
    });
}

const DUE_SOON_DAYS = 7;
const FINISHED_DAYS = 30;
/** Fewer than this in a week say nothing as bars. */
export const MIN_FINISHED_FOR_CHART = 3;

/** Open todos that are late or due within a week, the most urgent first. */
export function dueSoon(todos: readonly TodoRow[], today: LocalDate): TodoRow[] {
  const last = addDaysIso(today, DUE_SOON_DAYS);
  return openTodosByNext(todos.filter(({ data }) => data.dueDate && data.dueDate <= last));
}

export interface FinishedTodo {
  row: TodoRow;
  /** The local date it was ticked. */
  date: LocalDate;
}

/** Todos ticked in the last 30 days, the latest first. */
export function finishedLately(
  todos: readonly TodoRow[],
  today: LocalDate,
  timezone: string,
): FinishedTodo[] {
  const first = addDaysIso(today, 1 - FINISHED_DAYS);
  // Two days of slack for time zones, so older todos need no date conversion.
  const since = Date.parse(`${first}T00:00:00Z`) - 2 * 86_400_000;
  return todos
    .filter(({ data }) => data.done && data.completedAt && data.completedAt.toMillis() >= since)
    .sort((a, b) => b.data.completedAt!.toMillis() - a.data.completedAt!.toMillis())
    .map((row) => ({ row, date: computeLocalDate(row.data.completedAt!.toDate(), timezone) }))
    .filter(({ date }) => date >= first);
}

export interface FinishedDay {
  date: LocalDate;
  count: number;
}

/** How many were ticked on each of the last seven days, ending today. */
export function finishedByDay(finished: readonly FinishedTodo[], today: LocalDate): FinishedDay[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDaysIso(today, index - 6);
    return { date, count: finished.filter((todo) => todo.date === date).length };
  });
}

export function projectTypeOf(project: ProjectDoc): ProjectType {
  return project.type === "content" ? "content" : "dev";
}

export function sortProjects(projects: readonly ProjectRow[]): ProjectRow[] {
  return [...projects].sort((a, b) => a.data.name.localeCompare(b.data.name));
}

export function parseTechStack(input: string): string[] {
  return input
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 24);
}
