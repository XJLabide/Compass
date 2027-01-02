import Link from "next/link";
import clsx from "clsx";
import { Circle } from "lucide-react";

import { iconFor, type ItemActions } from "@/components/calendar/ItemRow";
import { InlineError } from "@/components/ui/Card";
import { HourColumn, HourLabels } from "@/components/calendar/Timeline";
import {
  editTarget,
  layOutTimeline,
  timelineHours,
  weekdayOf,
  type ScheduleItem,
  type TodoRow,
} from "@/lib/calendar/items";
import type { LocalDate } from "@/lib/db/types";
import { DOW_FULL } from "@/lib/routines/helpers";
import { longDate } from "@/lib/today/dates";

const COLUMNS_CLASS = "grid grid-cols-[2.75rem_repeat(7,minmax(0,1fr))]";
const MAX_UNTIMED = 3;

/** Seven days side by side, for wide screens. */
export default function WeekGrid({
  days,
  today,
  selectedDate,
  onSelect,
  onOpenDay,
  actions,
}: {
  days: { date: LocalDate; items: ScheduleItem[] }[];
  today: LocalDate;
  selectedDate: LocalDate;
  onSelect: (iso: LocalDate) => void;
  onOpenDay: (iso: LocalDate) => void;
  actions: ItemActions;
}) {
  const columns = days.map(({ date, items }) => ({
    date,
    untimed: items.filter((item) => !item.startTime),
    entries: layOutTimeline(items),
  }));
  const hours = timelineHours(columns.flatMap(({ entries }) => entries));
  return (
    <div className="mt-2">
      <div className={COLUMNS_CLASS}>
        <span />
        {columns.map(({ date }) => (
          <button
            key={date}
            type="button"
            aria-label={longDate(date)}
            aria-pressed={date === selectedDate}
            aria-current={date === today ? "date" : undefined}
            onClick={() => onSelect(date)}
            className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-neutral-400 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            {DOW_FULL[weekdayOf(date)].slice(0, 3)}
            <span
              className={clsx(
                "flex h-8 w-8 items-center justify-center rounded-full tabular-nums",
                date === selectedDate
                  ? "bg-accent font-semibold text-neutral-950"
                  : date === today
                    ? "font-semibold text-accent ring-1 ring-accent"
                    : "text-neutral-100",
              )}
            >
              {Number(date.slice(-2))}
            </span>
          </button>
        ))}
      </div>
      {columns.some(({ untimed }) => untimed.length > 0) ? (
        <div className={`${COLUMNS_CLASS} border-t border-white/10 py-2`}>
          <span className="pt-3 text-xs text-neutral-400">All day</span>
          {columns.map(({ date, untimed }) => (
            <ul key={date} className="space-y-1 pl-1">
              {untimed
                .slice(0, untimed.length > MAX_UNTIMED ? MAX_UNTIMED - 1 : MAX_UNTIMED)
                .map((item) => (
                  <UntimedItem key={`${item.kind}-${item.id}`} item={item} actions={actions} />
                ))}
              {untimed.length > MAX_UNTIMED ? (
                <li>
                  <button
                    type="button"
                    aria-label={`Show all for ${longDate(date)}`}
                    onClick={() => onOpenDay(date)}
                    className="min-h-11 w-full rounded-lg px-2 text-left text-xs text-accent hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  >
                    {untimed.length - MAX_UNTIMED + 1} more
                  </button>
                </li>
              ) : null}
            </ul>
          ))}
        </div>
      ) : null}
      <div className={`${COLUMNS_CLASS} pt-3`}>
        <HourLabels hours={hours} />
        {columns.map(({ date, entries }) => (
          <HourColumn key={date} hours={hours} entries={entries} actions={actions} compact />
        ))}
      </div>
    </div>
  );
}

function UntimedItem({ item, actions }: { item: ScheduleItem; actions: ItemActions }) {
  const target = editTarget(item);
  const className =
    "flex min-h-11 w-full items-center rounded-lg bg-[#2a2a2e] px-2 text-left text-xs text-neutral-100";
  const title = <span className="line-clamp-2 break-words">{item.title}</span>;
  if (item.kind === "todo") {
    const row = item.row as TodoRow;
    const isBusy = actions.busyTodos.has(item.id);
    return (
      <li>
        <button
          type="button"
          role="checkbox"
          aria-checked={row.data.done}
          aria-label={item.title}
          aria-disabled={isBusy || undefined}
          title={item.title}
          onClick={() => {
            if (!isBusy) actions.onToggleTodo(row);
          }}
          className={`${className} gap-2 transition-colors hover:bg-[#343438] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white`}
        >
          <Circle aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
          {title}
        </button>
        {actions.failedTodo?.id === item.id ? (
          <InlineError>{actions.failedTodo.message}</InlineError>
        ) : null}
      </li>
    );
  }
  if (item.externalUrl) {
    return (
      <li>
        <a
          href={item.externalUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${item.title} in Google Calendar`}
          className={`${className} hover:bg-[#343438]`}
        >
          {title}
        </a>
      </li>
    );
  }
  if (item.href) {
    const Icon = iconFor(item);
    return (
      <li>
        <Link
          href={item.href}
          title={item.title}
          aria-label={item.isDone ? `Open ${item.title}, done` : `Open ${item.title}`}
          className={`${className} gap-2 transition-colors hover:bg-[#343438] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white`}
        >
          <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
          {title}
        </Link>
      </li>
    );
  }
  if (!target) return <li className={className}>{title}</li>;
  return (
    <li>
      <button
        type="button"
        title={item.title}
        aria-label={`Edit ${item.title}`}
        onClick={() => actions.onEdit(target)}
        className={`${className} transition-colors hover:bg-[#343438] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white`}
      >
        {title}
      </button>
    </li>
  );
}
