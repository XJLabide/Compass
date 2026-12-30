"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { onSnapshot, query, where } from "firebase/firestore";
import { Check, Circle } from "lucide-react";

import {
  backfillMinDate,
  isWithinBackfillWindow,
  shiftLocalDate,
} from "@/components/checkin/DatePicker";
import ActivityList from "@/components/fitness/ActivityList";
import PastDaysButton from "@/components/today/PastDaysButton";
import BackLink from "@/components/ui/BackLink";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, CardSkeleton, InlineError } from "@/components/ui/Card";
import CardColumns from "@/components/ui/CardColumns";
import FactList, { facts } from "@/components/ui/FactList";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { dailyPath, sessionsPath } from "@/lib/db/paths";
import type { DailyDoc, LocalDate, PriorityOutcome } from "@/lib/db/types";
import { completedRows, type FitnessSessionRow } from "@/lib/fitness/overview";
import { longDate } from "@/lib/today/dates";
import { QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { kgToDisplay, weightUnitLabel } from "@/lib/workout/units";

const ML_PER_FL_OZ = 29.5735;

const OUTCOME_LABELS: Record<PriorityOutcome, string> = {
  done: "Done",
  partly_done: "Partly done",
  not_done: "Not done",
  not_relevant: "Not relevant any more",
};

/** What was saved for one date. `undefined` is still loading. */
interface Day {
  date: LocalDate;
  daily?: DailyDoc | null;
  activities?: FitnessSessionRow[];
}

/** `/history/[date]`: everything saved on one day, to read. */
export default function PastDayPage() {
  const { date } = useParams<{ date: string }>();
  const router = useRouter();
  const { uid, profile, profileLoaded } = useUserData();
  const { activeDate: today } = useActiveDay();
  const [day, setDay] = useState<Day>({ date });
  const [failed, setFailed] = useState(false);
  const isValid = shiftLocalDate(date, 0) === date && date <= today;

  useEffect(() => {
    if (!uid || !isValid) return;
    setFailed(false);
    const update = (change: Partial<Day>) =>
      setDay((current) => ({ ...(current.date === date ? current : {}), ...change, date }));
    const fail = (cause: Error) => {
      console.error("Loading the day failed", cause);
      setFailed(true);
    };
    const stopDaily = onSnapshot(
      dailyPath(uid, date),
      (snap) => update({ daily: snap.data() ?? null }),
      fail,
    );
    const stopActivities = onSnapshot(
      query(sessionsPath(uid), where("localDate", "==", date)),
      (snap) =>
        update({
          activities: completedRows(snap.docs.map((doc) => ({ id: doc.id, session: doc.data() }))),
        }),
      fail,
    );
    return () => {
      stopDaily();
      stopActivities();
    };
  }, [uid, date, isValid]);

  const open = (next: LocalDate) => router.replace(`/history/${next}`);
  const header = (
    <header className="flex min-h-11 items-center gap-3">
      <BackLink href="/check-in" label="Back to Daily log" />
      <h1 className="min-w-0 flex-1 text-[28px] font-semibold leading-tight tracking-tight text-white">
        Past day
      </h1>
      <PastDaysButton
        date={isValid ? date : today}
        today={today}
        onPick={open}
        onPickOlder={open}
      />
    </header>
  );

  if (!isValid) {
    return (
      <div className="space-y-3">
        {header}
        <p className="text-sm text-neutral-400">
          There is no day to show here. Pick one with the calendar button.
        </p>
      </div>
    );
  }

  const { daily, activities } = day.date === date ? day : { daily: undefined, activities: undefined };
  // Weights wait for the profile, which says whether they are in kg or lb.
  const isLoading = !failed && (daily === undefined || activities === undefined || !profileLoaded);
  const unitSystem = profile?.unitSystem ?? "metric";
  const grams = (value: number | undefined) =>
    value !== undefined ? `${Math.round(value).toLocaleString()} g` : null;
  const outOfFive = (value: number | undefined) => (value !== undefined ? `${value} of 5` : null);

  const body = facts([
    [
      "Bodyweight",
      daily?.bodyweightKg !== undefined
        ? `${kgToDisplay(daily.bodyweightKg, unitSystem).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${weightUnitLabel(unitSystem)}`
        : null,
    ],
    ["Sleep", daily?.sleepHours !== undefined ? `${daily.sleepHours} hours` : null],
    ["Sleep quality", outOfFive(daily?.sleepQuality)],
    ["Mood", outOfFive(daily?.mood)],
    [
      "Water",
      daily?.waterMl !== undefined
        ? unitSystem === "imperial"
          ? `${Math.round(daily.waterMl / ML_PER_FL_OZ).toLocaleString()} fl oz`
          : `${daily.waterMl.toLocaleString()} ml`
        : null,
    ],
    ["Steps", daily?.steps !== undefined ? daily.steps.toLocaleString() : null],
  ]);
  const food = facts([
    [
      "Calories",
      daily?.calories !== undefined ? `${Math.round(daily.calories).toLocaleString()} kcal` : null,
    ],
    ["Protein", grams(daily?.proteinG)],
    ["Carbs", grams(daily?.carbsG)],
    ["Fat", grams(daily?.fatG)],
  ]);
  const hasMeals = (daily?.loggedMeals?.length ?? 0) > 0;
  const priorities = daily?.priorities ?? [];
  const writing = facts([
    ["Note", daily?.note?.trim()],
    ["What went well", daily?.wins?.trim()],
    ["What was hard", daily?.struggles?.trim()],
    ["Plan for the next day", daily?.planTomorrow?.trim()],
  ]);
  const saved = [
    body.length > 0 ? "daily log" : null,
    food.length > 0 || hasMeals ? "food" : null,
    activities?.length ? "activity" : null,
    priorities.length > 0 ? "priorities" : null,
    writing.length > 0 ? "notes" : null,
  ].filter((part): part is string => part !== null);
  const savedText = saved.join(", ");

  return (
    <div className="space-y-3">
      {header}
      <Block labelledBy="day-heading">
        <h2 id="day-heading" className={BLOCK_STATEMENT_CLASS}>
          {longDate(date)}
          {date.slice(0, 4) !== today.slice(0, 4) ? `, ${date.slice(0, 4)}` : null}
        </h2>
        <p className="mt-1.5 text-[#c1d2da]">
          {isLoading
            ? "Loading..."
            : failed
              ? "Some of this day may be missing."
              : saved.length > 0
                ? savedText.charAt(0).toUpperCase() + savedText.slice(1)
                : "Nothing was saved on this day."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => open(shiftLocalDate(date, -1))}
            className={QUIET_BUTTON_CLASS}
          >
            Day before
          </button>
          {date < today ? (
            <button
              type="button"
              onClick={() => open(shiftLocalDate(date, 1))}
              className={QUIET_BUTTON_CLASS}
            >
              Day after
            </button>
          ) : null}
          {isWithinBackfillWindow(date, today, backfillMinDate(today)) ? (
            <Link
              href={date === today ? "/check-in" : `/check-in?date=${date}`}
              className={QUIET_BUTTON_CLASS}
            >
              Edit daily log
            </Link>
          ) : null}
        </div>
      </Block>
      {failed ? (
        <InlineError>Couldn&apos;t load all of this day. Reload the page to try again.</InlineError>
      ) : null}

      {isLoading ? (
        <CardSkeleton />
      ) : (
        <CardColumns>
          {body.length > 0 ? (
            <Card id="day-log" title="Daily log">
              <FactList items={body} />
            </Card>
          ) : null}
          {food.length > 0 || hasMeals ? (
            <Card id="day-food" title="Food">
              <FactList items={food} />
              {hasMeals ? (
                <Link href={`/nutrition?date=${date}`} className={`${CARD_LINK_CLASS} mt-1`}>
                  See the meals
                </Link>
              ) : null}
            </Card>
          ) : null}
          {activities?.length ? (
            <Card id="day-activity" title="Activity">
              <ActivityList rows={activities} today={today} showKind />
            </Card>
          ) : null}
          {priorities.length > 0 ? (
            <Card id="day-priorities" title="Priorities">
              <ul className="divide-y divide-white/10">
                {priorities.map(({ id, title, outcome }) => {
                  const isDone = outcome === "done";
                  const Icon = isDone ? Check : Circle;
                  return (
                    <li key={id} className="flex min-h-11 items-center gap-3 py-2">
                      <Icon
                        aria-hidden="true"
                        className={`h-4 w-4 shrink-0 ${isDone ? "text-emerald-300" : "text-neutral-400"}`}
                      />
                      <span className="min-w-0 flex-1 break-words text-neutral-100">{title}</span>
                      <span className="shrink-0 text-sm text-neutral-400">
                        {OUTCOME_LABELS[outcome ?? "not_done"]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}
          {writing.map(({ label, value }) => (
            <Card key={label} id={`day-${label.replace(/\s/g, "-")}`} title={label}>
              <p className="whitespace-pre-wrap break-words text-neutral-200">{value}</p>
            </Card>
          ))}
        </CardColumns>
      )}
    </div>
  );
}
