"use client";

import { useEffect, useState } from "react";
import { Check, Plus } from "lucide-react";
import clsx from "clsx";

import Card from "@/components/ui/Card";
import { FIELD_CLASS } from "@/components/ui/Field";
import { MEALS, wholeNumber, type MealCategory } from "@/lib/nutrition/meals";
import type { QuickFood } from "@/lib/nutrition/quickFoods";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** Long enough to see, and to swallow the second tap of a double tap. */
const ADDED_MS = 1_500;

/** Foods that log with one tap, to the meal shown. */
export default function QuickFoodsCard({
  foods,
  isFromYou,
  isWide,
  meal,
  onMealChange,
  onAdd,
}: {
  foods: QuickFood[];
  /** False while these are only common foods. */
  isFromYou: boolean;
  /** Has the whole row on wide screens. */
  isWide: boolean;
  meal: MealCategory;
  onMealChange: (meal: MealCategory) => void;
  onAdd: (food: QuickFood) => void;
}) {
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (!added) return;
    const timer = window.setTimeout(() => setAdded(null), ADDED_MS);
    return () => window.clearTimeout(timer);
  }, [added]);

  return (
    <Card
      id="quick-foods"
      title={isFromYou ? "Log again" : "Quick add"}
      action={
        <label className="flex items-center gap-2 text-sm text-neutral-400">
          Add to
          <select
            value={meal}
            onChange={(event) => onMealChange(event.target.value as MealCategory)}
            className={`${FIELD_CLASS} h-11 !w-auto`}
          >
            {MEALS.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      }
    >
      <ul
        className={clsx(
          "divide-y divide-white/10",
          isWide && "lg:grid lg:grid-cols-2 lg:gap-x-10 lg:divide-y-0",
        )}
      >
        {foods.map((food) => {
          const isAdded = added === food.name;
          return (
            <li key={food.name} className="flex min-h-14 items-center gap-3 py-2">
              <span className="min-w-0 flex-1 text-neutral-100">
                <span className="line-clamp-2 break-words">{food.name}</span>
                <span className="block text-sm tabular-nums text-neutral-400">
                  {wholeNumber(food.calories)} kcal, {wholeNumber(food.proteinG)} g protein
                </span>
              </span>
              <button
                type="button"
                aria-label={isAdded ? `${food.name} added` : `Add ${food.name}`}
                aria-disabled={isAdded || undefined}
                onClick={() => {
                  if (isAdded) return;
                  setAdded(food.name);
                  onAdd(food);
                }}
                className={`${CARD_BUTTON_CLASS} min-w-[5.75rem]`}
              >
                {isAdded ? (
                  <>
                    <Check aria-hidden="true" className="h-4 w-4 text-emerald-300" />
                    Added
                  </>
                ) : (
                  <>
                    <Plus aria-hidden="true" className="h-4 w-4" />
                    Add
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
