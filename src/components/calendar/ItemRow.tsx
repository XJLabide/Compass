"use client";

import Link from "next/link";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Dumbbell,
  ExternalLink,
  GraduationCap,
  ListChecks,
  Pencil,
  Trash2,
} from "lucide-react";

import { InlineError } from "@/components/ui/Card";
import CheckRow from "@/components/ui/CheckRow";
import RowMenu from "@/components/ui/RowMenu";
import {
  editTarget,
  timeLabel,
  type CalendarTarget,
  type ScheduleItem,
  type TodoRow,
} from "@/lib/calendar/items";

const KIND_ICONS = {
  class: GraduationCap,
  event: CalendarDays,
  workout: Dumbbell,
  todo: ListChecks,
};
/** A finished workout shows a tick instead. */
export const iconFor = ({ kind, isDone }: ScheduleItem) => (isDone ? Check : KIND_ICONS[kind]);
const KIND_NAMES = { class: "Class", event: "Event", workout: "Workout", todo: "Todo" };
const ICON_LINK_CLASS =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";

/** What every view can do with an item. */
export interface ItemActions {
  onEdit: (target: CalendarTarget) => void;
  onDelete: (target: CalendarTarget) => void;
  onToggleTodo: (row: TodoRow) => void;
  busyTodos: ReadonlySet<string>;
  /** The todo that could not be updated, and what to say about it. */
  failedTodo: { id: string; message: string } | null;
}

export function ItemMenu({ item, actions }: { item: ScheduleItem; actions: ItemActions }) {
  const target = editTarget(item);
  if (item.externalUrl) {
    return (
      <a
        href={item.externalUrl}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${item.title} in Google Calendar`}
        className={ICON_LINK_CLASS}
      >
        <ExternalLink aria-hidden="true" className="h-5 w-5" />
      </a>
    );
  }
  if (item.href) {
    return (
      <Link href={item.href} aria-label={`Open ${item.title}`} className={ICON_LINK_CLASS}>
        <ChevronRight aria-hidden="true" className="h-5 w-5" />
      </Link>
    );
  }
  if (!target) return null;
  return (
    <RowMenu
      name={item.title}
      actions={[
        {
          label: "Edit",
          Icon: Pencil,
          onSelect: () => actions.onEdit(target),
          opensDialog: true,
          testId: `calendar-edit-${item.title}`,
        },
        {
          label: "Delete",
          Icon: Trash2,
          onSelect: () => actions.onDelete(target),
          danger: true,
          opensDialog: true,
          testId: `calendar-delete-${item.title}`,
        },
      ]}
    />
  );
}

/** A list row: a todo to tick, or an event, class or planned workout with its time. */
export default function ItemRow({ item, actions }: { item: ScheduleItem; actions: ItemActions }) {
  const menu = (
    <div className="-mr-2 shrink-0">
      <ItemMenu item={item} actions={actions} />
    </div>
  );

  if (item.kind === "todo") {
    const row = item.row as TodoRow;
    const { priority } = row.data;
    return (
      <li className="py-1">
        <div className="flex items-center gap-2">
          <div data-testid={`calendar-todo-toggle-${item.title}`} className="min-w-0 flex-1">
            <CheckRow
              label={item.title}
              checked={row.data.done}
              busy={actions.busyTodos.has(item.id)}
              onToggle={() => actions.onToggleTodo(row)}
              detail={
                priority ? (
                  <span className={priority === "high" ? "text-amber-200" : undefined}>
                    <span className="capitalize">{priority}</span> priority
                  </span>
                ) : undefined
              }
            />
          </div>
          {menu}
        </div>
        {actions.failedTodo?.id === item.id ? (
          <InlineError>{actions.failedTodo.message}</InlineError>
        ) : null}
      </li>
    );
  }

  return (
    <li className="flex min-h-14 items-center gap-2 py-1.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words font-medium text-neutral-100">{item.title}</p>
        <p className="flex flex-wrap gap-x-3 text-neutral-400">
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            {item.isDone ? (
              <Check aria-hidden="true" className="h-4 w-4 text-accent" />
            ) : null}
            {timeLabel(item)}
          </span>
          {item.location ? <span className="min-w-0 break-words">{item.location}</span> : null}
          {item.detail ? <span>{item.detail}</span> : null}
        </p>
      </div>
      <span className="shrink-0 text-neutral-400">
        {item.externalSource ? "Google" : KIND_NAMES[item.kind]}
      </span>
      {menu}
    </li>
  );
}
