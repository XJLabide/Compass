import type { FitnessHealthMetricsDoc } from "@/lib/db/types";

/** What Apple Health sent for one day. Numbers it did not send are left out. */
export default function HealthNumbers({ metrics }: { metrics: FitnessHealthMetricsDoc }) {
  const {
    steps,
    watchSteps,
    watchActiveEnergyKcal,
    activeEnergyKcal,
    basalEnergyKcal,
    caloriesOutKcal,
    sleepMinutes,
    averageHeartRateBpm,
    restingHeartRateBpm,
  } = metrics;
  const number = (value: number) => value.toLocaleString();

  const items: { label: string; value: string; detail?: string }[] = [];
  const allSteps = steps ?? watchSteps;
  if (allSteps !== undefined) {
    items.push({
      label: "Steps",
      value: number(allSteps),
      detail: watchSteps === undefined ? undefined : `${number(watchSteps)} from your watch`,
    });
  }
  if (watchActiveEnergyKcal !== undefined) {
    items.push({
      label: "Active calories",
      value: `${number(watchActiveEnergyKcal)} kcal`,
      detail: "From your watch",
    });
  }
  if (sleepMinutes !== undefined) {
    items.push({
      label: "Sleep",
      value: `${Math.floor(sleepMinutes / 60)} h ${sleepMinutes % 60} min`,
      detail: "The night before",
    });
  }
  if (caloriesOutKcal !== undefined) {
    const parts = [
      activeEnergyKcal === undefined ? null : `${number(activeEnergyKcal)} active`,
      basalEnergyKcal === undefined ? null : `${number(basalEnergyKcal)} resting`,
    ].filter(Boolean);
    items.push({
      label: "Calories out",
      value: `${number(caloriesOutKcal)} kcal`,
      detail: parts.join(", ") || undefined,
    });
  }
  if (averageHeartRateBpm !== undefined) {
    items.push({ label: "Average heart rate", value: `${averageHeartRateBpm} bpm` });
  }
  if (restingHeartRateBpm !== undefined) {
    items.push({ label: "Resting heart rate", value: `${restingHeartRateBpm} bpm` });
  }
  if (items.length === 0) return null;

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
      {items.map(({ label, value, detail }) => (
        <div key={label} className="min-w-0">
          <dt className="text-neutral-400">{label}</dt>
          <dd className="mt-0.5">
            <span className="block text-lg font-semibold tabular-nums text-white">{value}</span>
            {detail ? <span className="block text-xs text-neutral-400">{detail}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
