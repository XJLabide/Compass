import Link from "next/link";
import { ChevronRight } from "lucide-react";

import Card from "@/components/ui/Card";
import type { SessionDoc, UnitSystem } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { longDate } from "@/lib/today/dates";
import { sessionVolumeKg } from "@/lib/workout/landingStats";
import { isPlaceholderSet } from "@/lib/workout/placeholderSet";
import { formatVolume } from "@/lib/workout/units";

function toMillis(timestamp: unknown): number | null {
  const value = timestamp as { toMillis?: () => number } | null | undefined;
  return value?.toMillis?.() ?? null;
}

function minutesOf(session: SessionDoc): number | null {
  const started = toMillis(session.startedAt);
  const finished = toMillis(session.finishedAt);
  if (started && finished && finished > started) {
    return Math.max(1, Math.round((finished - started) / 60_000));
  }
  return session.durationMin ?? null;
}

function exerciseCount({ plannedExercises, sets }: SessionDoc): number {
  if (plannedExercises && plannedExercises.length > 0) return plannedExercises.length;
  return new Set(
    (sets ?? []).filter((set) => !isPlaceholderSet(set)).map(({ exerciseId }) => exerciseId),
  ).size;
}

/** The last finished workout, a link to its sets. */
export default function LastSessionCard({
  id,
  session,
  unitSystem,
}: {
  id: string;
  session: SessionDoc;
  unitSystem: UnitSystem;
}) {
  const minutes = minutesOf(session);
  const volumeKg = sessionVolumeKg(session);
  return (
    <Card id="last-workout" title="Last workout">
      <Link
        href={`/workout/${id}`}
        className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words text-neutral-100">
            {session.name || "Workout"}
          </span>
          <span className="block text-neutral-400">
            {longDate(session.localDate)} · {countLabel(exerciseCount(session), "exercise")}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums text-neutral-100">
          {minutes ? `${minutes} min` : null}
          {volumeKg > 0 ? (
            <span className="block text-neutral-400">{formatVolume(volumeKg, unitSystem)}</span>
          ) : null}
        </span>
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
      </Link>
    </Card>
  );
}
