"use client";

import { useMemo, useState } from "react";

import ActivityHistoryCard from "@/components/fitness/ActivityHistoryCard";
import FitnessHeader from "@/components/fitness/FitnessHeader";
import LogSportDialog, { SPORTS } from "@/components/fitness/LogSportDialog";
import { useSessions } from "@/components/fitness/useFitness";
import WeekGoalBlock, { FirstLogBlock } from "@/components/fitness/WeekGoalBlock";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { countLabel } from "@/lib/fitness/format";
import { fitnessSummaryRows, isCompleted, weekStart } from "@/lib/fitness/overview";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export default function SportsPage() {
  const { uid, profile } = useUserData();
  const { actualDate: today } = useActiveDay();
  const { rows, failed } = useSessions(uid);
  const [logging, setLogging] = useState(false);
  const [sport, setSport] = useState(SPORTS[0]);

  const data = useMemo(() => {
    if (!rows) return null;
    const games = rows.filter(
      ({ session }) => session.activityType === "sports" && isCompleted(session),
    );
    const counted = fitnessSummaryRows(games)
      .map(({ session }) => session)
      .filter(({ healthKitStatus }) => healthKitStatus !== "deleted");
    const minutesOf = (sessions: typeof counted) =>
      sessions.reduce((sum, { durationMin }) => sum + (durationMin ?? 0), 0);
    const monday = weekStart(today);
    const thisWeek = counted.filter(
      ({ localDate }) => localDate >= monday && localDate <= today,
    );
    const matches = counted.filter(({ gameType }) => gameType === "match");
    const ended = (outcome: string) =>
      matches.filter(({ matchOutcome }) => matchOutcome === outcome).length;

    const bySport = new Map<string, typeof counted>();
    for (const session of counted) {
      const name = session.sportName ?? session.name;
      bySport.set(name, [...(bySport.get(name) ?? []), session]);
    }
    return {
      games,
      weekCount: thisWeek.length,
      weekMinutes: minutesOf(thisWeek),
      totalMinutes: minutesOf(counted),
      matches: matches.length,
      wins: ended("win"),
      losses: ended("loss"),
      draws: ended("draw"),
      sports: [...bySport]
        .map(([name, sessions]) => ({
          name,
          count: sessions.length,
          minutes: minutesOf(sessions),
        }))
        .sort((a, b) => b.minutes - a.minutes)
        .slice(0, 5),
    };
  }, [rows, today]);

  const log = (next: string) => {
    setSport(next);
    setLogging(true);
  };

  const quickLogCard = (
    <Card id="quick-log" title="Quick log">
      <div className="mt-1 flex flex-wrap gap-2">
        {SPORTS.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => log(name)}
            aria-label={`Log ${name}`}
            className={CARD_BUTTON_CLASS}
          >
            {name}
          </button>
        ))}
      </div>
    </Card>
  );

  return (
    <section className="space-y-6">
      <FitnessHeader active="sports" />
      {!data ? (
        <div role="status">
          <span className="sr-only">Loading your sports</span>
          <CardSkeleton />
        </div>
      ) : (
        <div className="space-y-3">
          {failed ? (
            <InlineError>Couldn&apos;t load your sports. Reload the page to try again.</InlineError>
          ) : null}
          {data.games.length === 0 ? (
            <div className="grid gap-3 lg:grid-cols-2">
              <FirstLogBlock
                title="Log your first game"
                detail="Your weekly time, results and time by sport build up from here."
                action="Log sport"
                onLog={() => log(SPORTS[0])}
              />
              {quickLogCard}
            </div>
          ) : (
            <>
              <div className="grid gap-3 lg:grid-cols-2">
                <WeekGoalBlock
                  title="Sports time this week"
                  value={data.weekMinutes}
                  unit="min"
                  goal={profile?.fitnessGoals?.sportsMinutes}
                  note={
                    data.weekCount > 0
                      ? `From ${countLabel(data.weekCount, "session")}`
                      : "Nothing yet this week"
                  }
                  action="Log sport"
                  onLog={() => log(SPORTS[0])}
                />
                {quickLogCard}
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                <Card id="sport-time" title="Time by sport">
                  <div className="mt-2 space-y-4">
                    {data.sports.map(({ name, count, minutes }) => (
                      <MeterRow
                        key={name}
                        label={name}
                        value={`${minutes.toLocaleString()} min, ${countLabel(count, "session")}`}
                        share={minutes / Math.max(1, data.sports[0].minutes)}
                      />
                    ))}
                  </div>
                </Card>
                <Card id="sport-records" title="All your sports">
                  <dl className="divide-y divide-white/10 text-sm">
                    {[
                      { label: "Total time", value: `${data.totalMinutes.toLocaleString()} min` },
                      ...(data.matches > 0
                        ? [
                            { label: "Matches", value: data.matches.toLocaleString() },
                            {
                              label: "Record",
                              value: `${countLabel(data.wins, "win")}, ${countLabel(data.losses, "loss", "losses")}, ${countLabel(data.draws, "draw")}`,
                            },
                          ]
                        : []),
                    ].map(({ label, value }) => (
                      <div key={label} className="flex justify-between gap-3 py-3">
                        <dt className="text-neutral-100">{label}</dt>
                        <dd className="text-right tabular-nums text-neutral-100">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
              </div>
              <ActivityHistoryCard title="Recent games" rows={data.games} today={today} />
            </>
          )}
        </div>
      )}
      <LogSportDialog open={logging} onOpenChange={setLogging} initialSport={sport} />
    </section>
  );
}
