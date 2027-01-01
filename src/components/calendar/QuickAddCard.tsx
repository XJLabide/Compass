import { Plus } from "lucide-react";
import clsx from "clsx";

import type { NewItem } from "@/components/calendar/CalendarItemDialog";
import Card from "@/components/ui/Card";
import type { LocalDate } from "@/lib/db/types";
import { shortDate } from "@/lib/today/dates";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

const STARTERS: readonly { label: string; note: string; item: NewItem }[] = [
  { label: "A weekly class", note: "Repeats", item: { kind: "class" } },
  { label: "An appointment", note: "One time", item: { kind: "event" } },
  {
    label: "A work shift",
    note: "Repeats weekly",
    item: {
      kind: "event",
      recurrence: "weekly",
      title: "Work shift",
      startTime: "09:00",
      endTime: "17:00",
    },
  },
  { label: "A due todo", note: "Shows on its date", item: { kind: "todo" } },
];

/** Ways to start an empty calendar. Each opens the form, already set up. */
export default function QuickAddCard({
  date,
  isWide,
  onAdd,
}: {
  /** The day they are added to. */
  date: LocalDate;
  /** Has the whole row on wide screens. */
  isWide: boolean;
  onAdd: (item: NewItem) => void;
}) {
  return (
    <Card
      id="quick-add"
      title="Quick add"
      action={<span className="text-sm text-neutral-400">{shortDate(date)}</span>}
    >
      <ul
        className={clsx(
          "divide-y divide-white/10",
          isWide && "lg:grid lg:grid-cols-2 lg:gap-x-10 lg:divide-y-0",
        )}
      >
        {STARTERS.map(({ label, note, item }) => (
          <li key={label} className="flex min-h-14 items-center gap-3 py-2">
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-medium text-neutral-100">{label}</span>
              <span className="block text-neutral-400">{note}</span>
            </span>
            <button
              type="button"
              aria-label={`Add ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
              onClick={() => onAdd(item)}
              className={CARD_BUTTON_CLASS}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
