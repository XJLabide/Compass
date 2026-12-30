import Link from "next/link";
import clsx from "clsx";

import SetList from "@/components/workout/SetList";
import Block from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS } from "@/components/ui/Card";
import type { LoggedSet, PlannedExercise, SessionDoc, UnitSystem } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";

/** What was done, once a workout is over. Its sets can no longer change. */
export default function FinishedWorkout({
  workoutId,
  session,
  exercises,
  setsByExercise,
  unitSystem,
}: {
  /** So an exercise's history can come back here. */
  workoutId: string;
  session: SessionDoc;
  exercises: PlannedExercise[];
  setsByExercise: ReadonlyMap<string, LoggedSet[]>;
  unitSystem: UnitSystem;
}) {
  const done = exercises.filter(({ exerciseId }) => setsByExercise.has(exerciseId));
  const sets = done.flatMap(({ exerciseId }) => setsByExercise.get(exerciseId) ?? []);
  const records = sets.filter((set) => set.isPR).length;
  const minutes = session.durationMin;
  return (
    <>
      <Block labelledBy="finished-heading">
        <h2 id="finished-heading" className="font-semibold">
          {session.status === "discarded" ? "Workout discarded" : "Workout finished"}
        </h2>
        <p className="mt-1 text-lg font-medium">
          <span className="mr-2 text-[56px] font-semibold leading-none tracking-tight tabular-nums">
            {sets.length}
          </span>
          {sets.length === 1 ? "set" : "sets"}
          {minutes ? ` in ${countLabel(minutes, "minute")}` : null}
        </p>
        {records > 0 ? (
          <p className="mt-1.5 text-sm text-[#c1d2da]">{countLabel(records, "new record")}</p>
        ) : null}
      </Block>
      <div className="grid items-start gap-3 md:grid-cols-2">
        {done.map(({ exerciseId, name }) => (
          <Card
            key={exerciseId}
            id={`done-${exerciseId}`}
            title={name}
            action={
              <Link
                href={`/exercise/${exerciseId}?from=${workoutId}`}
                aria-label={`History of ${name}`}
                className={clsx(CARD_LINK_CLASS, "shrink-0")}
              >
                History
              </Link>
            }
          >
            <SetList sets={setsByExercise.get(exerciseId) ?? []} unitSystem={unitSystem} />
          </Card>
        ))}
      </div>
    </>
  );
}
