"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import ConfirmDialog from "@/components/ui/ConfirmDialog";
import type { LocalDate, TodoDoc } from "@/lib/db/types";
import { lateLabel, longDate } from "@/lib/today/dates";
import type { TodoRow } from "@/lib/todos/completion";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import CheckRow from "@/components/ui/CheckRow";
import Card, { CARD_LINK_CLASS, InlineError } from "@/components/ui/Card";

const VISIBLE_OPEN = 8;
const VISIBLE_DONE = 5;

export default function DueTodayCard({
  open,
  done,
  undatedCount,
  projectNames,
  today,
  moveTo,
  busyIds,
  moving,
  error,
  onToggle,
  onMove,
  starter,
}: {
  open: TodoRow[];
  done: TodoRow[];
  undatedCount: number;
  projectNames: ReadonlyMap<string, string>;
  today: LocalDate;
  /** Where "tomorrow" is for late and due todos. */
  moveTo: LocalDate;
  busyIds: ReadonlySet<string>;
  moving: boolean;
  error: string | null;
  onToggle: (row: TodoRow) => void;
  onMove: () => Promise<unknown>;
  /** Ways to add a first todo, while there are none. */
  starter?: ReactNode;
}) {
  const [showAll, setShowAll] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const visibleOpen = showAll ? open : open.slice(0, VISIBLE_OPEN);
  const visibleDone = showAll ? done : done.slice(0, VISIBLE_DONE);
  const hiddenCount =
    open.length + done.length - visibleOpen.length - visibleDone.length;
  const countLabel = `${open.length} ${open.length === 1 ? "todo" : "todos"}`;

  return (
    <Card
      id="due-today"
      title="Due today"
      action={
        <Link href="/todos" className={CARD_LINK_CLASS}>
          All todos
        </Link>
      }
    >
      {open.length === 0 ? (
        <p className="py-2 text-sm text-neutral-400">Nothing due today.</p>
      ) : (
        <ul aria-label="Due todos" className="divide-y divide-white/10">
          {visibleOpen.map((row) => (
            <li key={row.id} className="py-1">
              <CheckRow
                label={row.data.title}
                checked={false}
                busy={busyIds.has(row.id) || moving}
                onToggle={() => onToggle(row)}
                detail={
                  <TodoDetail
                    todo={row.data}
                    today={today}
                    projectName={projectNames.get(row.data.projectId ?? "")}
                  />
                }
              />
            </li>
          ))}
        </ul>
      )}

      {visibleDone.length > 0 ? (
        <ul
          aria-label="Finished today"
          className="divide-y divide-white/10 border-t border-white/10"
        >
          {visibleDone.map((row) => (
            <li key={row.id} className="py-1">
              <CheckRow
                label={row.data.title}
                checked
                busy={busyIds.has(row.id)}
                onToggle={() => onToggle(row)}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {hiddenCount > 0 ? (
        <button type="button" onClick={() => setShowAll(true)} className={CARD_BUTTON_CLASS}>
          Show {hiddenCount} more
        </button>
      ) : null}
      <InlineError>{error}</InlineError>

      {starter ? <div className="mt-2">{starter}</div> : null}

      {undatedCount > 0 || open.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-3">
          {undatedCount > 0 ? (
            <Link href="/todos" className={CARD_LINK_CLASS}>
              {undatedCount} without a date
            </Link>
          ) : null}
          {open.length > 0 ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={`${CARD_BUTTON_CLASS} ml-auto`}
            >
              Move to tomorrow
            </button>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title={`Move ${countLabel} to tomorrow?`}
        description={`Every late or due todo in this list will be due ${longDate(moveTo)}.`}
        confirmLabel={`Move ${countLabel}`}
        busy={moving}
        onConfirm={() => void onMove().then(() => setConfirming(false))}
        onCancel={() => setConfirming(false)}
      />
    </Card>
  );
}

function TodoDetail({
  todo,
  today,
  projectName,
}: {
  todo: TodoDoc;
  today: LocalDate;
  projectName?: string;
}) {
  const isLate = Boolean(todo.dueDate && todo.dueDate < today);
  const isHigh = todo.priority === "high";
  if (!isLate && !isHigh && !projectName) return null;
  return (
    <span className="flex flex-wrap gap-x-3">
      {isLate ? (
        <span className="text-rose-300">{lateLabel(todo.dueDate!, today)}</span>
      ) : null}
      {isHigh ? <span className="text-amber-300">High priority</span> : null}
      {projectName ? <span className="min-w-0 truncate">{projectName}</span> : null}
    </span>
  );
}
