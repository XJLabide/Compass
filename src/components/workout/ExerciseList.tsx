import { Check, Plus } from "lucide-react";
import clsx from "clsx";

import Card from "@/components/ui/Card";
import type { LoggedSet, PlannedExercise } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** Every exercise in the workout. Tapping one makes it the current one. */
export default function ExerciseList({
  exercises,
  setsByExercise,
  currentId,
  onSelect,
  onAdd,
}: {
  exercises: PlannedExercise[];
  setsByExercise: ReadonlyMap<string, LoggedSet[]>;
  currentId: string | undefined;
  onSelect: (exerciseId: string) => void;
  onAdd: () => void;
}) {
  return (
    <Card id="workout-exercises" title="Exercises">
      <ul className="divide-y divide-white/10">
        {exercises.map(({ exerciseId, name, targetSets }) => {
          const done = setsByExercise.get(exerciseId)?.length ?? 0;
          const isDone = targetSets > 0 && done >= targetSets;
          const isCurrent = exerciseId === currentId;
          return (
            <li key={exerciseId}>
              <button
                type="button"
                aria-current={isCurrent || undefined}
                onClick={() => onSelect(exerciseId)}
                className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span
                  aria-hidden="true"
                  className={clsx(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2",
                    isDone
                      ? "border-emerald-400 bg-emerald-400 text-neutral-950"
                      : isCurrent
                        ? "border-accent"
                        : "border-neutral-400",
                  )}
                >
                  {isDone ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
                </span>
                <span className="line-clamp-2 min-w-0 flex-1 break-words text-neutral-100">
                  {name}
                </span>
                <span
                  className={clsx(
                    "shrink-0 text-sm tabular-nums",
                    isCurrent ? "text-accent" : "text-neutral-400",
                  )}
                >
                  {isCurrent
                    ? "Now"
                    : targetSets > 0
                      ? `${done} of ${targetSets}`
                      : countLabel(done, "set")}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onAdd} className={`${CARD_BUTTON_CLASS} mt-2`}>
        <Plus aria-hidden="true" className="h-4 w-4" />
        Add exercise
      </button>
    </Card>
  );
}
