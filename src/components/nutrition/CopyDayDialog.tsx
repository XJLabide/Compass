"use client";

import { useState } from "react";

import CheckRow from "@/components/ui/CheckRow";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import type { LoggedMealItem } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { MEALS, sumFood, wholeNumber, type MealCategory } from "@/lib/nutrition/meals";
import { foodByMeal } from "@/lib/nutrition/quickFoods";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

interface Props {
  /** The food of the day before. */
  items: LoggedMealItem[];
  /** Meals that already have food, so they start unticked. */
  filled: ReadonlySet<MealCategory>;
  onCopy: (items: LoggedMealItem[]) => void;
}

/** Copies whole meals from the day before. */
export default function CopyDayDialog({
  open,
  onOpenChange,
  title,
  ...choices
}: { open: boolean; onOpenChange: (open: boolean) => void; title: string } & Props) {
  return (
    <PageDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description="Pick the meals you had again. They are added to what is already logged."
    >
      <MealChoices {...choices} />
    </PageDialog>
  );
}

function MealChoices({ items, filled, onCopy }: Props) {
  const meals = foodByMeal(items);
  const [chosen, setChosen] = useState<ReadonlySet<MealCategory>>(
    () => new Set([...meals.keys()].filter((meal) => !filled.has(meal))),
  );
  const copied = items.filter(({ category }) => chosen.has(category));

  return (
    <>
      <PageDialogBody>
        <div className="divide-y divide-white/10">
          {MEALS.map(({ key, label }) => {
            const food = meals.get(key);
            if (!food) return null;
            return (
              <div key={key} className="py-1">
                <CheckRow
                  label={`${label}, ${wholeNumber(sumFood(food).calories)} kcal`}
                  detail={
                    <>
                      <span className="line-clamp-2 break-words">
                        {food.map(({ name }) => name).join(", ")}
                      </span>
                      {filled.has(key) ? "You already logged this meal." : null}
                    </>
                  }
                  checked={chosen.has(key)}
                  strikeWhenChecked={false}
                  onToggle={() =>
                    setChosen((current) => {
                      const next = new Set(current);
                      if (!next.delete(key)) next.add(key);
                      return next;
                    })
                  }
                />
              </div>
            );
          })}
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="button"
          disabled={copied.length === 0}
          onClick={() => onCopy(copied)}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {copied.length === 0
            ? "Pick a meal"
            : `Copy ${countLabel(copied.length, "food")}, ${wholeNumber(sumFood(copied).calories)} kcal`}
        </button>
      </PageDialogFooter>
    </>
  );
}
