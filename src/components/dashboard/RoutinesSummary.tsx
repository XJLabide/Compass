import OpenLink, { FirstStep } from "@/components/dashboard/OpenLink";
import Card from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import type { LocalDate, RoutineDoc, RoutineTimeBlock } from "@/lib/db/types";
import { dowOfIso, groupRoutinesByBlock } from "@/lib/routines/helpers";

/** Today's routines, counted by time of day. */
export default function RoutinesSummary({
  routines,
  timeBlocks,
  today,
}: {
  routines: { id: string; data: RoutineDoc }[];
  timeBlocks: RoutineTimeBlock[];
  today: LocalDate;
}) {
  const planned = routines.filter(
    ({ data }) => data.active && data.weekdays?.includes(dowOfIso(today)),
  );
  const countDone = (rows: typeof planned) =>
    rows.filter(({ data }) => data.done?.[today]).length;
  const groups = groupRoutinesByBlock(planned, timeBlocks).filter(
    (group) => group.routines.length > 0,
  );

  return (
    <Card id="routines" title="Routines" action={<OpenLink href="/today" name="routines" />}>
      {planned.length === 0 ? (
        <FirstStep
          href="/todos?tab=routines"
          action={routines.length === 0 ? "Add a routine" : "Manage routines"}
        >
          {routines.length === 0
            ? "Small things you do on set days, such as stretching."
            : "No routines planned today."}
        </FirstStep>
      ) : (
        <>
          <p className="text-sm tabular-nums text-neutral-400">
            {countDone(planned)} of {planned.length} done today
          </p>
          <div className="mt-3 space-y-3">
            {groups.map(({ block, routines: rows }) => (
              <MeterRow
                key={block.id}
                label={block.label}
                value={`${countDone(rows)} of ${rows.length}`}
                share={countDone(rows) / rows.length}
              />
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
