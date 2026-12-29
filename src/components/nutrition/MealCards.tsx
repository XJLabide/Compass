"use client";

import Link from "next/link";
import { useState } from "react";

import Card, { CARD_LINK_CLASS } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import type { LoggedMealItem } from "@/lib/db/types";
import { macroLine, MEALS, sumFood, wholeNumber, type MealCategory } from "@/lib/nutrition/meals";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import DeleteButton from "./DeleteButton";

const HISTORY_LINK = (
  <Link href="/nutrition/history" className={CARD_LINK_CLASS}>
    History
  </Link>
);

/** What was eaten, meal by meal. */
export default function MealCards({
  items,
  onLog,
  onDelete,
}: {
  items: LoggedMealItem[];
  /** These two are left out when the day can no longer be changed. */
  onLog?: (meal: MealCategory) => void;
  onDelete?: (item: LoggedMealItem) => void;
}) {
  const [deleting, setDeleting] = useState<LoggedMealItem | null>(null);

  if (items.length === 0) {
    return (
      <Card id="meals" title="Meals" action={HISTORY_LINK}>
        {onLog ? (
          <ul className="divide-y divide-white/10 md:grid md:grid-cols-4 md:gap-6 md:divide-y-0">
            {MEALS.map(({ key, label, log }) => (
              <li key={key} className="flex min-h-14 items-center justify-between gap-3 py-2 text-sm">
                <span className="text-neutral-100">
                  {label}
                  <span className="block text-neutral-400">Nothing yet</span>
                </span>
                <button
                  type="button"
                  onClick={() => onLog(key)}
                  aria-label={log}
                  className={CARD_BUTTON_CLASS}
                >
                  Log
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-400">No food was logged on this day.</p>
        )}
      </Card>
    );
  }

  return (
    <section aria-labelledby="food-log-heading">
      <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
        <h2 id="food-log-heading" className="text-xl font-semibold tracking-tight text-white">
          Food log
          <span className="ml-2 text-sm font-normal tracking-normal text-neutral-400">
            {items.length} {items.length === 1 ? "entry" : "entries"}
          </span>
        </h2>
        {HISTORY_LINK}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {MEALS.map(({ key, label, log }) => {
          const meal = items.filter(({ category }) => category === key);
          if (meal.length === 0 && !onLog) return null;
          return (
            <Card
              key={key}
              id={`meal-${key}`}
              title={label}
              action={
                meal.length > 0 ? (
                  <span className="text-sm tabular-nums text-neutral-400">
                    {wholeNumber(sumFood(meal).calories)} kcal
                  </span>
                ) : null
              }
            >
              {meal.length === 0 ? (
                <>
                  <p className="text-sm text-neutral-400">Nothing logged yet.</p>
                  <button
                    type="button"
                    onClick={() => onLog?.(key)}
                    className={`${CARD_BUTTON_CLASS} mt-3`}
                  >
                    {log}
                  </button>
                </>
              ) : (
                <ul className="divide-y divide-white/10">
                  {meal.map((item) => (
                    <li key={item.id} className="flex items-center gap-2 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="flex justify-between gap-3 text-neutral-100">
                          <span className="line-clamp-2 min-w-0 break-words">{item.name}</span>
                          <span className="shrink-0 tabular-nums">
                            {wholeNumber(item.calories)} kcal
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs tabular-nums text-neutral-400">
                          {macroLine(item)}
                        </p>
                      </div>
                      {onDelete ? (
                        <DeleteButton name={item.name} onClick={() => setDeleting(item)} />
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
      </div>
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Delete "${deleting?.name ?? ""}"?`}
        description={
          deleting
            ? `Its ${wholeNumber(deleting.calories)} kcal come off this day. This can't be undone.`
            : undefined
        }
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleting) onDelete?.(deleting);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </section>
  );
}
