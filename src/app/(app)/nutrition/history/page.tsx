"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { getDocs, orderBy, query, where } from "firebase/firestore";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { dailyCollectionPath } from "@/lib/db/paths";
import type { DailyDoc, LoggedMealItem } from "@/lib/db/types";

const MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;
const MONTH_FORMAT = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const DAY_FORMAT = new Intl.DateTimeFormat("en", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const number = (value: number) => Math.round(value).toLocaleString();
const dateFromKey = (key: string) => new Date(`${key}T12:00:00Z`);
const monthLabel = (month: string) => MONTH_FORMAT.format(dateFromKey(`${month}-01`));
const dayLabel = (day: string) => DAY_FORMAT.format(dateFromKey(day));
const shiftMonth = (month: string, amount: number) => {
  const date = dateFromKey(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};

type FoodDay = { date: string; meals: LoggedMealItem[]; calories: number; protein: number; carbs: number; fat: number };
function toFoodDay(doc: DailyDoc): FoodDay | null {
  const meals = doc.loggedMeals ?? [];
  if (meals.length === 0) return null;
  return {
    date: doc.localDate,
    meals,
    calories: meals.reduce((sum, meal) => sum + meal.calories, 0),
    protein: meals.reduce((sum, meal) => sum + meal.proteinG, 0),
    carbs: meals.reduce((sum, meal) => sum + meal.carbsG, 0),
    fat: meals.reduce((sum, meal) => sum + meal.fatG, 0),
  };
}

export default function FoodHistoryPage() {
  const { uid } = useUserData();
  const { actualDate } = useActiveDay();
  const currentMonth = actualDate.slice(0, 7);
  const [month, setMonth] = useState(() => currentMonth);
  const [days, setDays] = useState<FoodDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDays([]);
    const start = `${month}-01`;
    const end = `${shiftMonth(month, 1)}-01`;
    getDocs(query(dailyCollectionPath(uid), where("localDate", ">=", start), where("localDate", "<", end), orderBy("localDate", "desc")))
      .then((snapshot) => {
        if (!cancelled) setDays(snapshot.docs.map((item) => toFoodDay(item.data())).filter((day): day is FoodDay => day !== null));
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Food history could not be loaded.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [uid, month, retry]);

  const insights = useMemo(() => {
    const entries = days.flatMap((day) => day.meals);
    const count = entries.length;
    const averageCalories = days.length ? Math.round(days.reduce((sum, day) => sum + day.calories, 0) / days.length) : 0;
    const averageProtein = days.length ? Math.round(days.reduce((sum, day) => sum + day.protein, 0) / days.length) : 0;
    const foods = new Map<string, { name: string; count: number }>();
    entries.forEach((meal) => {
      const key = meal.name.trim().toLocaleLowerCase();
      const current = foods.get(key);
      foods.set(key, { name: current?.name ?? meal.name, count: (current?.count ?? 0) + 1 });
    });
    const repeats = [...foods.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 3);
    const mealCounts = MEALS.map((category) => ({ category, count: entries.filter((entry) => entry.category === category).length }));
    const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const weeks = Array.from({ length: Math.ceil(daysInMonth / 7) }, (_, index) => {
      const weekDays = days.filter((day) => Math.floor((Number(day.date.slice(-2)) - 1) / 7) === index);
      return { label: `${index * 7 + 1}–${Math.min((index + 1) * 7, daysInMonth)}`, count: weekDays.length, average: weekDays.length ? Math.round(weekDays.reduce((sum, day) => sum + day.calories, 0) / weekDays.length) : 0 };
    });
    return { count, averageCalories, averageProtein, repeats, mealCounts, weeks };
  }, [days, month]);
  const visibleDays = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return term ? days.filter((day) => day.meals.some((meal) => meal.name.toLocaleLowerCase().includes(term))) : days;
  }, [days, search]);
  const maxAverage = Math.max(...insights.weeks.map((week) => week.average), 1);
  const hasTrend = insights.weeks.filter((week) => week.count > 0).length >= 2;

  return <section className="space-y-7 pb-16 text-neutral-100">
    <header className="flex flex-wrap items-start justify-between gap-5">
      <div><Link href="/nutrition" className="text-sm text-neutral-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">← Nutrition</Link><h1 className="mt-3 text-[28px] font-semibold tracking-tight text-white">Food history</h1><p className="mt-1 text-sm text-neutral-400">Patterns from the food you recorded.</p></div>
      <div className="flex items-center gap-2" aria-label="Choose month"><button type="button" onClick={() => { setMonth(shiftMonth(month, -1)); setSearch(""); }} aria-label="Previous month" className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><ChevronLeft className="h-5 w-5" /></button><span className="min-w-[130px] text-center text-sm font-medium text-neutral-200">{monthLabel(month)}</span><button type="button" disabled={month >= currentMonth} onClick={() => { setMonth(shiftMonth(month, 1)); setSearch(""); }} aria-label="Next month" className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30"><ChevronRight className="h-5 w-5" /></button></div>
    </header>
    {error && <div role="alert" className="rounded-xl bg-red-950/50 p-4 text-sm text-red-200">{error} <button type="button" onClick={() => setRetry((value) => value + 1)} className="ml-2 underline">Try again</button></div>}
    {loading ? <p role="status" className="text-sm text-neutral-400">Loading food history…</p> : !error && <>
      <section aria-labelledby="overview-heading" className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <div className="rounded-2xl bg-[#18181a] p-6"><h2 id="overview-heading" className="text-base font-semibold">Month at a glance</h2><div className="mt-7 flex items-baseline gap-2"><strong className="text-5xl font-semibold tracking-tight tabular-nums">{days.length}</strong><span className="text-lg text-neutral-300">{days.length === 1 ? "day" : "days"} with food logged</span></div><p className="mt-3 text-sm text-neutral-400">{insights.count} food {insights.count === 1 ? "entry" : "entries"} recorded in {monthLabel(month)}.</p></div>
        <div className="grid grid-cols-2 gap-3"><div className="rounded-2xl bg-[#18181a] p-5"><p className="text-sm text-neutral-400">Average recorded calories</p><p className="mt-8 text-3xl font-semibold tabular-nums">{days.length ? number(insights.averageCalories) : "—"} <span className="text-sm font-normal text-neutral-400">kcal</span></p></div><div className="rounded-2xl bg-[#18181a] p-5"><p className="text-sm text-neutral-400">Average recorded protein</p><p className="mt-8 text-3xl font-semibold tabular-nums">{days.length ? number(insights.averageProtein) : "—"} <span className="text-sm font-normal text-neutral-400">g</span></p></div></div>
      </section>
      {days.length > 0 && <><p className="-mt-4 text-xs text-neutral-400">Averages use {days.length} {days.length === 1 ? "day" : "days"} with entries. Unlogged days are excluded.</p>
        <div className="grid gap-3 lg:grid-cols-2">
          <section aria-labelledby="trend-heading" className="rounded-2xl bg-[#18181a] p-6"><h2 id="trend-heading" className="text-base font-semibold">Recorded calorie trend</h2><p className="mt-1 text-sm text-neutral-400">Average per logged day in each week of the month</p>{!hasTrend ? <p className="mt-7 rounded-lg bg-[#2b2b2e] px-4 py-5 text-sm text-neutral-300">Log food in another week to see a trend.</p> : <div className="mt-7 flex h-36 items-end gap-3" role="img" aria-label={insights.weeks.map((week) => `Days ${week.label}: ${week.count ? `${number(week.average)} kcal across ${week.count} logged ${week.count === 1 ? "day" : "days"}` : "no food logged"}`).join("; ")}>
            {insights.weeks.map((week) => <div key={week.label} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2"><span className="text-center text-xs tabular-nums text-neutral-300">{week.count ? number(week.average) : "—"}</span><div className="flex h-24 items-end">{week.count > 0 && <div className="w-full rounded bg-[#c5d89b]" style={{ height: `${Math.max(8, week.average / maxAverage * 100)}%` }} />}</div><span className="text-center text-xs text-neutral-400">{week.label}</span></div>)}</div>}{hasTrend && <p className="mt-2 text-xs text-neutral-400">Day of month · gaps mean no food was logged</p>}</section>
          <section aria-labelledby="patterns-heading" className="rounded-2xl bg-[#18181a] p-6"><h2 id="patterns-heading" className="text-base font-semibold">What you logged</h2><p className="mt-1 text-sm text-neutral-400">Foods and meal categories in this month</p><div className="mt-5 space-y-3">{insights.repeats.map((food) => <div key={food.name} className="flex justify-between gap-3 text-sm"><span className="truncate text-neutral-200">{food.name}</span><span className="shrink-0 tabular-nums text-neutral-400">{food.count} {food.count === 1 ? "entry" : "entries"}</span></div>)}</div><div className="mt-5 flex flex-wrap gap-2">{insights.mealCounts.map((meal) => <span key={meal.category} className="rounded-full bg-[#303034] px-3 py-1.5 text-xs capitalize text-neutral-300">{meal.category === "snack" ? "Snacks" : meal.category} · {meal.count}</span>)}</div></section>
        </div></>}
      <section aria-labelledby="entries-heading"><div className="mb-4 flex flex-wrap items-end justify-between gap-4"><div><h2 id="entries-heading" className="text-xl font-semibold">Dated entries</h2><p className="mt-1 text-sm text-neutral-400">Open a day to review each recorded food.</p></div><label className="relative block"><span className="sr-only">Find food in this month</span><Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find food this month" className="h-10 w-full rounded-lg bg-[#1d1d20] pl-9 pr-3 text-sm text-white placeholder:text-neutral-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:w-56" /></label></div>
        {visibleDays.length === 0 ? <div className="rounded-2xl bg-[#18181a] p-8 text-center"><p className="text-base text-neutral-200">{search ? "No matching food this month" : "No food logged this month"}</p><p className="mt-1 text-sm text-neutral-400">{search ? "Try another food name or month." : "Choose an earlier month to browse your entries."}</p></div> : <div className="space-y-2">{visibleDays.map((day) => <details key={day.date} className="group rounded-2xl bg-[#18181a] open:bg-[#202023]"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white [&::-webkit-details-marker]:hidden"><div><span className="font-medium text-white">{dayLabel(day.date)}</span><p className="mt-1 text-sm text-neutral-400">{day.meals.length} {day.meals.length === 1 ? "food" : "foods"} · {number(day.protein)}g protein</p></div><div className="flex items-center gap-3"><span className="text-sm tabular-nums text-neutral-200">{number(day.calories)} kcal</span><ChevronRight className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-90" /></div></summary><div className="px-5 pb-5">{MEALS.map((category) => { const items = day.meals.filter((meal) => meal.category === category); return items.length ? <div key={category} className="mt-4"><h3 className="mb-2 text-sm font-semibold capitalize text-neutral-300">{category === "snack" ? "Snacks" : category}</h3><ul className="space-y-2">{items.map((meal) => <li key={meal.id} className="flex items-start justify-between gap-3 text-sm"><div className="min-w-0"><p className="truncate text-neutral-100">{meal.name}</p><p className="text-xs text-neutral-400">P {number(meal.proteinG)}g · C {number(meal.carbsG)}g · F {number(meal.fatG)}g</p></div><span className="shrink-0 tabular-nums text-neutral-300">{number(meal.calories)} kcal</span></li>)}</ul></div> : null; })}<Link href={`/nutrition?date=${day.date}`} className="mt-5 inline-block text-sm text-neutral-300 underline underline-offset-4 hover:text-white">Open day</Link></div></details>)}</div>}
      </section>
    </>}
  </section>;
}
