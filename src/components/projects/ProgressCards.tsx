import type { ReactNode } from "react";
import clsx from "clsx";

import Card from "@/components/ui/Card";
import DetailRow from "@/components/ui/DetailRow";
import { countLabel } from "@/lib/fitness/format";
import {
  MIN_FINISHED_FOR_CHART,
  type FinishedDay,
  type FinishedTodo,
} from "@/lib/projects/progress";
import type { TodoRow } from "@/lib/todos/completion";
import { dueLabel, longDate, monthDay, shortDate } from "@/lib/today/dates";

const MAX_DUE = 5;
const MAX_FINISHED = 3;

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
    <DetailRow
      key={row.id}
      title={row.data.title}
      detail={projectNames.get(row.data.projectId!) ?? ""}
      value={when}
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
