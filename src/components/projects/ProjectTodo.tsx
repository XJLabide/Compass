"use client";

import { InlineError } from "@/components/ui/Card";
import CheckRow from "@/components/ui/CheckRow";
import type { TodoRow } from "@/lib/todos/completion";
import { lateLabel, shortDate } from "@/lib/today/dates";

/** Shown on a todo that was moved in or out of Done. */
export const MOVE_NEEDS_DAY = "Start your day on Today first. Todos in Done count as finished.";

/** Ticking todos, shared by the list and the board. */
export interface TodoToggle {
  onToggle: (row: TodoRow) => void;
  /** Completed work belongs to a day, so one has to be started. */
  canToggle: boolean;
  busy: ReadonlySet<string>;
  failed: { id: string; message: string } | null;
  today: string;
}

export default function ProjectTodo({
  row,
  toggle,
  showNote = false,
}: {
  row: TodoRow;
  toggle: TodoToggle;
  showNote?: boolean;
}) {
  const { title, done, dueDate, priority, recurrence, note } = row.data;
  const isLate = !done && Boolean(dueDate) && dueDate! < toggle.today;
  const facts = [
    dueDate ? (
      <span key="date" className={isLate ? "text-rose-300" : undefined}>
        {isLate
          ? lateLabel(dueDate, toggle.today)
          : dueDate === toggle.today
            ? "Today"
            : shortDate(dueDate)}
      </span>
    ) : null,
    priority ? (
      <span key="priority" className={priority === "high" && !done ? "text-amber-300" : undefined}>
        <span className="capitalize">{priority}</span> priority
      </span>
    ) : null,
    recurrence && recurrence !== "none" ? (
      <span key="repeat">Repeats {recurrence}</span>
    ) : null,
  ].filter(Boolean);
  const hasNote = showNote && Boolean(note);

  return (
    <div className="min-w-0 flex-1">
      <CheckRow
        label={title}
        checked={done}
        busy={toggle.busy.has(row.id)}
        disabled={!toggle.canToggle}
        onToggle={() => toggle.onToggle(row)}
        detail={
          facts.length > 0 || hasNote ? (
            <>
              {hasNote ? <span className="line-clamp-2 break-words">{note}</span> : null}
              {facts.length > 0 ? (
                <span className="flex flex-wrap gap-x-3">{facts}</span>
              ) : null}
            </>
          ) : undefined
        }
      />
      {toggle.failed?.id === row.id ? (
        <div className="pb-2">
          <InlineError>{toggle.failed.message}</InlineError>
        </div>
      ) : null}
    </div>
  );
}
