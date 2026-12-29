"use client";

import { useMemo, useState } from "react";

import ActivityHistoryCard from "@/components/fitness/ActivityHistoryCard";
import FitnessHeader from "@/components/fitness/FitnessHeader";
import LogRunDialog from "@/components/fitness/LogRunDialog";
import { useSessions } from "@/components/fitness/useFitness";
import WeekBars from "@/components/fitness/WeekBars";
import WeekGoalBlock, { FirstLogBlock } from "@/components/fitness/WeekGoalBlock";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import type { RunType } from "@/lib/db/types";
import { countLabel, formatKm, formatPace } from "@/lib/fitness/format";
import {
  fitnessSummaryRows,
  fourWeekTrend,
  isCompleted,
  weekStart,
} from "@/lib/fitness/overview";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

const RUN_TYPES: { type: RunType; title: string; detail: string }[] = [
  { type: "easy", title: "Easy recovery", detail: "5 km at a low heart rate" },
  { type: "tempo", title: "5K tempo", detail: "5 km at a controlled, faster effort" },
  { type: "intervals", title: "Intervals", detail: "4 km of short, hard repeats" },
  { type: "long_run", title: "Long run", detail: "10 km at a steady pace" },
];

export default function RunningPage() {
  const { uid, profile } = useUserData();
  const { actualDate: today } = useActiveDay();
  const { rows, failed } = useSessions(uid);
  const [logging, setLogging] = useState(false);
  const [type, setType] = useState<RunType>("general");

  const data = useMemo(() => {
    if (!rows) return null;
    const runs = rows.filter(
      ({ session }) => session.activityType === "running" && isCompleted(session),
    );
    const counted = fitnessSummaryRows(
      runs.filter(({ session }) => session.healthKitStatus !== "deleted"),
    ).map(({ session }) => session);
    const monday = weekStart(today);
    const thisWeek = counted.filter(
      ({ localDate }) => localDate >= monday && localDate <= today,
    );
    const paces = counted.flatMap(({ paceMinPerKm }) => (paceMinPerKm ? [paceMinPerKm] : []));
    return {
      runs,
      count: counted.length,
      weekCount: thisWeek.length,
      weekKm:
        Math.round(thisWeek.reduce((sum, { distanceKm }) => sum + (distanceKm ?? 0), 0) * 10) / 10,
      longestKm: Math.max(0, ...counted.map(({ distanceKm }) => distanceKm ?? 0)),
      fastest: paces.length > 0 ? formatPace(Math.min(...paces)) : null,
      trend: fourWeekTrend(runs, today),
    };
  }, [rows, today]);

  const log = (next: RunType) => {
    setType(next);
    setLogging(true);
  };

  const typesCard = (
    <Card id="run-types" title="Log a type of run">
      <ul className="divide-y divide-white/10">
        {RUN_TYPES.map(({ type, title, detail }) => (
          <li key={type} className="flex min-h-14 items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 text-neutral-100">
              {title}
              <span className="block text-neutral-400">{detail}</span>
            </span>
            <button
              type="button"
              onClick={() => log(type)}
              aria-label={`Log ${title}`}
              className={CARD_BUTTON_CLASS}
            >
              Log
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );

  return (
    <section className="space-y-6">
      <FitnessHeader active="running" />
      {!data ? (
        <div role="status">
          <span className="sr-only">Loading your runs</span>
          <CardSkeleton />
        </div>
      ) : (
        <div className="space-y-3">
          {failed ? (
            <InlineError>Couldn&apos;t load your runs. Reload the page to try again.</InlineError>
          ) : null}
          {data.runs.length === 0 ? (
            <div className="grid gap-3 lg:grid-cols-2">
              <FirstLogBlock
                title="Log your first run"
                detail="Your weekly distance, pace and longest run build up from here."
                action="Log run"
                onLog={() => log("general")}
              />
              {typesCard}
            </div>
          ) : (
            <>
              <div className="grid gap-3 lg:grid-cols-2">
                <WeekGoalBlock
                  title="Distance this week"
                  value={data.weekKm}
                  unit="km"
                  goal={profile?.fitnessGoals?.runningKm}
                  note={
                    data.weekCount > 0
                      ? `From ${countLabel(data.weekCount, "run")}`
                      : "No runs yet this week"
                  }
                  action="Log run"
                  onLog={() => log("general")}
                />
                <Card id="run-records" title="All your runs">
                  <dl className="divide-y divide-white/10 text-sm">
                    {[
                      { label: "Fastest pace", value: data.fastest },
                      {
                        label: "Longest run",
                        value: data.longestKm > 0 ? formatKm(data.longestKm) : null,
                      },
                      { label: "Runs", value: data.count.toLocaleString() },
                    ].map(({ label, value }) =>
                      value ? (
                        <div key={label} className="flex justify-between gap-3 py-3">
                          <dt className="text-neutral-100">{label}</dt>
                          <dd className="tabular-nums text-neutral-100">{value}</dd>
                        </div>
                      ) : null,
                    )}
                  </dl>
                </Card>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                <Card id="run-weeks" title="Distance over four weeks">
                  {data.trend.some(({ runningKm }) => runningKm > 0) ? (
                    <>
                      <WeekBars
                        weeks={data.trend.map(({ start, runningKm }) => ({
                          start,
                          value: runningKm,
                        }))}
                        label={formatKm}
                      />
                      <p className="mt-3 text-sm text-neutral-400">Kilometres each week.</p>
                    </>
                  ) : (
                    <p className="text-sm text-neutral-400">No distance logged in four weeks.</p>
                  )}
                </Card>
                {typesCard}
              </div>
              <ActivityHistoryCard title="Recent runs" rows={data.runs} today={today} />
            </>
          )}
        </div>
      )}
      <LogRunDialog open={logging} onOpenChange={setLogging} initialType={type} />
    </section>
  );
}
