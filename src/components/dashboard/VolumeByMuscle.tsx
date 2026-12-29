import { CardNote } from "@/components/dashboard/WeekCard";
import Card from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import { MUSCLE_WINDOW_DAYS } from "@/lib/dashboard/home";
import type { MuscleGroup, UnitSystem } from "@/lib/db/types";
import { kgToDisplay, weightUnitLabel } from "@/lib/workout/units";

const MUSCLES: [MuscleGroup, string][] = [
  ["chest", "Chest"],
  ["back", "Back"],
  ["shoulders", "Shoulders"],
  ["biceps", "Biceps"],
  ["triceps", "Triceps"],
  ["quads", "Quads"],
  ["hamstrings", "Hamstrings"],
  ["glutes", "Glutes"],
  ["calves", "Calves"],
  ["core", "Core"],
];

/** Weight lifted per muscle, the most first. */
export default function VolumeByMuscle({
  volumes,
  unitSystem,
}: {
  /** In kg. */
  volumes: ReadonlyMap<MuscleGroup, number>;
  unitSystem: UnitSystem;
}) {
  const rows = MUSCLES.map(([muscle, label]) => ({
    label,
    volume: volumes.get(muscle) ?? 0,
  })).sort((a, b) => b.volume - a.volume);
  const trained = rows.filter(({ volume }) => volume > 0);
  const rest = rows.filter(({ volume }) => volume === 0).map(({ label }) => label);

  return (
    <Card
      id="muscles"
      title="Volume by muscle"
      action={<CardNote>Last {MUSCLE_WINDOW_DAYS} days</CardNote>}
    >
      <div className="space-y-3">
        {trained.map(({ label, volume }) => (
          <MeterRow
            key={label}
            label={label}
            value={`${Math.round(kgToDisplay(volume, unitSystem)).toLocaleString("en-US")} ${weightUnitLabel(unitSystem)}`}
            share={volume / trained[0].volume}
          />
        ))}
      </div>
      {rest.length > 0 ? (
        <p className="mt-4 text-sm text-neutral-400">No volume for {rest.join(", ").toLowerCase()}.</p>
      ) : null}
    </Card>
  );
}
