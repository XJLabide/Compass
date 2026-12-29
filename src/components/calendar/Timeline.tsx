import type { CSSProperties } from "react";
import clsx from "clsx";

import { ItemMenu, type ItemActions } from "@/components/calendar/ItemRow";
import {
  editTarget,
  timeLabel,
  type TimelineEntry,
} from "@/lib/calendar/items";

/** Tall enough that a 30-minute event is a full-size tap target. */
const HOUR_HEIGHT = 88;

export function HourLabels({ hours }: { hours: number[] }) {
  return (
    <div aria-hidden="true" className="text-xs tabular-nums text-neutral-400">
      {hours.map((hour) => (
        <div key={hour} style={{ height: HOUR_HEIGHT }}>
          <span className="block -translate-y-2">{String(hour).padStart(2, "0")}:00</span>
        </div>
      ))}
    </div>
  );
}

const BLOCK_CLASS = "min-w-0 flex-1 overflow-hidden py-1 pl-2 text-left leading-tight";

/** One day's timed items, placed by the hour. */
export function HourColumn({
  hours,
  entries,
  actions,
  compact = false,
}: {
  hours: number[];
  entries: TimelineEntry[];
  actions: ItemActions;
  /** A narrow column, where the whole block opens the item. */
  compact?: boolean;
}) {
  const top = (hours[0] ?? 0) * 60;
  return (
    <ul className="relative" style={{ height: hours.length * HOUR_HEIGHT }}>
      {hours.map((hour, index) => (
        <li
          key={hour}
          aria-hidden="true"
          className="absolute inset-x-0 border-t border-white/10"
          style={{ top: index * HOUR_HEIGHT }}
        />
      ))}
      {entries.map((entry) => {
        const { item, start, end, lane, lanes } = entry;
        const style: CSSProperties = {
          top: ((start - top) / 60) * HOUR_HEIGHT,
          height: ((end - start) / 60) * HOUR_HEIGHT,
          left: `${(lane / lanes) * 100}%`,
          width: `${100 / lanes}%`,
        };
        return (
          <li key={`${item.kind}-${item.id}`} className="absolute pb-px pl-1" style={style}>
            <div className="flex h-full items-start overflow-hidden rounded-lg bg-[#2a2a2e]">
              {compact ? (
                <CompactBlock entry={entry} actions={actions} />
              ) : (
                <>
                  <div className={BLOCK_CLASS}>
                    <BlockText entry={entry} />
                  </div>
                  <ItemMenu item={item} actions={actions} />
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function BlockText({ entry: { item, start, end, lanes } }: { entry: TimelineEntry }) {
  return (
    <>
      <span
        className={clsx(
          "break-words text-sm font-medium leading-tight text-neutral-100",
          // A second line only fits in a longer block.
          end - start >= 45 ? "line-clamp-2" : "line-clamp-1",
        )}
      >
        {item.title}
      </span>
      <span className="block truncate text-xs tabular-nums text-neutral-300">
        {lanes > 1 ? item.startTime : timeLabel(item)}
        {item.location && lanes === 1 ? `, ${item.location}` : null}
      </span>
    </>
  );
}

function CompactBlock({ entry, actions }: { entry: TimelineEntry; actions: ItemActions }) {
  const { item } = entry;
  const className = `${BLOCK_CLASS} flex h-full pr-2 flex-col items-stretch justify-start rounded-lg transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white`;
  const target = editTarget(item);
  if (item.externalUrl) {
    return (
      <a
        href={item.externalUrl}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${item.title} in Google Calendar`}
        className={className}
      >
        <BlockText entry={entry} />
      </a>
    );
  }
  if (!target) {
    return (
      <div className={className}>
        <BlockText entry={entry} />
      </div>
    );
  }
  return (
    <button
      type="button"
      title={item.title}
      aria-label={`Edit ${item.title}, ${timeLabel(item)}`}
      onClick={() => actions.onEdit(target)}
      className={className}
    >
      <BlockText entry={entry} />
    </button>
  );
}
