"use client";

import Link from "next/link";
import { getDocs, orderBy, query, where } from "firebase/firestore";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import Block from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, CardSkeleton, InlineError } from "@/components/ui/Card";
import { FIELD_CLASS } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { dailyCollectionPath } from "@/lib/db/paths";
import type { LoggedMealItem } from "@/lib/db/types";
import { macroLine, MEALS, sumFood, wholeNumber } from "@/lib/nutrition/meals";
import { longDate } from "@/lib/today/dates";
import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** `month` is `YYYY-MM`. */
function shiftMonth(month: string, amount: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + amount, 1)).toISOString().slice(0, 7);
}

function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));
}

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

interface FoodDay {
  date: string;
  items: LoggedMealItem[];
  calories: number;
  proteinG: number;
}

export default function FoodHistoryPage() {
  const { actualDate } = useActiveDay();
  const currentMonth = actualDate.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const { days, failed, retry } = useFoodMonth(month);

  return (
    <section className="space-y-6">
      <PageHeader
        title="Food history"
        note={
          <Link href="/nutrition" className={CARD_LINK_CLASS}>
            Back to Nutrition
          </Link>
        }
      />
      <div className="space-y-3">
        <div className={days?.length === 0 ? undefined : "grid gap-3 lg:grid-cols-2"}>
          <Block labelledBy="month-heading">
            <div className="-mt-2 flex min-h-11 items-center justify-between gap-2">
              <h2 id="month-heading" aria-live="polite" className="text-base font-semibold">
                {monthLabel(month)}
              </h2>
              <div className="-mr-2 flex">
                <MonthButton
                  label="Previous month"
                  Icon={ChevronLeft}
                  onClick={() => setMonth(shiftMonth(month, -1))}
                />
                <MonthButton
                  label="Next month"
                  Icon={ChevronRight}
                  disabled={month >= currentMonth}
                  onClick={() => setMonth(shiftMonth(month, 1))}
                />
              </div>
            </div>
            <MonthSummary days={days} failed={failed} />
          </Block>
          {days?.length ? <AverageCard days={days} /> : null}
        </div>
        {failed ? (
          <div>
            <InlineError>Couldn&apos;t load this month.</InlineError>
            <button type="button" onClick={retry} className={`${SOLID_BUTTON_CLASS} mt-3`}>
              Try again
            </button>
          </div>
        ) : !days ? (
          <div role="status">
            <span className="sr-only">Loading food history</span>
            <CardSkeleton />
          </div>
        ) : days.length > 0 ? (
          <MonthDetails key={month} month={month} days={days} />
        ) : null}
      </div>
    </section>
  );
}

