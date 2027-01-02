"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { shiftLocalDate } from "@/components/checkin/DatePicker";
import ActivityList from "@/components/fitness/ActivityList";
import FitnessHeader from "@/components/fitness/FitnessHeader";
import LogRunDialog from "@/components/fitness/LogRunDialog";
import LogSportDialog from "@/components/fitness/LogSportDialog";
import ProgramCards, { useChooseProgram } from "@/components/fitness/ProgramCards";
import { LogNowCard, TodayCard, WatchCard } from "@/components/fitness/TodayCards";
import {
  useHealthMetrics,
  useSessions,
  useStartWorkout,
  useUnfinishedWorkout,
} from "@/components/fitness/useFitness";
import WeekBars from "@/components/fitness/WeekBars";
import WeekStripCard from "@/components/fitness/WeekStripCard";
import WeekTotalsCard from "@/components/fitness/WeekTotalsCard";
import { NextWorkout, UnfinishedWorkoutBlock } from "@/components/fitness/WorkoutBlock";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { countLabel } from "@/lib/fitness/format";
import {
  completedRows,
  fourWeekTrend,
  weekDays,
  weekStart,
  weekTotals,
} from "@/lib/fitness/overview";
import { getNextWorkout } from "@/lib/workout/nextWorkout";

const RECENT_SHOWN = 10;

/**
 * `/fitness`: the next workout, today, and the week.
 * `?week=YYYY-MM-DD` opens the week that holds that day.
 */
export default function FitnessPage() {
  const router = useRouter();
  const weekParam = useSearchParams().get("week") ?? "";
  const { uid, profile, program, programLoaded } = useUserData();
  const { actualDate: today } = useActiveDay();
  const { rows, failed } = useSessions(uid);
  const unfinished = useUnfinishedWorkout(uid);
  const health = useHealthMetrics(uid, today);
  const { start, starting, error } = useStartWorkout(uid);
  const firstProgram = useChooseProgram(uid, program, "next-workout-heading");
  const [logging, setLogging] = useState<"run" | "sport" | null>(null);

  const thisWeek = weekStart(today);
  const monday = /^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? weekStart(weekParam) : thisWeek;

  const data = useMemo(() => {
    if (!rows || !programLoaded) return null;
    return {
      next: getNextWorkout(
        program,
        rows.map(({ session }) => session),
      ).next,
      days: weekDays(rows, monday, program),
      totals: weekTotals(rows, monday),
      trend: fourWeekTrend(rows, monday),
      completed: completedRows(rows),
      hasWatch: rows.some(
        ({ session }) => session.source === "apple_health" || session.linkedHealthKitWorkoutUUID,
      ),
    };
  }, [rows, programLoaded, program, monday]);

  const moveWeek = (weeks: number) => {
    const next = shiftLocalDate(monday, weeks * 7);
    router.replace(next === thisWeek ? "/fitness" : `/fitness?week=${next}`, { scroll: false });
  };

  const hasActivity = data !== null && data.completed.length > 0;
  const logRun = () => setLogging("run");
  const logSport = () => setLogging("sport");

  return (
    <section className="space-y-6">
      <FitnessHeader active="overview" />
      {!uid || !data || !health.loaded ? (
        <div role="status">
          <span className="sr-only">Loading Fitness</span>
          <div className="grid gap-3 lg:grid-cols-2">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {failed ? (
            <InlineError>
              Couldn&apos;t load your activity. Reload the page to try again.
            </InlineError>
          ) : null}
          {unfinished ? <UnfinishedWorkoutBlock uid={uid} row={unfinished} /> : null}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)]">
            <NextWorkout
              program={program}
              next={data.next}
              programsBelow={!program}
              quiet={unfinished !== null}
              starting={starting}
              error={error}
              onStart={(kind) =>
                void start(today, kind === "planned" && data.next ? data.next : undefined)
              }
            />
            {health.metrics || health.failed || data.hasWatch ? (
              <TodayCard
                metrics={health.metrics}
                failed={health.failed}
                onLogRun={logRun}
                onLogSport={logSport}
              />
            ) : (
              <LogNowCard onLogRun={logRun} onLogSport={logSport} />
            )}
          </div>
          {program ? null : (
            <ProgramCards
              saving={firstProgram.saving}
              failed={firstProgram.failed}
              onChoose={(template) => void firstProgram.choose(template)}
            />
          )}
          {hasActivity || program ? (
            <WeekStripCard
              key={monday}
              uid={uid}
              days={data.days}
              today={today}
              isThisWeek={monday === thisWeek}
              starting={starting}
              onMove={moveWeek}
              onStart={(date, planned) => void start(date, planned)}
            />
          ) : null}
          <div className="grid items-start gap-3 lg:grid-cols-2">
            <div className="space-y-3">
              <WeekTotalsCard uid={uid} totals={data.totals} goals={profile?.fitnessGoals} />
              {hasActivity ? <FourWeeksCard trend={data.trend} /> : null}
            </div>
            <div className="space-y-3">
              {hasActivity ? (
                <Card id="recent" title="Recent activity">
                  <ActivityList
                    rows={data.completed.slice(0, RECENT_SHOWN)}
                    today={today}
                    showKind
                  />
                </Card>
              ) : null}
              {health.metrics || data.hasWatch ? null : <WatchCard />}
            </div>
          </div>
        </div>
      )}
      <LogRunDialog open={logging === "run"} onOpenChange={() => setLogging(null)} />
      <LogSportDialog open={logging === "sport"} onOpenChange={() => setLogging(null)} />
    </section>
  );
}

function FourWeeksCard({ trend }: { trend: ReturnType<typeof fourWeekTrend> }) {
  const total = (key: "strength" | "running" | "walking" | "sports") =>
    trend.reduce((sum, week) => sum + week[key], 0);
  const kinds = [
    { label: "Strength", count: total("strength"), unit: "session" },
    { label: "Runs", count: total("running"), unit: "run" },
    { label: "Walks", count: total("walking"), unit: "walk" },
    { label: "Sports", count: total("sports"), unit: "session" },
  ].filter(({ count }) => count > 0);

  return (
    <Card id="four-weeks" title="Sessions over four weeks">
      {kinds.length === 0 ? (
        <p className="text-sm text-neutral-400">Nothing logged in these four weeks.</p>
      ) : (
        <>
          <WeekBars
            weeks={trend.map(({ start, sessions }) => ({ start, value: sessions }))}
            label={(value) => countLabel(value, "session")}
          />
          <dl className="mt-4 divide-y divide-white/10 border-t border-white/10 text-sm">
            {kinds.map(({ label, count, unit }) => (
              <div key={label} className="flex justify-between gap-3 py-2.5">
                <dt className="text-neutral-100">{label}</dt>
                <dd className="tabular-nums text-neutral-400">{countLabel(count, unit)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Card>
  );
}
