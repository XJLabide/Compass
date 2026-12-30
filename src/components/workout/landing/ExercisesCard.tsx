"use client";

import { Archive, Info, Pencil, Repeat } from "lucide-react";

import { setsLabel } from "@/components/fitness/WorkoutBlock";
import Card, { CARD_LINK_CLASS, InlineError } from "@/components/ui/Card";
import RowMenu from "@/components/ui/RowMenu";
import type { PlannedExercise } from "@/lib/db/types";

/** What the next workout holds. Tapping an exercise shows how to do it. */
export default function ExercisesCard({
  exercises,
  canArchive,
  error,
  onView,
  onEdit,
  onArchive,
}: {
  exercises: PlannedExercise[];
  canArchive: (exercise: PlannedExercise) => boolean;
  error: string | null;
  onView: (exercise: PlannedExercise) => void;
  onEdit: () => void;
  onArchive: (exercise: PlannedExercise) => void;
}) {
  return (
    <Card
      id="exercises"
      title="Exercises"
      action={
        <button type="button" onClick={onEdit} className={CARD_LINK_CLASS}>
          Edit
        </button>
      }
    >
      {exercises.length === 0 ? (
        <p className="text-sm text-neutral-400">No exercises in this workout yet.</p>
      ) : (
        <ol className="divide-y divide-white/10">
          {exercises.map((exercise, index) => (
            <li key={`${exercise.exerciseId}-${index}`} className="flex items-center gap-1 py-0.5">
              <button
                type="button"
                onClick={() => onView(exercise)}
                className="-ml-2 min-h-14 min-w-0 flex-1 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="line-clamp-2 break-words text-neutral-100">{exercise.name}</span>
                <span className="block text-neutral-400">{setsLabel(exercise)}</span>
              </button>
              <RowMenu
                name={exercise.name}
                actions={[
                  {
                    label: "View details",
                    Icon: Info,
                    onSelect: () => onView(exercise),
                    opensDialog: true,
                  },
                  { label: "Swap exercise", Icon: Repeat, onSelect: onEdit, opensDialog: true },
                  { label: "Edit", Icon: Pencil, onSelect: onEdit, opensDialog: true },
                  {
                    label: "Archive",
                    Icon: Archive,
                    onSelect: () => onArchive(exercise),
                    danger: true,
                    disabled: !canArchive(exercise),
                  },
                ]}
              />
            </li>
          ))}
        </ol>
      )}
      <InlineError>{error}</InlineError>
    </Card>
  );
}
