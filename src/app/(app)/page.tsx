"use client";

import { useEffect, useMemo, useState } from "react";
import { getDocs } from "firebase/firestore";
import clsx from "clsx";

import ActivityCard from "@/components/dashboard/ActivityCard";
import MoneySummary from "@/components/dashboard/MoneySummary";
import ProjectSummary from "@/components/dashboard/ProjectSummary";
import RecentPRs from "@/components/dashboard/RecentPRs";
import RoutinesSummary from "@/components/dashboard/RoutinesSummary";
import SetupBlock from "@/components/dashboard/SetupBlock";
import SetupCard from "@/components/dashboard/SetupCard";
import StillToCome, { type Upcoming } from "@/components/dashboard/StillToCome";
import StreakBlock from "@/components/dashboard/StreakBlock";
import TodoSummary from "@/components/dashboard/TodoSummary";
import Trends, { MIN_TREND_POINTS, type Trend } from "@/components/dashboard/Trends";
import VolumeByMuscle from "@/components/dashboard/VolumeByMuscle";
import WeekCard from "@/components/dashboard/WeekCard";
import useHomeData from "@/components/dashboard/useHomeData";
import { CardSkeleton, InlineError } from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import { EXERCISE_MASTER } from "@/lib/data/exerciseMaster";
import { useUserData } from "@/lib/data/UserDataProvider";
import {
  buildActivityWeeks,
  buildMuscleVolumes,
  buildStreak,
} from "@/lib/dashboard/home";
import {
  buildSetupSteps,
  countLoggedDays,
  isSettledIn,
  SETTLED_IN_DAYS,
} from "@/lib/dashboard/setup";
import {
  buildBodyweightSeries,
  buildDailyAvgSeries,
  buildWeeklyVolumeSeries,
  getTrendsWindow,
} from "@/lib/dashboard/trends";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { hasDailyLog } from "@/lib/day/dailyLog";
import { exercisesPath } from "@/lib/db/paths";
import type { DailyDoc, Exercise, Profile, SessionDoc, UnitSystem } from "@/lib/db/types";
import { resolveTimeBlocks } from "@/lib/routines/helpers";
import { kgToDisplay, weightUnitLabel } from "@/lib/workout/units";

/** `/`: how things are going, across every part of Compass. */
export default function HomePage() {
  const { uid, effectiveProfile, error } = useUserData();
  if (!uid) return null;
  return (
    <section className="space-y-6">
      <PageHeader
        title="Home"
        note={
          effectiveProfile?.displayName ? (
            <p className="break-words text-sm text-neutral-400">
              Hi, {effectiveProfile.displayName}
            </p>
          ) : null
        }
      />
      <InlineError>{error}</InlineError>
      {effectiveProfile ? (
        <HomeCards uid={uid} profile={effectiveProfile} />
      ) : (
        <CardSkeleton />
      )}
    </section>
  );
}

