import ItemRow, { type ItemActions } from "@/components/calendar/ItemRow";
import { HourColumn, HourLabels } from "@/components/calendar/Timeline";
import { layOutTimeline, timelineHours, type ScheduleItem } from "@/lib/calendar/items";

/** A day by the hour, with whatever has no set time listed first. */
export default function DaySchedule({
  items,
  actions,
}: {
  items: ScheduleItem[];
  actions: ItemActions;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-neutral-400">Nothing scheduled.</p>;
  }
  const untimed = items.filter((item) => !item.startTime);
  const entries = layOutTimeline(items);
  const hours = timelineHours(entries);
  return (
    <>
      {untimed.length > 0 ? (
        <ul aria-label="All day" className="divide-y divide-white/10">
          {untimed.map((item) => (
            <ItemRow key={`${item.kind}-${item.id}`} item={item} actions={actions} />
          ))}
        </ul>
      ) : null}
      {entries.length > 0 ? (
        <div className="mt-4 grid grid-cols-[2.75rem_minmax(0,1fr)]">
          <HourLabels hours={hours} />
          <HourColumn hours={hours} entries={entries} actions={actions} />
        </div>
      ) : null}
    </>
  );
}