function useFoodMonth(month: string) {
  const { uid } = useUserData();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ days: FoodDay[] | null; failed: boolean }>({
    days: null,
    failed: false,
  });

  useEffect(() => {
    if (!uid) return;
    let isCurrent = true;
    setResult({ days: null, failed: false });
    getDocs(
      query(
        dailyCollectionPath(uid),
        where("localDate", ">=", `${month}-01`),
        where("localDate", "<", `${shiftMonth(month, 1)}-01`),
        orderBy("localDate", "desc"),
      ),
    ).then(
      (snapshot) => {
        if (!isCurrent) return;
        const days = snapshot.docs.flatMap((entry) => {
          const { localDate, loggedMeals: items = [] } = entry.data();
          if (items.length === 0) return [];
          const { calories, proteinG } = sumFood(items);
          return [{ date: localDate, items, calories, proteinG }];
        });
        setResult({ days, failed: false });
      },
      () => {
        if (isCurrent) setResult({ days: null, failed: true });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [uid, month, attempt]);

  return { ...result, retry: () => setAttempt((count) => count + 1) };
}

function MonthButton({
  label,
  Icon,
  disabled,
  onClick,
}: {
  label: string;
  Icon: typeof ChevronLeft;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30"
    >
      <Icon aria-hidden="true" className="h-5 w-5" />
    </button>
  );
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function MonthSummary({ days, failed }: { days: FoodDay[] | null; failed: boolean }) {
  // Holds its place while a month loads, so the arrows do not move.
  if (!days) {
    return (
      <div className="min-h-24">
        {failed ? null : <p className="mt-2 text-sm text-[#c1d2da]">Loading</p>}
      </div>
    );
  }
  if (days.length === 0) {
    return (
      <div className="min-h-24">
        <p className="mt-2 text-2xl font-semibold tracking-tight">No food logged this month</p>
        <p className="mt-2 text-sm text-[#c1d2da]">Try an earlier month.</p>
      </div>
    );
  }
  const entries = days.reduce((sum, { items }) => sum + items.length, 0);
  return (
    <div className="min-h-24">
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <strong className="text-[56px] font-semibold leading-none tracking-[-0.045em] tabular-nums">
          {days.length}
        </strong>
        <span className="text-lg font-medium">
          {days.length === 1 ? "day" : "days"} with food logged
        </span>
      </p>
      <p className="mt-3 text-sm text-[#c1d2da]">{plural(entries, "entry", "entries")}</p>
    </div>
  );
}

function AverageCard({ days }: { days: FoodDay[] }) {
  return (
    <Card id="average" title="Average day">
      <dl className="mt-1 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-sm text-neutral-400">Calories</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {wholeNumber(average(days.map(({ calories }) => calories)))}{" "}
            <span className="text-sm font-normal text-neutral-400">kcal</span>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-neutral-400">Protein</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {wholeNumber(average(days.map(({ proteinG }) => proteinG)))}{" "}
            <span className="text-sm font-normal text-neutral-400">g</span>
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-sm text-neutral-400">
        Counts only days with food logged.
      </p>
    </Card>
  );
}

function MonthDetails({ month, days }: { month: string; days: FoodDay[] }) {
  return (
    <>
      <div className="grid gap-3 lg:grid-cols-2">
        <WeeksCard month={month} days={days} />
        <PatternsCard days={days} />
      </div>
      <DaysSection days={days} />
    </>
  );
}

function WeeksCard({ month, days }: { month: string; days: FoodDay[] }) {
  const daysInMonth = Number(
    new Date(Date.parse(`${shiftMonth(month, 1)}-01T00:00:00Z`) - 1).toISOString().slice(8, 10),
  );
  const weeks = Array.from({ length: Math.ceil(daysInMonth / 7) }, (_, index) => {
    const inWeek = days.filter(
      ({ date }) => Math.floor((Number(date.slice(-2)) - 1) / 7) === index,
    );
    const first = index * 7 + 1;
    const last = Math.min(first + 6, daysInMonth);
    return {
      label: first === last ? String(first) : `${first}–${last}`,
      count: inWeek.length,
      calories: inWeek.length ? average(inWeek.map(({ calories }) => calories)) : 0,
    };
  });
  const highest = Math.max(1, ...weeks.map(({ calories }) => calories));

  return (
    <Card id="weeks" title="Calories by week">
      {weeks.filter(({ count }) => count > 0).length < 2 ? (
        <p className="text-sm text-neutral-400">
          Log food in another week to compare them.
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label={weeks
              .map(({ label, count, calories }) =>
                count
                  ? `Days ${label}: ${wholeNumber(calories)} kcal a day across ${plural(count, "logged day", "logged days")}`
                  : `Days ${label}: no food logged`,
              )
              .join("; ")}
            className="mt-2 flex items-end gap-2"
          >
            {weeks.map(({ label, count, calories }) => (
              <div key={label} className="min-w-0 flex-1 text-center text-xs tabular-nums">
                <span className="text-neutral-100">{count ? wholeNumber(calories) : "–"}</span>
                <div className="my-1.5 flex h-24 items-end">
                  {count > 0 ? (
                    <div
                      className="w-full rounded-t bg-accent"
                      style={{ height: `${Math.max(4, (calories / highest) * 100)}%` }}
                    />
                  ) : null}
                </div>
                <span className="text-neutral-400">{label}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-neutral-400">
            Average kcal on logged days, by day of the month.
          </p>
        </>
      )}
    </Card>
  );
}

function PatternsCard({ days }: { days: FoodDay[] }) {
  const entries = days.flatMap(({ items }) => items);
  const foods = new Map<string, { name: string; count: number }>();
  for (const { name } of entries) {
    const key = name.trim().toLocaleLowerCase();
    const seen = foods.get(key);
    foods.set(key, { name: seen?.name ?? name, count: (seen?.count ?? 0) + 1 });
  }
  const mostLogged = [...foods.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 3);
  const meals = MEALS.map(({ key, label }) => ({
    label,
    count: entries.filter(({ category }) => category === key).length,
  })).filter(({ count }) => count > 0);

  return (
    <Card id="patterns" title="What you log most">
      <ul className="divide-y divide-white/10 text-sm">
        {mostLogged.map(({ name, count }) => (
          <li key={name} className="flex justify-between gap-3 py-2.5">
            <span className="line-clamp-2 min-w-0 break-words text-neutral-100">{name}</span>
            <span className="shrink-0 tabular-nums text-neutral-400">
              {plural(count, "time", "times")}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm tabular-nums text-neutral-400">
        {meals.map(({ label, count }) => `${label} ${count}`).join(" · ")}
      </p>
    </Card>
  );
}

function DaysSection({ days }: { days: FoodDay[] }) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase();
  const matches = useMemo(
    () =>
      term
        ? days.filter(({ items }) =>
            items.some(({ name }) => name.toLocaleLowerCase().includes(term)),
          )
        : days,
    [days, term],
  );

  return (
    <section aria-labelledby="days-heading" className="pt-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="days-heading" className="text-xl font-semibold tracking-tight text-white">
          Day by day
        </h2>
        <div className="relative w-full sm:w-64">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="text"
            aria-label="Find a food in this month"
            placeholder="Find a food this month"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={`${FIELD_CLASS} h-11 pl-9`}
          />
        </div>
      </div>
      {matches.length === 0 ? (
        <p className="text-sm text-neutral-400">No matching food this month.</p>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {matches.map((day) => (
            <DayDetails key={day.date} day={day} />
          ))}
        </div>
      )}
    </section>
  );
}

function DayDetails({ day }: { day: FoodDay }) {
  return (
    <details className="group min-w-0 rounded-2xl bg-[#18181a]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl p-4 text-sm transition-colors group-open:rounded-b-none hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-medium text-neutral-100">{longDate(day.date)}</span>
          <span className="mt-0.5 block text-neutral-400">
            {plural(day.items.length, "food", "foods")} · {wholeNumber(day.proteinG)}g protein
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 tabular-nums text-neutral-100">
          {wholeNumber(day.calories)} kcal
          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4 text-neutral-400 transition-transform group-open:rotate-90 motion-reduce:transition-none"
          />
        </span>
      </summary>
      <div className="px-4 pb-3 sm:px-6">
        {MEALS.map(({ key, label }) => {
          const items = day.items.filter(({ category }) => category === key);
          if (items.length === 0) return null;
          return (
            <div key={key} className="border-t border-white/10 py-3">
              <h3 className="text-sm font-semibold text-white">{label}</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block break-words text-neutral-100">{item.name}</span>
                      <span className="block text-xs tabular-nums text-neutral-400">
                        {macroLine(item)}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-neutral-100">
                      {wholeNumber(item.calories)} kcal
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        <Link href={`/nutrition?date=${day.date}`} className={CARD_LINK_CLASS}>
          Open this day
        </Link>
      </div>
    </details>
  );
}