function HomeCards({ uid, profile }: { uid: string; profile: Profile }) {
  const { program, programLoaded, profile: savedProfile } = useUserData();
  const { activeDate, actualDate: today, timezone } = useActiveDay();
  const { daily, sessions, todos, projects, routines, expenses, prs, budgets, failed } =
    useHomeData({ uid, today, activeDate });
  const exercises = useExercises(uid);

  const { unitSystem } = profile;
  const streak = useMemo(() => (daily ? buildStreak(daily, today) : null), [daily, today]);
  const activity = useMemo(
    () => (daily && sessions ? buildActivityWeeks(daily, sessions, today) : null),
    [daily, sessions, today],
  );
  const volumes = useMemo(
    () => (sessions && exercises ? buildMuscleVolumes(sessions, exercises, today) : null),
    [sessions, exercises, today],
  );
  const trends = useMemo(
    () => (daily && sessions ? buildTrends(daily, sessions, unitSystem, timezone) : null),
    // `today` moves the eight weeks on at midnight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [daily, sessions, unitSystem, timezone, today],
  );

  /** Anything logged, so the week's numbers have something to say. */
  const hasUse =
    (daily?.some(hasDailyLog) ?? false) ||
    (sessions?.some(({ status }) => status !== "discarded") ?? false);
  const hasVolume = volumes !== null && [...volumes.values()].some((volume) => volume > 0);

  // Setup shows until it is done, hidden, or Home has enough of its own to show.
  // Without all of it loaded, a finished step could look open.
  const skipsSetup =
    Boolean(savedProfile?.setupHidden) ||
    failed.size > 0 ||
    Boolean(daily && sessions && isSettledIn(daily, sessions));
  const allSteps =
    !skipsSetup && savedProfile && programLoaded && daily && sessions && routines && budgets
      ? buildSetupSteps({
          daily,
          profile: savedProfile,
          hasProgram: program !== null,
          hasBudget: budgets.length > 0,
          hasRoutine: routines.length > 0,
        })
      : null;
  const setupSteps = allSteps?.some(({ isDone }) => !isDone) ? allSteps : null;
  const isDeciding = !skipsSetup && allSteps === null;

  const upcoming: Upcoming[] = [
    ...(trends ?? [])
      .filter(({ points }) => points.length < MIN_TREND_POINTS)
      .map(({ id, title, points }) => ({
        label: `${title} trend`,
        have: points.length,
        need: MIN_TREND_POINTS,
        unit: TREND_UNITS[id],
      })),
    ...(volumes && !hasVolume
      ? [{ label: "Volume by muscle", have: 0, need: 1, unit: "workout" }]
      : []),
    ...(setupSteps && daily
      ? [{ label: "Streak", have: countLoggedDays(daily), need: SETTLED_IN_DAYS, unit: "daily logs" }]
      : []),
    ...(prs?.length === 0 ? [{ label: "Recent PRs", have: 0, need: 1, unit: "record" }] : []),
  ];

  /** During setup the budget step already points to Finances. */
  const showsMoney = !setupSteps || (expenses?.length ?? 0) > 0;

  const weekCard =
    daily && sessions ? (
      <WeekCard
        daily={daily}
        sessions={sessions}
        program={program}
        programLoaded={programLoaded}
        profile={profile}
        today={today}
        activeDate={activeDate}
        timezone={timezone}
      />
    ) : null;

  return (
    <>
      {failed.size > 0 ? (
        <InlineError>Some of Home couldn&apos;t load. Reload the page to try again.</InlineError>
      ) : null}

      <div className="space-y-3">
        <div className={clsx("grid gap-3", (isDeciding || setupSteps || hasUse) && "xl:grid-cols-2")}>
          {isDeciding ? (
            <>
              <CardSkeleton />
              <CardSkeleton />
            </>
          ) : setupSteps ? (
            <>
              <SetupBlock uid={uid} steps={setupSteps} />
              <SetupCard steps={setupSteps.filter(({ id }) => id !== "priority")} />
            </>
          ) : (
            <>
              {streak ? (
                <StreakBlock
                  streak={streak}
                  isDayLogged={hasDailyLog(
                    daily?.find(({ localDate }) => localDate === activeDate),
                  )}
                />
              ) : (
                <Waiting stopped={failed.has("daily")} />
              )}
              {daily && sessions ? (
                hasUse ? weekCard : null
              ) : (
                <Waiting stopped={failed.has("daily") || failed.has("sessions")} />
              )}
            </>
          )}
        </div>

        <div
          className={clsx(
            "grid gap-3",
            showsMoney ? "md:grid-cols-2 xl:grid-cols-4" : "lg:grid-cols-3",
          )}
        >
          {todos ? (
            <TodoSummary
              uid={uid}
              today={activeDate}
              todos={todos}
              projects={projects}
              projectsFailed={failed.has("projects")}
            />
          ) : (
            <Waiting stopped={failed.has("todos")} />
          )}
          {projects && todos ? (
            <ProjectSummary projects={projects} todos={todos} />
          ) : (
            <Waiting stopped={failed.has("projects") || failed.has("todos")} />
          )}
          {routines ? (
            <RoutinesSummary
              uid={uid}
              routines={routines}
              timeBlocks={resolveTimeBlocks(profile)}
              today={activeDate}
            />
          ) : (
            <Waiting stopped={failed.has("routines")} />
          )}
          {!showsMoney ? null : expenses ? (
            <MoneySummary expenses={expenses} profile={profile} />
          ) : (
            <Waiting stopped={failed.has("expenses")} />
          )}
        </div>
      </div>

      <Trends
        trends={(trends ?? []).filter(({ points }) => points.length >= MIN_TREND_POINTS)}
      />

      {/* The cards share each row evenly, however many there are. */}
      <div className="flex flex-wrap gap-3 [&>*]:min-w-0 [&>*]:flex-[1_1_100%] md:[&>*]:flex-[1_1_18rem]">
        {setupSteps && hasUse ? weekCard : null}
        {activity && hasUse ? <ActivityCard weeks={activity} /> : null}
        {volumes && hasVolume ? (
          <VolumeByMuscle volumes={volumes} unitSystem={unitSystem} />
        ) : null}
        {prs && prs.length > 0 ? <RecentPRs prs={prs} unitSystem={unitSystem} /> : null}
        <StillToCome items={upcoming} />
      </div>
    </>
  );
}

