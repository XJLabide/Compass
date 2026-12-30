"use client";

import {
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";

import StillToCome from "@/components/dashboard/StillToCome";
import FitnessHeader from "@/components/fitness/FitnessHeader";
import { useSessions, useStartWorkout, useUnfinishedWorkout } from "@/components/fitness/useFitness";
import { NextWorkout, UnfinishedWorkoutBlock } from "@/components/fitness/WorkoutBlock";
import { CardSkeleton, InlineError } from "@/components/ui/Card";
import EditPlannedExercisesDialog from "@/components/workout/EditPlannedExercisesDialog";
import ExerciseDetailDialog from "@/components/workout/landing/ExerciseDetailDialog";
import ExercisesCard from "@/components/workout/landing/ExercisesCard";
import LastSessionCard from "@/components/workout/landing/LastSessionCard";
import WeeklyProgressCard from "@/components/workout/landing/WeeklyProgressCard";
import SaveSwapPrompt from "@/components/workout/SaveSwapPrompt";
import { EXERCISE_MASTER } from "@/lib/data/exerciseMaster";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { exercisePath, exercisesPath, sessionsPath } from "@/lib/db/paths";
import type { Exercise, PlannedExercise, ProgramSession } from "@/lib/db/types";
import { applyProgramPlan, programPlansEqual } from "@/lib/workout/applyProgramSwap";
import { computeWeeklyStats, estimateSessionMinutes } from "@/lib/workout/landingStats";
import { getNextWorkout } from "@/lib/workout/nextWorkout";
import { heaviestSetByExercise, type PrefillMap } from "@/lib/workout/prefill";

/**
 * Strength, at `/workout` and `/fitness/weight-lifting`: the next workout in
 * the program, its exercises, the last workout and the week so far.
 *
 * Editing here changes the next workout only, unless the change is also saved
 * to the program.
 */
export default function WorkoutPage() {
  const { uid, profile, program, programLoaded } = useUserData();
  const { actualDate: today } = useActiveDay();
  const { rows, failed } = useSessions(uid);
  const unfinished = useUnfinishedWorkout(uid);
  const { start, starting, error: startError } = useStartWorkout(uid);
  const ownExercises = useOwnExercises(uid);

  /** Exercises changed for the next workout only. */
  const [edited, setEdited] = useState<{ sessionId: string; exercises: PlannedExercise[] } | null>(
    null,
  );
  const [editing, setEditing] = useState(false);
  const [viewed, setViewed] = useState<PlannedExercise | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const [toSave, setToSave] = useState<{
    session: ProgramSession;
    exercises: PlannedExercise[];
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const unitSystem = profile?.unitSystem ?? "imperial";
  const target = profile?.fitnessGoals?.strengthSessions;

  const data = useMemo(() => {
    if (!rows || !programLoaded) return null;
    const sessions = rows.map(({ session }) => session);
    const rotation = getNextWorkout(program, sessions);
    const strength = rows.filter(
      ({ session }) =>
        (session.activityType ?? "weight_lifting") === "weight_lifting" &&
        (session.status ?? "completed") === "completed",
    );
    return {
      next: rotation.next,
      minutes: rotation.next
        ? estimateSessionMinutes(rotation, sessions, rotation.next.id)
        : undefined,
      last: strength[0] ?? null,
      stats: computeWeeklyStats(
        strength.map(({ session }) => session),
        { target, localDate: today },
      ),
    };
  }, [rows, programLoaded, program, target, today]);

  const next = data?.next ?? null;
  const lastWeights = useLastWeights(uid, next?.id ?? null);
  const isEdited = next !== null && edited?.sessionId === next.id;
  const exercises = isEdited ? edited.exercises : (next?.exercises ?? []);

  const findExercise = (id: string): Exercise | null =>
    ownExercises.get(id) ??
    (EXERCISE_MASTER.find((exercise) => exercise.id === id) as Exercise | undefined) ??
    null;
  /** Built-in exercises have no document of their own to archive. */
  const canArchive = ({ exerciseId }: PlannedExercise) => {
    const own = ownExercises.get(exerciseId);
    return own !== undefined && own.source !== "master" && !own.seeded;
  };
  const archive = async (exercise: PlannedExercise) => {
    if (!uid || !canArchive(exercise)) return;
    setArchiveError(null);
    try {
      await updateDoc(exercisePath(uid, exercise.exerciseId), { archived: true });
    } catch {
      setArchiveError(`Couldn't archive ${exercise.name}. Try again.`);
    }
  };

  const applyEdit = (changed: PlannedExercise[]) => {
    setEditing(false);
    if (!next) return;
    setEdited({ sessionId: next.id, exercises: changed });
    if (!programPlansEqual(changed, next.exercises)) {
      setSaveError(null);
      setToSave({ session: next, exercises: changed });
    }
  };
  const saveToProgram = async () => {
    if (!uid || !program || !toSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      await applyProgramPlan({
        uid,
        program,
        sessionId: toSave.session.id,
        exercises: toSave.exercises,
      });
      setToSave(null);
    } catch {
      setSaveError("Couldn't save this to your program. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6">
      <FitnessHeader active="strength" />
      {!uid || !data ? (
        <div role="status">
          <span className="sr-only">Loading your workouts</span>
          <div className="grid gap-3 lg:grid-cols-2">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {failed ? (
            <InlineError>
              Couldn&apos;t load your workouts. Reload the page to try again.
            </InlineError>
          ) : null}
          {unfinished ? <UnfinishedWorkoutBlock uid={uid} row={unfinished} /> : null}
          {/* On desktop the exercises run down the right side. */}
          <div className="grid items-start gap-3 lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr]">
            <NextWorkout
              program={program}
              next={next}
              exercises={exercises}
              minutes={data.minutes}
              isEdited={isEdited}
              showExercises={false}
              quiet={unfinished !== null}
              starting={starting}
              error={startError}
              onStart={(kind) =>
                void (kind === "planned" && next
                  ? start(today, next, isEdited ? exercises : null)
                  : start(today))
              }
            />
            {next ? (
              <div className="min-w-0 lg:col-start-2 lg:row-span-3 lg:row-start-1">
                <ExercisesCard
                  exercises={exercises}
                  canArchive={canArchive}
                  error={archiveError}
                  onView={setViewed}
                  onEdit={() => setEditing(true)}
                  onArchive={(exercise) => void archive(exercise)}
                />
              </div>
            ) : null}
            {data.last ? (
              <>
                <LastSessionCard {...data.last} unitSystem={unitSystem} />
                <WeeklyProgressCard stats={data.stats} unitSystem={unitSystem} />
              </>
            ) : (
              <StillToCome
                items={[
                  { label: "Last workout", have: 0, need: 1, unit: "workout" },
                  { label: "Volume against last week", have: 0, need: 2, unit: "weeks" },
                ]}
              />
            )}
          </div>
        </div>
      )}

      {next ? (
        <EditPlannedExercisesDialog
          open={editing}
          title={`Edit ${next.name}`}
          sessionName={next.name}
          sessionId={next.id}
          initial={exercises}
          onSave={applyEdit}
          onCancel={() => setEditing(false)}
        />
      ) : null}
      <SaveSwapPrompt
        open={toSave !== null}
        sessionName={toSave?.session.name ?? ""}
        error={saveError}
        busy={saving}
        onYes={() => void saveToProgram()}
        onNo={() => setToSave(null)}
      />
      <ExerciseDetailDialog
        planned={viewed}
        exercise={viewed ? findExercise(viewed.exerciseId) : null}
        lastTopSet={(viewed && lastWeights?.get(viewed.exerciseId)) ?? null}
        unitSystem={unitSystem}
        canArchive={viewed !== null && canArchive(viewed)}
        onClose={() => setViewed(null)}
        onEdit={() => {
          setViewed(null);
          setEditing(true);
        }}
        onArchive={() => {
          if (viewed) void archive(viewed);
          setViewed(null);
        }}
      />
    </section>
  );
}

/** Exercises the user added or changed; the built-in ones are not in here. */
function useOwnExercises(uid: string | null): ReadonlyMap<string, Exercise> {
  const [exercises, setExercises] = useState<ReadonlyMap<string, Exercise>>(new Map());
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      exercisesPath(uid),
      (snapshot) =>
        setExercises(new Map(snapshot.docs.map((entry) => [entry.id, entry.data()]))),
      // The built-in exercises still work without them.
      (cause) => console.warn("Exercises could not be loaded:", cause.message),
    );
  }, [uid]);
  return exercises;
}

/** The heaviest set of each exercise, from the last time this workout was done. */
function useLastWeights(uid: string | null, sessionId: string | null): PrefillMap | null {
  const [weights, setWeights] = useState<PrefillMap | null>(null);
  useEffect(() => {
    setWeights(null);
    if (!uid || !sessionId) return;
    return onSnapshot(
      query(
        sessionsPath(uid),
        where("programSessionId", "==", sessionId),
        where("status", "==", "completed"),
        orderBy("startedAt", "desc"),
        limit(1),
      ),
      (snapshot) => setWeights(heaviestSetByExercise(snapshot.docs[0]?.data().sets ?? [])),
      () => setWeights(null),
    );
  }, [uid, sessionId]);
  return weights;
}
