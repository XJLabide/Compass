import ItemRow, { type ItemActions } from "@/components/calendar/ItemRow";
import type { ScheduleItem } from "@/lib/calendar/items";
import type { LocalDate } from "@/lib/db/types";
import { longDate } from "@/lib/today/dates";

/** The days ahead that have something on them. */
export default function Agenda({
  days,
  today,
  onSelect,
  actions,
}: {
  days: { date: LocalDate; items: ScheduleItem[] }[];
  today: LocalDate;
  onSelect: (iso: LocalDate) => void;
  actions: ItemActions;
}) {
  const busyDays = days.filter(({ items }) => items.length > 0);
  if (busyDays.length === 0) {
    return <p className="text-sm text-neutral-400">Nothing scheduled in these two weeks.</p>;
  }
  return (
    <div className="divide-y divide-white/10">
      {busyDays.map(({ date, items }) => (
        <div key={date} className="py-2 last:pb-0 md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:gap-6">
          <button
            type="button"
            onClick={() => onSelect(date)}
            className="-mx-2 flex min-h-11 items-center rounded-lg px-2 text-left text-sm font-semibold text-white transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent md:mt-1.5 md:self-start"
          >
            {date === today ? "Today" : longDate(date)}
          </button>
          <ul className="divide-y divide-white/10">
            {items.map((item) => (
              <ItemRow key={`${item.kind}-${item.id}`} item={item} actions={actions} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