/** Holds a card's place while it loads. A card that failed leaves no gap. */
function Waiting({ stopped }: { stopped: boolean }) {
  return stopped ? null : <CardSkeleton />;
}

const TREND_UNITS: Record<string, string> = {
  bodyweight: "weigh-ins",
  volume: "weeks",
  protein: "days",
  sleep: "nights",
};

function buildTrends(
  daily: readonly DailyDoc[],
  sessions: readonly SessionDoc[],
  unitSystem: UnitSystem,
  timezone: string,
): Trend[] {
  const window = getTrendsWindow(new Date(), timezone);
  const weightUnit = weightUnitLabel(unitSystem);
  const inDisplayUnit = (points: Trend["points"]) =>
    points.map((point) => ({ ...point, value: kgToDisplay(point.value, unitSystem) }));
  return [
    {
      id: "bodyweight",
      title: "Bodyweight",
      unit: weightUnit,
      digits: 1,
      summary: "change",
      points: inDisplayUnit(buildBodyweightSeries(daily, window)),
    },
    {
      id: "volume",
      title: "Volume",
      unit: weightUnit,
      digits: 0,
      summary: "weekly average",
      points: inDisplayUnit(buildWeeklyVolumeSeries(sessions, window)),
    },
    {
      id: "protein",
      title: "Protein",
      unit: "g",
      digits: 0,
      summary: "average",
      points: buildDailyAvgSeries(daily, "proteinG", window),
    },
    {
      id: "sleep",
      title: "Sleep",
      unit: "h",
      digits: 1,
      summary: "average",
      points: buildDailyAvgSeries(daily, "sleepHours", window),
    },
  ];
}

/**
 * The built-in exercises, with the user's own and edited ones on top. Loaded
 * once: only their muscle groups matter here.
 */
function useExercises(uid: string) {
  const [exercises, setExercises] = useState<ReadonlyMap<
    string,
    Pick<Exercise, "primaryMuscle">
  > | null>(null);
  useEffect(() => {
    let isCurrent = true;
    const builtIn = EXERCISE_MASTER.map(
      ({ id, primaryMuscle }) =>
        [id, { primaryMuscle: primaryMuscle as Exercise["primaryMuscle"] }] as const,
    );
    getDocs(exercisesPath(uid))
      .then((snap) => snap.docs.map((doc) => [doc.id, doc.data()] as const))
      // Without the user's own, the built-in ones still cover most sets.
      .catch(() => [])
      .then((own) => {
        if (isCurrent) setExercises(new Map([...builtIn, ...own]));
      });
    return () => {
      isCurrent = false;
    };
  }, [uid]);
  return exercises;
}
