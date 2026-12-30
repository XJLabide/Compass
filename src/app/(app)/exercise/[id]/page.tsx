"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { getDoc, getDocs, orderBy, query, where } from "firebase/firestore";
import { subWeeks } from "date-fns";
import clsx from "clsx";

import BackLink from "@/components/ui/BackLink";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import LineChart from "@/components/ui/LineChart";
import { useUserData } from "@/lib/data/UserDataProvider";
import { exercisePath, sessionsPath } from "@/lib/db/paths";
import { countLabel } from "@/lib/fitness/format";
import { monthDay, shortDate } from "@/lib/today/dates";
import { exerciseHistory, type ExerciseHistoryEntry } from "@/lib/workout/exerciseHistory";
import { getMasterExercise } from "@/lib/workout/exerciseSubs";
import { setText, weightText } from "@/lib/workout/setInput";
import { weightUnitLabel } from "@/lib/workout/units";

const HISTORY_WEEKS = 26;
/** Fewer points than this do not make a trend. */
const MIN_CHART_POINTS = 3;

/**
 * `/exercise/[id]`: how an exercise has gone over the last 26 weeks.
 *
 * Read once rather than live: past workouts do not change while you look.
 * `?from=<workout id>` makes the back button return to that workout.
 */
export default function ExercisePage() {
  const { id: exerciseId } = useParams<{ id: string }>();
  const workoutId = useSearchParams().get("from");
  const { uid, profile, profileLoaded } = useUserData();
  const [customName, setCustomName] = useState<string | null>(null);
  const [nameLoaded, setNameLoaded] = useState(false);
  const [history, setHistory] = useState<ExerciseHistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    getDoc(exercisePath(uid, exerciseId))
      .then((snap) => {
        if (!cancelled) setCustomName(snap.data()?.name ?? null);
      })
      // Built-in exercises have a name without it.
      .catch((cause) => console.error("Loading the exercise failed", cause))
      .finally(() => {
        if (!cancelled) setNameLoaded(true);
      });
    getDocs(
      query(
        sessionsPath(uid),
        where("status", "==", "completed"),
        where("date", ">=", subWeeks(new Date(), HISTORY_WEEKS)),
        orderBy("date", "desc"),
      ),
    )
      .then((snap) => {
        if (cancelled) return;
        const sessions = snap.docs.map((doc) => ({ id: doc.id, session: doc.data() }));
        setHistory(exerciseHistory(sessions, exerciseId));
      })
      .catch((cause) => {
        console.error("Loading the exercise history failed", cause);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, exerciseId]);

  const unitSystem = profile?.unitSystem ?? "metric";
  const unit = weightUnitLabel(unitSystem);
  const points = useMemo(
    () =>
      (history ?? [])
        .filter(({ maxKg }) => maxKg > 0)
        .map(({ session, maxKg }) => ({ localDate: session.localDate, value: maxKg }))
        .reverse(),
    [history],
  );
  const name =
    customName ?? getMasterExercise(exerciseId)?.name ?? (nameLoaded ? "Exercise" : "");

  const header = (
    <header className="flex min-h-11 items-center gap-3">
      {workoutId ? (
        <BackLink href={`/workout/${encodeURIComponent(workoutId)}`} label="Back to the workout" />
      ) : (
        <BackLink href="/workout" label="Back to Fitness" />
      )}
      <h1 className="line-clamp-2 min-w-0 break-words text-[28px] font-semibold leading-tight tracking-tight text-white">
        {name}
      </h1>
    </header>
  );

  if (failed) {
    return (
      <div className="space-y-3">
        {header}
        <InlineError>
          Couldn&apos;t load this exercise&apos;s history. Reload the page to try again.
        </InlineError>
      </div>
    );
  }
  // Weights wait for the profile, which says whether they are in kg or lb.
  if (!history || !profileLoaded) {
    return (
      <div className="space-y-3">
        {header}
        <div role="status">
          <span className="sr-only">Loading history</span>
          <CardSkeleton />
        </div>
      </div>
    );
  }
  if (history.length === 0) {
    return (
      <div className="space-y-3">
        {header}
        <Block labelledBy="exercise-heading">
          <h2 id="exercise-heading" className={BLOCK_STATEMENT_CLASS}>
            No history yet
          </h2>
          <p className="mt-1.5 text-[#c1d2da]">
            Log it in a workout and finish that workout. Your best sets from the last{" "}
            {HISTORY_WEEKS} weeks show here.
          </p>
        </Block>
      </div>
    );
  }

  // Newest first, so on a tie the first one found is the latest.
  const best = history.reduce((top, entry) =>
    entry.maxKg > top.maxKg || (entry.maxKg === top.maxKg && entry.best.reps > top.best.reps)
      ? entry
      : top,
  );
  const last = history[0];
  const isBodyweight = best.maxKg === 0;
  const showChart = points.length >= MIN_CHART_POINTS;

  return (
    <div className="space-y-3">
      {header}
      <div className={clsx("grid gap-3", showChart && "lg:grid-cols-2")}>
        <Block labelledBy="exercise-heading">
          <h2 id="exercise-heading" className="font-medium">
            {isBodyweight ? "Your best set" : "The most you could lift once, about"}
          </h2>
          <p className="mt-1 text-lg font-medium">
            <span className="mr-2 text-[56px] font-semibold leading-none tracking-tight tabular-nums">
              {isBodyweight ? best.best.reps : weightText(best.maxKg, unitSystem)}
            </span>
            {isBodyweight ? (best.best.reps === 1 ? "rep" : "reps") : unit}
          </p>
          <p className="mt-2 text-sm tabular-nums text-[#c1d2da]">
            {isBodyweight
              ? `On ${monthDay(best.session.localDate)}, at bodyweight`
              : `From ${setText(best.best, unitSystem)} on ${monthDay(best.session.localDate)}`}
          </p>
          {last !== best ? (
            <p className="text-sm tabular-nums text-[#c1d2da]">
              Last time: {setText(last.best, unitSystem)} on {monthDay(last.session.localDate)}
            </p>
          ) : null}
        </Block>
        {showChart ? (
          <Card id="exercise-trend" title="Estimated one-rep max">
            <p className="mb-2 text-sm tabular-nums text-neutral-400">
              From {weightText(points[0].value, unitSystem)} to{" "}
              {weightText(points[points.length - 1].value, unitSystem)} {unit} over{" "}
              {countLabel(points.length, "workout")}
            </p>
            <LineChart points={points} />
          </Card>
        ) : null}
      </div>

      <Card
        id="exercise-workouts"
        title="Workouts"
        action={<span className="text-sm text-neutral-400">Last {HISTORY_WEEKS} weeks</span>}
      >
        <ul className="divide-y divide-white/10">
          {history.map(({ sessionId, session, best: set, maxKg, isBest }) => (
            <li key={sessionId}>
              <Link
                href={`/workout/${sessionId}`}
                className="-mx-2 flex min-h-14 items-center justify-between gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="min-w-0 text-neutral-100">
                  <span className="line-clamp-2 break-words">{session.name || "Workout"}</span>
                  <span className="block text-sm text-neutral-400">
                    {shortDate(session.localDate)}
                    {isBest ? <span className="text-amber-300">, new best</span> : null}
                  </span>
                </span>
                <span className="shrink-0 text-right tabular-nums text-neutral-100">
                  {setText(set, unitSystem)}
                  {maxKg > 0 ? (
                    <span className="block text-sm text-neutral-400">
                      Max about {weightText(maxKg, unitSystem)} {unit}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
