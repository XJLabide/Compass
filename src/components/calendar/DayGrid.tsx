import clsx from "clsx";

import { KIND_ICONS } from "@/components/calendar/ItemRow";
import { isSameMonth, type ScheduleItem } from "@/lib/calendar/items";
import type { LocalDate } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { DOW_FULL, DOW_LABELS } from "@/lib/routines/helpers";
import { longDate } from "@/lib/today/dates";

/** Titles shown in a day on wide screens. */
const MAX_TITLES = 3;

/**
 * Whole weeks of days to choose from. Phones mark a day that has something
 * with a dot, a grey one when that is only a planned workout; with
 * `showTitles`, wide screens list what it is.
 */
export default function DayGrid({
  days,
  month,
  today,
  selectedDate,
  itemsOn,
  showTitles = false,
  onSelect,
}: {
  days: LocalDate[];
  /** Days outside this month are dimmed. */
  month?: Date;
  today: LocalDate;
  selectedDate: LocalDate;
  itemsOn: (iso: LocalDate) => ScheduleItem[];
  showTitles?: boolean;
  onSelect: (iso: LocalDate) => void;
}) {
  return (
    <div>
      <div aria-hidden="true" className="grid grid-cols-7 text-center text-xs text-neutral-400">
        {DOW_LABELS.map((label, day) => (
          <span key={DOW_FULL[day]} className={clsx("py-1", showTitles && "lg:px-2 lg:text-left")}>
            <span className={showTitles ? "lg:hidden" : undefined}>{label}</span>
            {showTitles ? (
              <span className="hidden lg:inline">{DOW_FULL[day].slice(0, 3)}</span>
            ) : null}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((iso) => {
          const items = itemsOn(iso);
          const isSelected = iso === selectedDate;
          const isToday = iso === today;
          const extra = items.length - MAX_TITLES;
          return (
            <button
              key={iso}
              type="button"
              data-testid={`calendar-day-${iso}`}
              aria-label={`${longDate(iso)}, ${items.length > 0 ? countLabel(items.length, "item") : "nothing scheduled"}`}
              aria-pressed={isSelected}
              aria-current={isToday ? "date" : undefined}
              onClick={() => onSelect(iso)}
              className={clsx(
                "relative flex h-12 min-w-0 flex-col items-center rounded-lg pt-1 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white",
                showTitles &&
                  "lg:h-[6.75rem] lg:items-stretch lg:rounded-none lg:border-t lg:border-white/10 lg:px-2 lg:pt-2 lg:text-left",
              )}
            >
              <span
                className={clsx(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base tabular-nums lg:text-sm",
                  isSelected
                    ? "bg-accent font-semibold text-neutral-950"
                    : isToday
                      ? "font-semibold text-accent ring-1 ring-accent"
                      : month && !isSameMonth(iso, month)
                        ? "text-neutral-400/80"
                        : "text-neutral-100",
                )}
              >
                {Number(iso.slice(-2))}
              </span>
              {items.length > 0 ? (
                <span
                  className={clsx(
                    "mt-1 h-1.5 w-1.5 rounded-full",
                    items.every(({ kind }) => kind === "workout") ? "bg-neutral-500" : "bg-accent",
                    showTitles && "lg:hidden",
                  )}
                />
              ) : null}
              {showTitles ? (
                <span className="mt-1 hidden min-h-0 space-y-0.5 text-xs text-neutral-200 lg:block">
                  {items.slice(0, extra > 0 ? MAX_TITLES - 1 : MAX_TITLES).map((item) => {
                    const Icon = KIND_ICONS[item.kind];
                    return (
                      <span
                        key={`${item.kind}-${item.id}`}
                        title={item.title}
                        data-testid={`calendar-preview-${item.title}`}
                        className="flex items-center gap-1"
                      >
                        <Icon aria-hidden="true" className="h-3 w-3 shrink-0 text-neutral-400" />
                        <span className="truncate">{item.title}</span>
                      </span>
                    );
                  })}
                  {extra > 0 ? (
                    <span className="block text-neutral-400">{extra + 1} more</span>
                  ) : null}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
