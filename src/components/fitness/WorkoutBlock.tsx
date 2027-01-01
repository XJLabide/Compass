"use client";

import Link from "next/link";
import { useState } from "react";

import { DaysAWeek } from "@/components/fitness/ProgramCards";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import type { PlannedExercise, ProgramDoc, ProgramSession } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import type { FitnessSessionRow } from "@/lib/fitness/overview";
import {
  BLUE_PRIMARY_BUTTON_CLASS,
  CARD_BUTTON_CLASS,
  QUIET_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";
import { isPlaceholderSet } from "@/lib/workout/placeholderSet";
import { discardInProgressSession } from "@/lib/workout/recovery";
import { longDate } from "@/lib/today/dates";

/** "4 sets of 5" or "3 sets of 8 to 12" */
export function setsLabel({ targetSets, repRangeLow, repRangeHigh }: PlannedExercise): string {
  const reps =
    repRangeLow === repRangeHigh ? `${repRangeLow}` : `${repRangeLow} to ${repRangeHigh}`;
  return `${countLabel(targetSets, "set")} of ${reps}`;
}

/** Comes before anything else: a workout that was started and not finished. */
export function UnfinishedWorkoutBlock({ uid, row }: { uid: string; row: FitnessSessionRow }) {
  const [confirming, setConfirming] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { id, session } = row;
  const sets = (session.sets ?? []).filter((set) => !isPlaceholderSet(set)).length;

  const discard = async () => {
    setConfirming(false);
    setDiscarding(true);
    setError(null);
    try {
      await discardInProgressSession(uid, id);
    } catch {
      setError("Couldn't discard that workout. Try again.");
    } finally {
      setDiscarding(false);
    }
  };

  return (
    <Block labelledBy="unfinished-heading">
      <p className="text-sm text-[#c1d2da]">Unfinished workout</p>
      <h2 id="unfinished-heading" className={`${BLOCK_STATEMENT_CLASS} mt-1 break-words`}>
        {session.name || "Workout"}
      </h2>
      <p className="mt-2 text-sm text-[#c1d2da]">
        {longDate(session.localDate)} · {sets > 0 ? `${countLabel(sets, "set")} logged` : "no sets logged yet"}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href={`/workout/${id}`} className={BLUE_PRIMARY_BUTTON_CLASS}>
          Resume workout
        </Link>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={discarding}
          className={QUIET_BUTTON_CLASS}
        >
          {discarding ? "Discarding..." : "Discard"}
        </button>
      </div>
      <InlineError>{error}</InlineError>
      <ConfirmDialog
        open={confirming}
        tone="danger"
        title="Discard this workout?"
        description="Its logged sets will be hidden from your activity. This can't be undone."
        confirmLabel="Discard"
        onConfirm={() => void discard()}
        onCancel={() => setConfirming(false)}
      />
    </Block>
  );
}

const PREVIEW_COUNT = 3;

/**
 * The next workout in the program, or how to get one. It is the page's block,
 * unless an unfinished workout already takes that place.
 */
export function NextWorkout({
  program,
  next,
  exercises,
  minutes,
  isEdited = false,
  showExercises = true,
  programsBelow = false,
  quiet,
  starting,
  error,
  onStart,
}: {
  program: ProgramDoc | null;
  next: ProgramSession | null;
  /** What will be done, when it differs from the program. */
  exercises?: PlannedExercise[];
  minutes?: number;
  isEdited?: boolean;
  showExercises?: boolean;
  /** The ready-made programs are on the same page. */
  programsBelow?: boolean;
  quiet: boolean;
  starting: boolean;
  error: string | null;
  onStart: (kind: "planned" | "unplanned") => void;
}) {
  const primary = quiet ? CARD_BUTTON_CLASS : BLUE_PRIMARY_BUTTON_CLASS;
  const secondary = quiet ? CARD_BUTTON_CLASS : QUIET_BUTTON_CLASS;
  const supporting = quiet ? "text-neutral-400" : "text-[#c1d2da]";
  const list = exercises ?? next?.exercises ?? [];
  const more = list.length - PREVIEW_COUNT;

  const title = next
    ? next.name
    : program
      ? "Add workouts to your program"
      : "How do you want to train?";
  const detail = next
    ? [
        "Next in your program",
        countLabel(list.length, "exercise"),
        minutes ? `about ${minutes} min` : null,
        isEdited ? "edited for this time" : null,
      ]
        .filter(Boolean)
        .join(", ")
    : "Pick a program for a planned week, or log anything as you go.";

  const content = (
    <>
      <p className={`text-sm ${supporting} ${quiet ? "" : "mt-2"}`}>{detail}</p>
      {next && showExercises ? (
        <ul className="mt-4 divide-y divide-white/15 text-sm">
          {list.slice(0, PREVIEW_COUNT).map((exercise, index) => (
            <li key={`${exercise.exerciseId}-${index}`} className="break-words py-2">
              {exercise.name}, {setsLabel(exercise)}
            </li>
          ))}
          {more > 0 ? <li className={`!border-0 text-sm ${supporting}`}>and {more} more</li> : null}
        </ul>
      ) : null}
      {programsBelow ? <DaysAWeek /> : null}
      <div className="mt-5 flex flex-wrap gap-2">
        {next ? (
          <button
            type="button"
            onClick={() => onStart("planned")}
            disabled={starting}
            className={primary}
          >
            {starting ? "Starting..." : "Start workout"}
          </button>
        ) : programsBelow ? (
          <a href="#programs-heading" className={primary}>
            Choose a program
          </a>
        ) : (
          <Link href="/workout/program" className={primary}>
            {program ? "Edit program" : "Choose a program"}
          </Link>
        )}
        <button
          type="button"
          onClick={() => onStart("unplanned")}
          disabled={starting}
          className={secondary}
        >
          Start without a plan
        </button>
      </div>
      <InlineError>{error}</InlineError>
    </>
  );

  if (quiet) {
    return (
      <Card id="next-workout" title={title}>
        {content}
      </Card>
    );
  }
  return (
    <Block labelledBy="next-workout-heading">
      <h2
        id="next-workout-heading"
        tabIndex={-1}
        className={`${BLOCK_STATEMENT_CLASS} break-words outline-none`}
      >
        {title}
      </h2>
      {content}
    </Block>
  );
}
