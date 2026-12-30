import type { ProjectDoc, ProjectType, TodoPriority } from "@/lib/db/types";
import type { ProjectRow, TodoRow } from "@/lib/todos/completion";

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

/** Open todos with the next one first: by due date, then by priority. */
export function openTodosByNext(todos: readonly TodoRow[]): TodoRow[] {
  return todos
    .filter((row) => !row.data.done)
    .sort((a, b) => {
      const aDate = a.data.dueDate || "9999";
      const bDate = b.data.dueDate || "9999";
      return (
        aDate.localeCompare(bDate) ||
        (a.data.dueDate ? 0 : priorityRank(a) - priorityRank(b)) ||
        a.data.title.localeCompare(b.data.title)
      );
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
