"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore";
import clsx from "clsx";

import EditActivityDialog from "@/components/fitness/EditActivityDialog";
import WatchLinkCard from "@/components/fitness/WatchLinkCard";
import BackLink from "@/components/ui/BackLink";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, CardSkeleton, InlineError } from "@/components/ui/Card";
import { useAuth } from "@/lib/auth/useAuth";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { sessionPath } from "@/lib/db/paths";
import type { SessionDoc } from "@/lib/db/types";
import { formatKm, formatPace } from "@/lib/fitness/format";
import { activityName, activityType, matchLabel } from "@/lib/fitness/overview";
import { longDate } from "@/lib/today/dates";
import { QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import { isPastEditWindow } from "@/lib/workout/recovery";

const INTENSITY_LABELS = { low: "Low", moderate: "Moderate", high: "High" } as const;

interface Fact {
  label: string;
  value: string;
}

/** Keeps the facts that have a value. */
function facts(items: [string, string | 0 | null | undefined][]): Fact[] {
  return items.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

function lapTime(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function FactList({ items }: { items: Fact[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
      {items.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-neutral-400">{label}</dt>
          <dd className="break-words font-medium tabular-nums text-neutral-100">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** `/fitness/activity/[id]`: one run, walk, sport, or workout from a watch. */
export default function ActivityPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { actualDate } = useActiveDay();
  const [session, setSession] = useState<SessionDoc | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const { busy, error, run } = useGuardedAction("Couldn't change the date. Try again.");
  const uid = user?.uid;

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      sessionPath(uid, id),
      (snap) => {
        setSession(snap.data() ?? null);
        setLoaded(true);
      },
      (cause) => {
        console.error("Loading the activity failed", cause);
        setFailed(true);
        setLoaded(true);
      },
    );
  }, [uid, id]);

  const isImported = session?.source === "apple_health";
  const kind = session ? activityType(session) : null;
  // Workouts logged in Compass have a page of their own.
  const isCompassWorkout = kind === "weight_lifting" && !isImported;
  useEffect(() => {
    if (isCompassWorkout) router.replace(`/workout/${id}`);
  }, [isCompassWorkout, router, id]);

  const header = (
    <header className="flex min-h-11 items-center gap-3">
      <BackLink href="/fitness" label="Back to Fitness" />
      <h1 className="line-clamp-3 min-w-0 break-words text-[28px] font-semibold leading-tight tracking-tight text-white">
        {session ? activityName(session) : loaded ? "Activity" : ""}
      </h1>
    </header>
  );

  if (!uid || !loaded || isCompassWorkout) {
    return (
      <div className="space-y-3">
        {header}
        <div role="status">
          <span className="sr-only">Loading activity</span>
          <CardSkeleton />
        </div>
      </div>
    );
  }
  if (!session) {
    return (
      <div className="space-y-3">
        {header}
        {failed ? (
          <InlineError>Couldn&apos;t load this activity. Reload the page to try again.</InlineError>
        ) : (
          <p className="text-sm text-neutral-400">
            This activity isn&apos;t here any more.{" "}
            <Link href="/fitness" className={CARD_LINK_CLASS}>
              Back to Fitness
            </Link>
          </p>
        )}
      </div>
    );
  }

  const canMoveToToday =
    session.status === "completed" &&
    kind !== "weight_lifting" &&
    session.localDate !== actualDate &&
    !isPastEditWindow(session);
  const moveToToday = () =>
    run("date", () =>
      updateDoc(sessionPath(uid, id), {
        originalLocalDate: session.originalLocalDate ?? session.localDate,
        localDate: actualDate,
        ...(isImported ? { healthKitDateOverride: true } : {}),
        updatedAt: serverTimestamp(),
      }),
    );

  const bpm = (value: number | undefined) => value && `${Math.round(value)} bpm`;
  const time = session.durationMin
    ? `${session.durationMin.toLocaleString(undefined, { maximumFractionDigits: 1 })} min`
    : null;
  const distance = session.distanceKm ? formatKm(session.distanceKm) : null;
  const pace = kind === "running" ? formatPace(session.paceMinPerKm) : null;
  // The block says the main result, and the card below holds the rest.
  const [main, ...rest] = [matchLabel(session), distance, time, pace].filter(Boolean);
  const numbers = facts([
    ["Calories", session.caloriesBurned && `${Math.round(session.caloriesBurned).toLocaleString()} kcal`],
    ["Intensity", session.intensity && INTENSITY_LABELS[session.intensity]],
    ["Average heart rate", bpm(session.averageHeartRateBpm)],
    ["Peak heart rate", bpm(session.maxHeartRateBpm)],
    ["Lowest heart rate", bpm(session.minHeartRateBpm)],
  ]);
  const laps = session.runSplits ?? [];
  const linkedHref =
    isImported && session.linkedSessionId
      ? `${kind === "weight_lifting" ? "/workout" : "/fitness/activity"}/${session.linkedSessionId}`
      : !isImported && session.linkedHealthKitWorkoutUUID
        ? `/fitness/activity/health-${session.linkedHealthKitWorkoutUUID}`
        : null;

  const hasNotes = Boolean(session.notes?.trim());
  const cardCount = [
    numbers.length > 0,
    laps.length > 0,
    hasNotes,
    isImported || linkedHref !== null,
  ].filter(Boolean).length;

  return (
    <div className="space-y-3">
      {header}
      <Block labelledBy="activity-heading">
        <h2 id="activity-heading" className={`${BLOCK_STATEMENT_CLASS} break-words tabular-nums`}>
          {main ?? "No numbers saved"}
        </h2>
        {rest.length > 0 ? (
          <p className="mt-1.5 font-medium tabular-nums">{rest.join(", ")}</p>
        ) : null}
        <p className="mt-1.5 text-sm text-[#c1d2da]">{longDate(session.localDate)}</p>
        {session.originalLocalDate && session.originalLocalDate !== session.localDate ? (
          <p className="text-sm text-[#c1d2da]">
            Planned for {longDate(session.originalLocalDate)}
          </p>
        ) : null}
        {kind !== "weight_lifting" ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => setEditing(true)} className={QUIET_BUTTON_CLASS}>
              Edit details
            </button>
            {canMoveToToday ? (
              <button
                type="button"
                disabled={busy.has("date")}
                onClick={() => void moveToToday()}
                className={QUIET_BUTTON_CLASS}
              >
                Move to today
              </button>
            ) : null}
          </div>
        ) : null}
      </Block>
      <InlineError>{error}</InlineError>
      {isImported && session.healthKitLinkStatus === "needs_review" && session.healthKitWorkoutUUID ? (
        <WatchLinkCard
          uid={uid}
          workoutUUID={session.healthKitWorkoutUUID}
          candidates={session.healthKitLinkCandidates ?? []}
        />
      ) : null}

      {/* Columns, so short and long cards pack together on wide screens. */}
      <div
        className={clsx(
          "[&>*:not(:last-child)]:mb-3 [&>*]:break-inside-avoid",
          cardCount > 1 && "md:columns-2 md:gap-3",
        )}
      >
        {numbers.length > 0 ? (
          <Card id="activity-numbers" title="Effort">
            <FactList items={numbers} />
          </Card>
        ) : null}
        {laps.length > 0 ? (
          <Card id="activity-laps" title="Laps">
            <ol className="divide-y divide-white/10">
              {laps.map(({ index, durationSeconds }) => (
                <li key={index} className="flex min-h-11 items-center justify-between gap-3">
                  <span className="text-neutral-400">Lap {index}</span>
                  <span className="font-medium tabular-nums text-neutral-100">
                    {lapTime(durationSeconds)}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        ) : null}
        {hasNotes ? (
          <Card id="activity-notes" title="Notes">
            <p className="whitespace-pre-wrap break-words text-neutral-200">{session.notes}</p>
          </Card>
        ) : null}
        {isImported || linkedHref ? (
          <Card id="activity-watch" title="Apple Watch">
            {session.healthKitStatus === "deleted" ? (
              <p className="mb-3 text-sm text-amber-200">
                Removed from Apple Health. It stays here with everything you added.
              </p>
            ) : null}
            {isImported ? (
              <FactList
                items={facts([
                  ["Recorded with", session.healthKitSourceName ?? "Unknown app"],
                  ["Device", session.healthKitSourceProductType ?? "Not reported"],
                  ["App ID", session.healthKitSourceBundleIdentifier],
                  ["Health ID", session.healthKitWorkoutUUID],
                ])}
              />
            ) : (
              <p className="text-sm text-neutral-400">Your watch recorded this one too.</p>
            )}
            {linkedHref ? (
              <Link href={linkedHref} className={`${CARD_LINK_CLASS} mt-1`}>
                {isImported ? "Open the one you logged" : "Open the Apple Watch record"}
              </Link>
            ) : null}
          </Card>
        ) : null}
      </div>

      <EditActivityDialog
        open={editing}
        uid={uid}
        id={id}
        session={session}
        onClose={() => setEditing(false)}
      />
    </div>
  );
}
