"use client";

import { useState } from "react";

import OpenLink, { FirstStep } from "@/components/dashboard/OpenLink";
import TodoStarter from "@/components/starters/TodoStarter";
import Card, { InlineError } from "@/components/ui/Card";
import CheckRow from "@/components/ui/CheckRow";
import type { LocalDate } from "@/lib/db/types";
import { setTodoDone, type ProjectRow, type TodoRow } from "@/lib/todos/completion";
import { TODO_IDEAS } from "@/lib/todos/ideas";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import { useOnceTrue } from "@/lib/ui/useOnceTrue";

/** Three open todos to tick off here. The rest are on the Todos page. */
export default function TodoSummary({
  uid,
  today,
  todos,
  projects,
  projectsFailed,
}: {
  uid: string;
  today: LocalDate;
  todos: TodoRow[];
  /** Null while loading or after a failure. */
  projects: ProjectRow[] | null;
  projectsFailed: boolean;
}) {
  const { busy, error, run } = useGuardedAction("Couldn't update that todo. Try again.");
  /** Ticked here, so they stay in place and can be undone. */
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());

  const showsStarter = useOnceTrue(todos.length === 0);

  const rows = todos
    .slice(0, 20)
    .filter(({ id, data }) => !data.done || ticked.has(id))
    .slice(0, 3);

  const toggle = (row: TodoRow) => {
    setTicked((current) => new Set(current).add(row.id));
    void run(row.id, () =>
      setTodoDone({ uid, today, todos, projects: projects ?? [] }, row, !row.data.done),
    );
  };

  return (
    <Card id="todos" title="Todos" action={<OpenLink href="/todos" name="todos" />}>
      {rows.length === 0 && !showsStarter ? (
        <FirstStep href="/todos" action="Add a todo">
          Nothing on your list.
        </FirstStep>
      ) : null}
      {rows.length > 0 ? (
        <ul className="divide-y divide-white/10">
          {rows.map((row) => (
            <li key={row.id}>
              <CheckRow
                label={row.data.title}
                checked={row.data.done}
                busy={busy.has(row.id)}
                // Completed blind, a project's todo would miss its column.
                disabled={Boolean(row.data.projectId && projects === null)}
                onToggle={() => toggle(row)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {showsStarter ? (
        <div className={rows.length > 0 ? "mt-3" : undefined}>
          <TodoStarter
            uid={uid}
            titles={todos.map(({ data }) => data.title)}
            ideas={TODO_IDEAS}
          />
        </div>
      ) : null}
      <InlineError>
        {projectsFailed
          ? "Couldn't load your projects, so project todos can't be completed. Reload the page to try again."
          : error}
      </InlineError>
    </Card>
  );
}
