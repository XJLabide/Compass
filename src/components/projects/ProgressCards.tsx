import type { ReactNode } from "react";
import clsx from "clsx";

import Card from "@/components/ui/Card";
import { countLabel } from "@/lib/fitness/format";
import {
  MIN_FINISHED_FOR_CHART,
  type FinishedDay,
  type FinishedTodo,
} from "@/lib/projects/progress";
import type { TodoRow } from "@/lib/todos/completion";
import { daysBetween, lateLabel, longDate, monthDay, shortDate } from "@/lib/today/dates";

const MAX_DUE = 5;
const MAX_FINISHED = 3;

function dueLabel(dueDate: string, today: string): string {
  const days = daysBetween(today, dueDate);
  if (days < 0) return lateLabel(dueDate, today);
  if (days === 0) return "Today";
  return days === 1 ? "Tomorrow" : shortDate(dueDate);
}

/** A todo with its project. Tapping it opens the project's board. */
function TodoLine({
  title,
  project,
  when,
  onOpen,
}: {
  title: string;
  project: string;
  when: ReactNode;
  onOpen: () => void;
}) {
  return (
    <li className="py-0.5">
      <button
        type="button"
        onClick={onOpen}
        className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="min-w-0">
          <span className="line-clamp-2 break-words text-neutral-100">{title}</span>
          <span className="line-clamp-1 break-words text-neutral-400">{project}</span>
        </span>
        <span className="shrink-0 tabular-nums text-neutral-100">{when}</span>
      </button>
    </li>
  );
}

/**
 * What the projects shown have due, and what was finished in them lately.
 * Each card is left out when it has nothing to say.
 */
export default function ProgressCards({
  due,
  finished,
  week,
  today,
  projectNames,
  onOpen,
}: {
  due: TodoRow[];
  finished: FinishedTodo[];
  week: FinishedDay[];
  today: string;
  projectNames: ReadonlyMap<string, string>;
  onOpen: (projectId: string) => void;
}) {
  const line = (row: TodoRow, when: ReactNode) => (
    <TodoLine
      key={row.id}
      title={row.data.title}
      project={projectNames.get(row.data.projectId!) ?? ""}
      when={when}
      onOpen={() => onOpen(row.data.projectId!)}
    />
  );
  const weekTotal = week.reduce((sum, { count }) => sum + count, 0);
  const top = Math.max(...week.map(({ count }) => count));

  return (
    <>
      {due.length > 0 ? (
        <Card id="due-soon" title="Due soon" action={<Aside>Next 7 days</Aside>}>
          <ul className="divide-y divide-white/10">
            {due.slice(0, MAX_DUE).map((row) => {
              const dueDate = row.data.dueDate!;
              return line(
                row,
                <span className={dueDate < today ? "text-rose-300" : undefined}>
                  {dueLabel(dueDate, today)}
                </span>,
              );
            })}
          </ul>
          <More hidden={due.length - MAX_DUE} />
        </Card>
      ) : null}

      {finished.length > 0 ? (
        <Card
          id="finished-lately"
          title="Finished lately"
          action={<Aside>Last 30 days</Aside>}
        >
          <ul className="divide-y divide-white/10">
            {finished.slice(0, MAX_FINISHED).map(({ row, date }) => line(row, monthDay(date)))}
          </ul>
          <More hidden={finished.length - MAX_FINISHED} />
        </Card>
      ) : null}

      {weekTotal >= MIN_FINISHED_FOR_CHART ? (
        <Card id="todos-finished" title="Todos finished">
          <p className="text-xl font-semibold tracking-tight text-white">
            {weekTotal.toLocaleString()} in the last 7 days
          </p>
          <ol className="mt-3 flex">
            {week.map(({ date, count }, index) => {
              const isLast = index === week.length - 1;
              const label = `${isLast ? "Today" : longDate(date)}: ${
                count > 0 ? countLabel(count, "todo") : "none"
              }`;
              return (
                <li key={date} title={label} className="min-w-0 flex-1">
                  <span className="sr-only">{label}</span>
                  <span
                    aria-hidden="true"
                    className="flex h-28 flex-col items-center justify-end border-b border-white/15"
                  >
                    {count > 0 ? (
                      <>
                        <span className="pb-1 text-xs tabular-nums text-neutral-300">{count}</span>
                        <span
                          style={{ height: `${(count / top) * 75}%` }}
                          className={clsx(
                            "w-full max-w-6 rounded-t",
                            isLast ? "bg-[#19c6ed]" : "bg-[#2b6f86]",
                          )}
                        />
                      </>
                    ) : null}
                  </span>
                  <span
                    aria-hidden="true"
                    className={clsx(
                      "block h-6 pt-1.5 text-center text-xs leading-none",
                      isLast ? "font-medium text-white" : "text-neutral-400",
                    )}
                  >
                    {isLast ? "Today" : shortDate(date).split(",")[0]}
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      ) : null}
    </>
  );
}

function More({ hidden }: { hidden: number }) {
  if (hidden <= 0) return null;
  return <p className="pt-2 text-sm text-neutral-400">and {hidden.toLocaleString()} more</p>;
}

function Aside({ children }: { children: ReactNode }) {
  return <span className="shrink-0 text-sm text-neutral-400">{children}</span>;
}
