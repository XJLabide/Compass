"use client";

import { useState } from "react";
import Link from "next/link";

import Block from "@/components/ui/Block";
import PageDialog, { PageDialogBody } from "@/components/ui/PageDialog";
import type { LoggedSet, PlannedExercise, UnitSystem } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { setText } from "@/lib/workout/setInput";

/** "8", or "8 to 12". Empty when no reps are planned. */
export function repRange({ repRangeLow, repRangeHigh }: PlannedExercise, joiner = " to "): string {
  if (repRangeLow <= 0) return "";
  return repRangeLow === repRangeHigh
    ? String(repRangeLow)
    : `${repRangeLow}${joiner}${repRangeHigh}`;
}

/** The exercise being done now: which set, what to aim for, and last time. */
export default function CurrentExercise({
  workoutId,
  exercise,
  setCount,
  isDone,
  lastBest,
  unitSystem,
  gifUrl,
  instructions = [],
}: {
  /** So the history page can come back here. */
  workoutId: string;
  exercise: PlannedExercise;
  /** Sets logged so far. */
  setCount: number;
  isDone: boolean;
  lastBest?: Pick<LoggedSet, "weightKg" | "reps">;
  unitSystem: UnitSystem;
  gifUrl?: string;
  instructions?: string[];
}) {
  const [howToOpen, setHowToOpen] = useState(false);
  const { name, targetSets, notes } = exercise;
  const reps = repRange(exercise);
  const line = isDone
    ? `${setCount} of ${targetSets} sets done`
    : targetSets > 0
      ? `Set ${setCount + 1} of ${Math.max(targetSets, setCount + 1)}${reps ? `, aim for ${reps} reps` : ""}`
      : setCount > 0
        ? `${countLabel(setCount, "set")} done`
        : "Not in the plan. Log as many sets as you like.";
  return (
    <Block labelledBy="current-exercise">
      <h2
        id="current-exercise"
        className="line-clamp-3 break-words text-[26px] font-semibold leading-tight tracking-tight"
      >
        {name}
      </h2>
      <p className="mt-1.5 font-medium">{line}</p>
      {lastBest ? (
        <p className="text-sm tabular-nums text-[#c1d2da]">
          Best set last time: {setText(lastBest as LoggedSet, unitSystem)}
        </p>
      ) : null}
      {notes?.trim() ? (
        <p className="mt-2 line-clamp-3 break-words text-sm text-[#c1d2da]">{notes}</p>
      ) : null}
      {targetSets > 0 ? (
        <div aria-hidden="true" className="mt-3.5 flex gap-1.5">
          {Array.from({ length: Math.max(targetSets, setCount) }, (_, index) => (
            <span
              key={index}
              className={`h-2 flex-1 rounded-full ${index < setCount ? "bg-[#19c6ed]" : "bg-white/20"}`}
            />
          ))}
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {gifUrl || instructions.length > 0 ? (
          <button type="button" onClick={() => setHowToOpen(true)} className={QUIET_BUTTON_CLASS}>
            How to do it
          </button>
        ) : null}
        <Link
          href={`/exercise/${exercise.exerciseId}?from=${workoutId}`}
          aria-label={`History of ${name}`}
          className={QUIET_BUTTON_CLASS}
        >
          History
        </Link>
      </div>

      <PageDialog open={howToOpen} onOpenChange={setHowToOpen} title={name} description="How to do it">
        <PageDialogBody>
          {gifUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={gifUrl}
              alt={`${name} being done`}
              loading="lazy"
              decoding="async"
              className="mx-auto mb-4 max-h-64 rounded-xl"
            />
          ) : null}
          <ol className="list-decimal space-y-2.5 pl-5 text-neutral-200">
            {instructions.map((step, index) => (
              <li key={index}>{step.replace(/^step\s*:?\s*\d+\s*:?\s*/i, "").trim()}</li>
            ))}
          </ol>
        </PageDialogBody>
      </PageDialog>
    </Block>
  );
}
