import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import Card from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import {
  buildConsistency,
  buildWeightPace,
  countPlannedSessions,
} from "@/lib/dashboard/home";
import {
  avgBodyweightKg,
  avgDailyField,
  countWorkoutsDone,
  getWeekWindow,
  weightDeltaKg,
} from "@/lib/dashboard/weekly";
import type { DailyDoc, LocalDate, Profile, ProgramDoc, SessionDoc } from "@/lib/db/types";
import { dowOfIso } from "@/lib/routines/helpers";
import { findDoneWorkout } from "@/lib/workout/doneWorkout";
import { getTodayScheduled } from "@/lib/workout/scheduling";
import { kgToDisplay, weightUnitLabel } from "@/lib/workout/units";

/** "up 6 g", "down 0.2 h", or "same" when rounding leaves no change. */
function changeLabel(change: number | null, digits: number, unit: string) {
  if (change === null) return null;
  const size = Math.abs(change).toFixed(digits);
  if (Number(size) === 0) return "same";
  return `${change > 0 ? "up" : "down"} ${size} ${unit}`;
}

/** "+0.23 kg a week" */
function paceText(perWeek: number, unit: string): string {
  return `${perWeek > 0 ? "+" : ""}${perWeek.toFixed(2)} ${unit} a week`;
}

/** The week's averages against last week, and what is planned for today. */
export default function WeekCard({
  daily,
  sessions,
  program,
  programLoaded,
  profile,
  today,
  activeDate,
  timezone,
}: {
  daily: readonly DailyDoc[];
  sessions: readonly SessionDoc[];
  program: ProgramDoc | null;
  programLoaded: boolean;
  profile: Profile;
  today: LocalDate;
  activeDate: LocalDate;
  timezone: string;
}) {
  const week = getWeekWindow(new Date(), timezone);
  const { unitSystem, proteinTargetG, weeklyGainLb } = profile;
  const unit = weightUnitLabel(unitSystem);

  const workouts = countWorkoutsDone(sessions, week.startLocalDate, week.endLocalDate);
  const planned = countPlannedSessions(program);
  const left = planned === null ? 0 : planned - workouts;

  const average = (field: "proteinG" | "sleepHours") => {
    const now = avgDailyField(daily, field, week.startLocalDate, week.endLocalDate);
    const before = avgDailyField(daily, field, week.prevStartLocalDate, week.prevEndLocalDate);
    return { now, change: now === null || before === null ? null : now - before };
  };
  const protein = average("proteinG");
  const sleep = average("sleepHours");
  const weightKg = avgBodyweightKg(daily, week.startLocalDate, week.endLocalDate);
  const weightChangeKg = weightDeltaKg(daily, week);

  const scheduled = getTodayScheduled(program, dowOfIso(activeDate));
  const doneWorkout =
    scheduled.kind === "session"
      ? findDoneWorkout(
          sessions.map((data, index) => ({ id: String(index), data })),
          activeDate,
          scheduled.session.id,
        )
      : null;
  const pace = buildWeightPace(daily, today, weeklyGainLb, unitSystem);
  const consistency = buildConsistency(daily, today, proteinTargetG);
  const hasConsistency = consistency.proteinLogged > 0 || consistency.sleepLogged > 0;

  const stats: StatProps[] = [];
  if (planned !== null || workouts > 0) {
    stats.push({
      label: "Workouts",
      detail: planned === null ? "This week" : `${planned} planned`,
      value: `${workouts} done`,
      change: left > 0 ? `${left} left` : null,
    });
  }
  if (protein.now !== null) {
    stats.push({
      label: "Protein",
      detail: "Daily average",
      value: `${protein.now.toFixed(0)} g`,
      change: changeLabel(protein.change, 0, "g"),
    });
  }
  if (sleep.now !== null) {
    stats.push({
      label: "Sleep",
      detail: "Daily average",
      value: `${sleep.now.toFixed(1)} h`,
      change: changeLabel(sleep.change, 1, "h"),
    });
  }
  if (weightKg !== null) {
    stats.push({
      label: "Bodyweight",
      detail: "Weekly average",
      value: `${kgToDisplay(weightKg, unitSystem).toFixed(1)} ${unit}`,
      change: changeLabel(
        weightChangeKg === null ? null : kgToDisplay(weightChangeKg, unitSystem),
        1,
        unit,
      ),
    });
  }
  const hasComparison = [protein.change, sleep.change, weightChangeKg].some(
    (change) => change !== null,
  );

  return (
    <Card
      id="this-week"
      title="This week"
      action={hasComparison ? <CardNote>Compared with last week</CardNote> : null}
    >
      <Link
        href="/workout"
        className="-mx-2 flex min-h-11 items-center gap-2 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="flex-1 text-neutral-100">Today&apos;s workout</span>
        <span className="line-clamp-2 min-w-0 break-words text-right text-neutral-400">
          {!programLoaded
            ? null
            : scheduled.kind === "session"
              ? doneWorkout
                ? `${doneWorkout.name}, done`
                : scheduled.session.name
              : planned === null
                ? "Nothing planned"
                : "Rest day"}
        </span>
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
      </Link>

      {stats.length > 0 ? (
        <dl className="grid sm:grid-cols-2 sm:gap-x-8">
          {stats.map((stat) => (
            <Stat key={stat.label} {...stat} />
          ))}
        </dl>
      ) : (
        <p className="border-t border-white/10 py-3 text-sm text-neutral-400">
          This week&apos;s averages appear after your next daily log.
        </p>
      )}

      {pace ? (
        <div className="border-t border-white/10 py-3 text-sm">
          <p className="flex flex-wrap justify-between gap-x-4 text-neutral-100">
            Bodyweight goal <span>{pace.label}</span>
          </p>
          <p className="text-neutral-400">
            {paceText(pace.actual, unit)}, goal {paceText(pace.target, unit)}
          </p>
        </div>
      ) : null}

      {hasConsistency ? (
        <div className="border-t border-white/10 pt-3">
          <h3 className="text-sm font-medium text-neutral-400">
            Last {consistency.days} days
          </h3>
          <div className="mt-2 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            <MeterRow
              label="Protein logged"
              value={`${consistency.proteinLogged} days`}
              share={consistency.proteinLogged / consistency.days}
            />
            {consistency.proteinTargetHit === null ? null : (
              <MeterRow
                label="Protein target met"
                value={`${consistency.proteinTargetHit} days`}
                share={consistency.proteinTargetHit / consistency.days}
              />
            )}
            <MeterRow
              label="Slept 7 hours or more"
              value={`${consistency.sleptEnough} days`}
              share={consistency.sleptEnough / consistency.days}
            />
          </div>
          {consistency.proteinTargetHit === null ? (
            <Link
              href="/settings#targets"
              className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
            >
              Set a protein target
            </Link>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

/** Quiet text in a card's title row. */
export function CardNote({ children }: { children: ReactNode }) {
  return <span className="text-right text-sm text-neutral-400">{children}</span>;
}

interface StatProps {
  label: string;
  detail: string;
  value: string;
  change: string | null;
}

function Stat({ label, detail, value, change }: StatProps) {
  return (
    <div className="flex justify-between gap-3 border-t border-white/10 py-2.5 text-sm">
      <dt className="text-neutral-100">
        {label}
        <span className="block text-neutral-400">{detail}</span>
      </dt>
      <dd className="text-right tabular-nums text-neutral-100">
        {value}
        {change ? <span className="block text-neutral-400">{change}</span> : null}
      </dd>
    </div>
  );
}
