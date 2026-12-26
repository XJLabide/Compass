"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ListTodo,
} from "lucide-react";

import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { projectsPath, todosPath } from "@/lib/db/paths";
import {
  setTodoDone,
  type ProjectRow,
  type TodoRow as Row,
} from "@/lib/todos/completion";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import Skeleton from "@/components/ui/Skeleton";

export interface TodoSummaryProps {
  uid: string;
}

/** Top 3 open todos. Single tap toggles done; full list lives at /todos. */
export default function TodoSummary({ uid }: TodoSummaryProps) {
  const { activeDate: today } = useActiveDay();
  const [todos, setTodos] = useState<Row[] | null>(null);
  const [projects, setProjects] = useState<ProjectRow[] | null>(null);
  const [projectsFailed, setProjectsFailed] = useState(false);
  const { busy, error, run } = useGuardedAction(
    "Couldn't update that todo. Try again.",
  );

  useEffect(() => {
    if (!uid) return;
    // The full list, so completing a repeating todo can see an existing next
    // occurrence. The rows shown are picked from it below.
    const unsubTodos = onSnapshot(
      query(todosPath(uid), orderBy("createdAt", "desc")),
      (snap) => setTodos(snap.docs.map((d) => ({ id: d.id, data: d.data() }))),
      () => setTodos([]),
    );
    const unsubProjects = onSnapshot(
      query(projectsPath(uid)),
      (snap) => {
        setProjects(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
        setProjectsFailed(false);
      },
      // Stay unloaded: a project todo completed blind would miss its column.
      () => setProjectsFailed(true),
    );
    return () => {
      unsubTodos();
      unsubProjects();
    };
  }, [uid]);

  // Open rows among the 20 most recent todos.
  const rows = useMemo(
    () => todos?.slice(0, 20).filter((r) => !r.data.done).slice(0, 3) ?? null,
    [todos],
  );

  const toggle = useCallback(
    (row: Row) => {
      if (todos === null || (row.data.projectId && projects === null)) return;
      void run(row.id, () =>
        setTodoDone({ uid, today, todos, projects: projects ?? [] }, row, true),
      );
    },
    [uid, today, todos, projects, run],
  );

  const content = useMemo(() => {
    if (rows === null) {
      return (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-full" />
        </div>
      );
    }
    if (rows.length === 0) {
      return (
        <div className="mt-3 rounded-md border border-dashed border-border bg-neutral-900/30 px-3 py-4 text-center">
          <p className="text-xs font-medium text-neutral-100">
            All clear ✓
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Nothing on your list. Add one in /todos.
          </p>
        </div>
      );
    }
    return (
      <ul className="mt-3 space-y-1.5">
        {rows.map((row) => (
          <li
            key={row.id}
            className="group flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-neutral-800/40"
          >
            <button
              type="button"
              onClick={() => toggle(row)}
              disabled={
                busy.has(row.id) || Boolean(row.data.projectId && projects === null)
              }
              aria-label="Mark as done"
              className="shrink-0"
            >
              {row.data.done ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <Circle className="h-4 w-4 text-muted group-hover:text-neutral-200" />
              )}
            </button>
            <span className="flex-1 truncate text-sm text-neutral-100">
              {row.data.title}
            </span>
          </li>
        ))}
      </ul>
    );
  }, [rows, toggle, busy, projects]);

  return (
    <section
      aria-labelledby="todo-summary-heading"
      className="rounded-lg border border-border bg-panel p-4"
    >
      <div className="flex items-baseline justify-between">
        <div className="flex items-center gap-2">
          <ListTodo aria-hidden className="h-4 w-4 text-accent" />
          <h2
            id="todo-summary-heading"
            className="text-sm font-semibold text-neutral-200"
          >
            Todos
          </h2>
        </div>
        <Link
          href="/todos"
          className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent/80"
        >
          Open <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      {content}
      {projectsFailed ? (
        <p role="alert" className="mt-2 text-xs text-red-300">
          Couldn&apos;t load your projects, so project todos can&apos;t be completed.
          Reload the page to try again.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-xs text-red-300">
          {error}
        </p>
      ) : null}
    </section>
  );
}
