"use client";

import { Archive, Pencil, Repeat } from "lucide-react";

import { setsLabel } from "@/components/fitness/WorkoutBlock";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import type { Exercise, PlannedExercise, UnitSystem } from "@/lib/db/types";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { cn } from "@/lib/utils";
import { kgToDisplay, roundDisplayWeight, weightUnitLabel } from "@/lib/workout/units";

/** How one exercise is done, what is planned, and what was lifted last time. */
export default function ExerciseDetailDialog({
  planned,
  exercise,
  lastTopSet,
  unitSystem,
  canArchive,
  onClose,
  onEdit,
  onArchive,
}: {
  /** The dialog is open while there is one. */
  planned: PlannedExercise | null;
  exercise: Exercise | null;
  /** Heaviest set of the last time this workout was done. */
  lastTopSet: { weightKg: number; reps: number } | null;
  unitSystem: UnitSystem;
  canArchive: boolean;
  onClose: () => void;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const instructions = exercise?.instructions ?? [];
  const about = [exercise?.primaryMuscle, ...(exercise?.equipments ?? [])].filter(Boolean);
  const actions = [
    { label: "Swap", Icon: Repeat, onSelect: onEdit },
    { label: "Edit", Icon: Pencil, onSelect: onEdit },
    { label: "Archive", Icon: Archive, onSelect: onArchive, disabled: !canArchive },
  ];

  return (
    <PageDialog
      open={planned !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={planned?.name ?? "Exercise"}
      description={planned ? `Planned: ${setsLabel(planned)}` : ""}
    >
      <PageDialogBody>
        {exercise?.gifUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- next/image cannot animate GIFs
          <img
            src={exercise.gifUrl}
            alt={`How to do ${planned?.name}`}
            loading="lazy"
            decoding="async"
            className="h-56 w-full rounded-lg bg-white object-contain"
          />
        ) : (
          <p className="text-sm text-neutral-400">No demo for this exercise.</p>
        )}
        <dl className="mt-3 divide-y divide-white/10 text-sm">
          {lastTopSet ? (
            <div className="flex justify-between gap-3 py-3">
              <dt className="text-neutral-400">Heaviest set last time</dt>
              <dd className="tabular-nums text-neutral-100">
                {roundDisplayWeight(kgToDisplay(lastTopSet.weightKg, unitSystem))}{" "}
                {weightUnitLabel(unitSystem)} × {lastTopSet.reps}
              </dd>
            </div>
          ) : null}
          {about.length > 0 ? (
            <div className="flex justify-between gap-3 py-3">
              <dt className="text-neutral-400">Muscle and equipment</dt>
              <dd className="text-right text-neutral-100 first-letter:uppercase">
                {about.join(", ")}
              </dd>
            </div>
          ) : null}
        </dl>
        {instructions.length > 0 ? (
          <details className="border-t border-white/10 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium text-neutral-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              How to do it
            </summary>
            <ol className="list-decimal space-y-2 pb-2 pl-5 text-neutral-200">
              {instructions.map((step, index) => (
                <li key={index}>{step}</li>
              ))}
            </ol>
          </details>
        ) : null}
      </PageDialogBody>
      <PageDialogFooter>
        <div className="grid grid-cols-3 gap-2">
          {actions.map(({ label, Icon, onSelect, disabled }) => (
            <button
              key={label}
              type="button"
              onClick={onSelect}
              disabled={disabled}
              className={cn(CARD_BUTTON_CLASS, "px-2")}
            >
              <Icon aria-hidden="true" className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </PageDialogFooter>
    </PageDialog>
  );
}
