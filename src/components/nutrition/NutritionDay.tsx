"use client";

import { Timestamp } from "firebase/firestore";
import { useState } from "react";

import type { FavoriteFood, LoggedMealItem, Profile } from "@/lib/db/types";
import { sumFood, type MealCategory, type NewMealItem } from "@/lib/nutrition/meals";
import CaloriesBlock from "./CaloriesBlock";
import FoodLibraryDialog from "./FoodLibraryDialog";
import LogFoodDialog from "./LogFoodDialog";
import MacrosCard, { type Macro } from "./MacrosCard";
import MealCards from "./MealCards";

/** One day of food: what is left, the macros, and each meal. */
export default function NutritionDay({
  title,
  items,
  profile,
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
  readOnly: boolean;
  /** The library's button sits in the page's title row. */
  libraryOpen: boolean;
  onLibraryOpenChange: (open: boolean) => void;
  onItemsChange: (next: LoggedMealItem[]) => void;
  /** Rejects when the change could not be saved. */
  onFoodsChange: (next: FavoriteFood[]) => Promise<void>;
}) {
  const [logging, setLogging] = useState(false);
  const [meal, setMeal] = useState<MealCategory>("breakfast");

  const totals = sumFood(items);
  const calorieTarget = profile.calorieTargetKcal || 2000;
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

  const addItem = (item: NewMealItem) =>
    onItemsChange([
      ...items,
      {
        ...item,
        id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
        createdAt: Timestamp.now(),
      },
    ]);
  const startLogging = (forMeal: MealCategory = meal) => {
    setMeal(forMeal);
    setLogging(true);
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)]">
        <CaloriesBlock
          title={title}
          logged={totals.calories}
          target={calorieTarget}
          onLog={readOnly ? undefined : () => startLogging()}
        />
        <MacrosCard macros={macros} calorieTarget={calorieTarget} hasFood={items.length > 0} />
      </div>
      <MealCards
        items={items}
        onLog={readOnly ? undefined : startLogging}
        onDelete={
          readOnly
            ? undefined
            : (deleted) => onItemsChange(items.filter(({ id }) => id !== deleted.id))
        }
      />
      {readOnly ? null : (
        <>
          <LogFoodDialog
            open={logging}
            onOpenChange={setLogging}
            meal={meal}
            onMealChange={setMeal}
            onLog={addItem}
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
    </div>
  );
}
