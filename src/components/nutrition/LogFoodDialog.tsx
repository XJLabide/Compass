"use client";

import { useState, type FormEvent } from "react";

import Choice from "@/components/ui/Choice";
import { FIELD_LABEL_CLASS, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { macroLine, type MealCategory, type NewMealItem } from "@/lib/nutrition/meals";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import FoodFields, { EMPTY_FOOD, type FoodDraft } from "./FoodFields";
import MealPicker from "./MealPicker";

const PRESETS = [
  { name: "Chicken breast", calories: 165, protein: 31, carbs: 0, fat: 3.6, base: 100, unit: "g" },
  { name: "White cooked rice", calories: 130, protein: 2.7, carbs: 28, fat: 0.3, base: 100, unit: "g" },
  { name: "Eggs", calories: 70, protein: 6, carbs: 0, fat: 5, base: 1, unit: "egg" },
  { name: "Banana", calories: 105, protein: 1.3, carbs: 27, fat: 0.3, base: 1, unit: "banana" },
  { name: "Protein Powder", calories: 120, protein: 24, carbs: 3, fat: 1.5, base: 1, unit: "scoop" },
] as const;

type Preset = (typeof PRESETS)[number];

/**
 * Logs one food: a quick food with a portion, or typed details. It stays
 * mounted while closed, so closing it by accident loses nothing.
 */
export default function LogFoodDialog({
  open,
  onOpenChange,
  meal,
  onMealChange,
  onLog,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meal: MealCategory;
  onMealChange: (meal: MealCategory) => void;
  onLog: (item: NewMealItem) => void;
}) {
  const [food, setFood] = useState<FoodDraft>(EMPTY_FOOD);
  const [preset, setPreset] = useState<Preset | null>(null);
  const [portion, setPortion] = useState("");
  const [typing, setTyping] = useState(false);

  const start = (isTyping: boolean) => {
    setFood(EMPTY_FOOD);
    setPreset(null);
    setPortion("");
    setTyping(isTyping);
  };

  const choosePreset = (next: Preset) => {
    setTyping(false);
    setPreset(next);
    setPortion(String(next.base));
    setFood({
      name: next.name,
      calories: String(next.calories),
      protein: String(next.protein),
      carbs: String(next.carbs),
      fat: String(next.fat),
    });
  };

  const changePortion = (value: string) => {
    setPortion(value);
    if (!preset) return;
    const scale = Number(value) / preset.base;
    if (!Number.isFinite(scale) || scale <= 0) return;
    const scaled = (amount: number) => String(Math.round(amount * scale));
    setFood({
      name: food.name,
      calories: scaled(preset.calories),
      protein: scaled(preset.protein),
      carbs: scaled(preset.carbs),
      fat: scaled(preset.fat),
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!food.name.trim()) return;
    onLog({
      name: preset ? presetName(preset, portion) : food.name.trim(),
      calories: Number(food.calories) || 0,
      proteinG: Number(food.protein) || 0,
      carbsG: Number(food.carbs) || 0,
      fatG: Number(food.fat) || 0,
      category: meal,
    });
    start(false);
    onOpenChange(false);
  };

  return (
    <PageDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Log food"
      description="Choose a quick food or enter your own."
    >
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <PageDialogBody>
          <div className="space-y-5 pt-1">
            <MealPicker value={meal} onChange={onMealChange} />

            <div role="group" aria-label="Quick foods" className="space-y-2">
              <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
                Quick foods
              </p>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((item) => (
                  <Choice
                    key={item.name}
                    selected={preset?.name === item.name}
                    onClick={() => choosePreset(item)}
                  >
                    {item.name}
                  </Choice>
                ))}
              </div>
            </div>

            {typing ? (
              <>
                <FoodFields
                  idPrefix="log-food"
                  value={food}
                  onChange={(next) => {
                    setFood(next);
                    setPreset(null);
                  }}
                />
                <button type="button" onClick={() => start(false)} className={CARD_BUTTON_CLASS}>
                  Clear
                </button>
              </>
            ) : preset ? (
              <>
                <div className="flex items-end gap-4">
                  <div className="min-w-0 flex-1">
                    <TextField
                      id="log-food-portion"
                      label="Portion"
                      unit={preset.unit === "g" ? "grams" : `${preset.unit}s`}
                      type="number"
                      inputMode="decimal"
                      required
                      min={preset.unit === "g" ? 1 : 0.25}
                      step={preset.unit === "g" ? 1 : 0.25}
                      className="tabular-nums"
                      value={portion}
                      onChange={(event) => changePortion(event.target.value)}
                    />
                  </div>
                  <div aria-live="polite" className="min-w-0 flex-1 text-sm tabular-nums">
                    <p className="font-semibold text-white">{food.calories || 0} kcal</p>
                    <p className="mt-1 text-neutral-400">
                      {macroLine({
                        proteinG: Number(food.protein) || 0,
                        carbsG: Number(food.carbs) || 0,
                        fatG: Number(food.fat) || 0,
                      })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTyping(true)}
                  className={CARD_BUTTON_CLASS}
                >
                  Adjust details
                </button>
              </>
            ) : (
              <button type="button" onClick={() => start(true)} className={CARD_BUTTON_CLASS}>
                Enter custom food
              </button>
            )}
          </div>
        </PageDialogBody>
        <PageDialogFooter>
          <button
            type="submit"
            disabled={!food.name.trim() || !food.calories.trim()}
            className={`${SUBMIT_BUTTON_CLASS} w-full`}
          >
            Add to log
          </button>
        </PageDialogFooter>
      </form>
    </PageDialog>
  );
}

/** "Eggs", "Eggs (2 eggs)" or "Chicken breast (150g)" */
function presetName(preset: Preset, portion: string): string {
  if (preset.unit === "g") return `${preset.name} (${portion}g)`;
  const count = Number(portion);
  if (count === preset.base) return preset.name;
  return `${preset.name} (${portion} ${preset.unit}${count === 1 ? "" : "s"})`;
}
