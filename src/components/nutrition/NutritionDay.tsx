"use client";

import { Timestamp } from "firebase/firestore";
import { useEffect, useState } from "react";
import clsx from "clsx";

import type {
  DailyDoc,
  FavoriteFood,
  LocalDate,
  LoggedMealItem,
  Profile,
} from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { MEALS, sumFood, type MealCategory, type NewMealItem } from "@/lib/nutrition/meals";
import { hourIn, mealAtHour, quickFoods } from "@/lib/nutrition/quickFoods";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { calorieWeek } from "@/lib/nutrition/week";
import CalorieWeekCard from "./CalorieWeekCard";
import CaloriesBlock from "./CaloriesBlock";
import CopyDayDialog from "./CopyDayDialog";
import FoodLibraryDialog from "./FoodLibraryDialog";
import LogFoodDialog from "./LogFoodDialog";
import MacrosCard, { type Macro } from "./MacrosCard";
import MealCards from "./MealCards";
import QuickFoodsCard from "./QuickFoodsCard";

/** How long an addition can be undone. */
const UNDO_MS = 8_000;

/** One day of food: what is left, the macros, and each meal. */
export default function NutritionDay({
  title,
  items,
  profile,
  date,
  isToday,
  recentDays,
  dayBefore,
  readOnly,
  libraryOpen,
  onLibraryOpenChange,
  onItemsChange,
  onFoodsChange,
}: {
  /** What the big number is, such as "Left to eat today". */
  title: string;
  items: LoggedMealItem[];
  profile: Profile;
  date: LocalDate;
  isToday: boolean;
  /** The two weeks before this day. */
  recentDays: DailyDoc[];
  /** The date of the day before this one. */
  dayBefore: LocalDate;
  readOnly: boolean;
  /** The library's button sits in the page's title row. */
  libraryOpen: boolean;
  onLibraryOpenChange: (open: boolean) => void;
  onItemsChange: (next: LoggedMealItem[]) => void;
  /** Rejects when the change could not be saved. */
  onFoodsChange: (next: FavoriteFood[]) => Promise<void>;
}) {
  const [logging, setLogging] = useState(false);
  const [copying, setCopying] = useState(false);
  // Today it starts on the meal for this time of day.
  const [meal, setMeal] = useState<MealCategory>(() =>
    isToday ? mealAtHour(hourIn(profile.timezone)) : "breakfast",
  );
  // What the last tap added, until it is undone or something else changes.
  const [added, setAdded] = useState<{ text: string; ids: ReadonlySet<string> } | null>(null);
  useEffect(() => {
    if (!added) return;
    const timer = window.setTimeout(() => setAdded(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [added]);
  const suggestions = quickFoods(recentDays, profile.favoriteFoods ?? []);
  const foodBefore = recentDays.find(({ localDate }) => localDate === dayBefore)?.loggedMeals ?? [];

  const totals = sumFood(items);
  const calorieTarget = profile.calorieTargetKcal || 2000;
  const week = calorieWeek(recentDays, date, totals.calories, isToday);
  const macros: Macro[] = [
    {
      label: "Protein",
      logged: totals.proteinG,
      target: profile.proteinTargetG || 150,
      kcalPerGram: 4,
      barClass: "bg-cyan-400",
    },
    {
      label: "Carbs",
      logged: totals.carbsG,
      target: profile.carbTargetG || 250,
      kcalPerGram: 4,
      barClass: "bg-amber-400",
    },
    {
      label: "Fat",
      logged: totals.fatG,
      target: profile.fatTargetG || 70,
      kcalPerGram: 9,
      barClass: "bg-rose-400",
    },
  ];

  const addItems = (newItems: NewMealItem[]) => {
    const created = newItems.map((item) => ({
      ...item,
      id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
      createdAt: Timestamp.now(),
    }));
    onItemsChange([...items, ...created]);
    return new Set(created.map(({ id }) => id));
  };
  const addItem = (item: NewMealItem) => {
    addItems([item]);
    setAdded(null);
  };
  const startLogging = (forMeal: MealCategory = meal) => {
    setMeal(forMeal);
    setLogging(true);
  };

  return (
    <>
      {/* On wide screens: calories and macros, then foods and the week, then meals. */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <CaloriesBlock
          title={title}
          logged={totals.calories}
          target={calorieTarget}
          onLog={readOnly ? undefined : () => startLogging()}
          copyLabel={isToday ? "Copy yesterday" : "Copy the day before"}
          onCopy={foodBefore.length > 0 ? () => setCopying(true) : undefined}
        />
        {/* Second on phones, so a usual food is one tap away. */}
        {readOnly ? null : (
          <div className={clsx("grid lg:order-1", !week && "lg:col-span-2")}>
            <QuickFoodsCard
              {...suggestions}
              isWide={!week}
              meal={meal}
              onMealChange={setMeal}
              onAdd={(food) => {
                const label = MEALS.find(({ key }) => key === meal)?.label;
                const ids = addItems([{ ...food, category: meal }]);
                setAdded({ text: `${food.name} added to ${label}.`, ids });
              }}
            />
          </div>
        )}
        <MacrosCard macros={macros} calorieTarget={calorieTarget} hasFood={items.length > 0} />
        <div className="lg:order-2 lg:col-span-2">
          <MealCards
            items={items}
            onLog={readOnly ? undefined : startLogging}
            onDelete={
              readOnly
                ? undefined
                : (deleted) => {
                    onItemsChange(items.filter(({ id }) => id !== deleted.id));
                    setAdded(null);
                  }
            }
          />
        </div>
        {week ? (
          <div className={clsx("grid lg:order-1", readOnly && "lg:col-span-2")}>
            <CalorieWeekCard {...week} target={calorieTarget} date={date} isToday={isToday} />
          </div>
        ) : null}
      </div>
      {readOnly ? null : (
        <AddedNotice
          text={added?.text ?? null}
          onUndo={() => {
            if (added) onItemsChange(items.filter(({ id }) => !added.ids.has(id)));
            setAdded(null);
          }}
        />
      )}
      {readOnly ? null : (
        <>
          <LogFoodDialog
            open={logging}
            onOpenChange={setLogging}
            meal={meal}
            onMealChange={setMeal}
            onLog={addItem}
          />
          <CopyDayDialog
            open={copying}
            onOpenChange={setCopying}
            title={isToday ? "Copy yesterday" : "Copy the day before"}
            items={foodBefore}
            filled={new Set(items.map(({ category }) => category))}
            onCopy={(chosen) => {
              const ids = addItems(
                chosen.map(({ name, calories, proteinG, carbsG, fatG, category }) => ({
                  name,
                  calories,
                  proteinG,
                  carbsG,
                  fatG,
                  category,
                })),
              );
              setAdded({ text: `${countLabel(chosen.length, "food")} copied.`, ids });
              setCopying(false);
            }}
          />
          <FoodLibraryDialog
            open={libraryOpen}
            onOpenChange={onLibraryOpenChange}
            foods={profile.favoriteFoods ?? []}
            onChange={onFoodsChange}
            meal={meal}
            onMealChange={setMeal}
            onLog={addItem}
          />
        </>
      )}
    </>
  );
}

/** Says what was just added, above the tab bar, with a way back. */
function AddedNotice({ text, onUndo }: { text: string | null; onUndo: () => void }) {
  return (
    <div
      role="status"
      className={
        text
          ? "fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] z-30 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-[#2a2a2e] py-2 pl-4 pr-2 shadow-lg shadow-black/40 md:bottom-6"
          : "sr-only"
      }
    >
      {text ? (
        <>
          <p className="line-clamp-2 min-w-0 flex-1 break-words text-sm text-neutral-100">{text}</p>
          <button type="button" onClick={onUndo} className={`${CARD_BUTTON_CLASS} bg-[#3a3a3f]`}>
            Undo
          </button>
        </>
      ) : null}
    </div>
  );
}
