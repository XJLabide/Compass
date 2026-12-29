import Card from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import type { UnitSystem } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import type { WeeklyStats } from "@/lib/workout/landingStats";
import { formatVolume } from "@/lib/workout/units";

/** This week's workouts, volume and days in a row. */
export default function WeeklyProgressCard({
  stats,
  unitSystem,
}: {
  stats: WeeklyStats;
  unitSystem: UnitSystem;
}) {
  const { workoutsThisWeek, workoutsTarget, volumeThisWeekKg, volumeLastWeekKg, streakDays } =
    stats;
  const change = Math.round(stats.volumeDeltaPct);
  const comparison =
    volumeLastWeekKg <= 0
      ? null
      : change === 0
        ? "Same as last week"
        : `${Math.abs(change)}% ${change > 0 ? "more" : "less"} than last week`;

  return (
    <Card id="strength-week" title="This week">
      {workoutsTarget ? (
        <div className="mb-2 mt-2">
          <MeterRow
            label="Workouts"
            value={`${workoutsThisWeek} of ${workoutsTarget}`}
            share={workoutsThisWeek / workoutsTarget}
          />
        </div>
      ) : null}
      <dl className="divide-y divide-white/10 text-sm">
        {workoutsTarget ? null : (
          <Row label="Workouts" value={workoutsThisWeek > 0 ? `${workoutsThisWeek}` : "None yet"} />
        )}
        {volumeThisWeekKg > 0 ? (
          <Row
            label="Volume"
            value={formatVolume(volumeThisWeekKg, unitSystem)}
            detail={comparison}
          />
        ) : null}
        {streakDays > 0 ? (
          <Row label="Streak" value={countLabel(streakDays, "day")} />
        ) : null}
      </dl>
    </Card>
  );
}

function Row({ label, value, detail }: { label: string; value: string; detail?: string | null }) {
  return (
    <div className="flex justify-between gap-3 py-3">
      <dt className="text-neutral-100">{label}</dt>
      <dd className="text-right tabular-nums text-neutral-100">
        {value}
        {detail ? <span className="block text-neutral-400">{detail}</span> : null}
      </dd>
    </div>
  );
}
