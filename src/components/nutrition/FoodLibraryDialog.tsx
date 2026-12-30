"use client";

import { useState, type FormEvent } from "react";
import { Plus, Search } from "lucide-react";

import { InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { FIELD_CLASS, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import type { FavoriteFood } from "@/lib/db/types";
import { macroLine, type MealCategory, type NewMealItem } from "@/lib/nutrition/meals";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import DeleteButton from "./DeleteButton";
import FoodFields, { EMPTY_FOOD } from "./FoodFields";
import MealPicker from "./MealPicker";

const ONE_SERVING = "1.0";

/** Foods the user saved: log one, add one, or delete one. */
export default function FoodLibraryDialog({
  open,
  onOpenChange,
  foods,
  onChange,
  meal,
  onMealChange,
  onLog,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  foods: FavoriteFood[];
  /** Rejects when the change could not be saved. */
  onChange: (next: FavoriteFood[]) => Promise<void>;
  meal: MealCategory;
  onMealChange: (meal: MealCategory) => void;
  onLog: (item: NewMealItem) => void;
}) {
  const [chosen, setChosen] = useState<FavoriteFood | null>(null);
  const [servings, setServings] = useState(ONE_SERVING);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(EMPTY_FOOD);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showList = () => {
    setChosen(null);
    setServings(ONE_SERVING);
    setAdding(false);
    setError(null);
  };
  const close = () => {
    showList();
    onOpenChange(false);
  };

  const logChosen = (event: FormEvent) => {
    event.preventDefault();
    if (!chosen) return;
    const count = parseFloat(servings) || 1;
    onLog({
      name: `${chosen.name} (${servings}x)`,
      calories: Math.round(chosen.calories * count),
      proteinG: Math.round(chosen.proteinG * count),
      carbsG: Math.round(chosen.carbsG * count),
      fatG: Math.round(chosen.fatG * count),
      category: meal,
    });
    close();
  };

  const saveNew = async (event: FormEvent) => {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onChange([
        ...foods,
        {
          id: `fav-${Date.now()}`,
          name,
          calories: parseInt(draft.calories) || 0,
          proteinG: parseInt(draft.protein) || 0,
          carbsG: parseInt(draft.carbs) || 0,
          fatG: parseInt(draft.fat) || 0,
        },
      ]);
      setDraft(EMPTY_FOOD);
      setAdding(false);
    } catch {
      setError("Couldn't save that food. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const backButton = (
    <button type="button" onClick={showList} className={CARD_BUTTON_CLASS}>
      Back
    </button>
  );

  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={chosen ? chosen.name : adding ? "New food" : "Food library"}
      description={
        chosen
          ? `${chosen.calories} kcal · ${macroLine(chosen)}`
          : adding
            ? "Enter the numbers for one serving."
            : "Foods you saved, ready to log."
      }
    >
      {chosen ? (
        <form onSubmit={logChosen} className="flex min-h-0 flex-1 flex-col">
          <PageDialogBody>
            <div className="space-y-5 pt-1">
              <MealPicker value={meal} onChange={onMealChange} />
              <TextField
                id="library-servings"
                label="Servings"
                inputMode="decimal"
                placeholder="e.g. 1.5"
                className="tabular-nums"
                value={servings}
                onChange={(event) => setServings(event.target.value)}
              />
            </div>
          </PageDialogBody>
          <PageDialogFooter>
            <div className="flex gap-2">
              {backButton}
              <button type="submit" className={`${SUBMIT_BUTTON_CLASS} flex-1`}>
                Add to log
              </button>
            </div>
          </PageDialogFooter>
        </form>
      ) : adding ? (
        <form onSubmit={saveNew} className="flex min-h-0 flex-1 flex-col">
          <PageDialogBody>
            <div className="pt-1">
              <FoodFields
                idPrefix="library-food"
                value={draft}
                onChange={setDraft}
                requireMacros
              />
            </div>
          </PageDialogBody>
          <PageDialogFooter>
            <div className="flex gap-2">
              {backButton}
              <button
                type="submit"
                disabled={saving}
                className={`${SUBMIT_BUTTON_CLASS} flex-1`}
              >
                {saving ? "Saving..." : "Save food"}
              </button>
            </div>
            <InlineError>{error}</InlineError>
          </PageDialogFooter>
        </form>
      ) : (
        <>
          <PageDialogBody>
            <SavedFoods foods={foods} onChoose={setChosen} onChange={onChange} />
          </PageDialogBody>
          <PageDialogFooter>
            <button
              type="button"
              onClick={() => setAdding(true)}
              className={`${CARD_BUTTON_CLASS} w-full`}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add a food
            </button>
          </PageDialogFooter>
        </>
      )}
    </PageDialog>
  );
}

function SavedFoods({
  foods,
  onChoose,
  onChange,
}: {
  foods: FavoriteFood[];
  onChoose: (food: FavoriteFood) => void;
  onChange: (next: FavoriteFood[]) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<FavoriteFood | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const term = search.trim().toLowerCase();
  const matches = foods.filter(({ name }) => name.toLowerCase().includes(term));

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      await onChange(foods.filter(({ id }) => id !== deleting.id));
    } catch {
      setError("Couldn't delete that food. Try again.");
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  if (foods.length === 0) {
    return (
      <p className="py-2 text-sm text-neutral-400">
        Nothing saved yet. Add a food you eat often and it will be here to log again.
      </p>
    );
  }

  return (
    <>
      <div className="relative mt-1">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
        />
        <input
          type="text"
          aria-label="Search saved foods"
          placeholder="Search saved foods"
          autoComplete="off"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className={`${FIELD_CLASS} h-11 pl-9`}
        />
      </div>
      <InlineError>{error}</InlineError>
      {matches.length === 0 ? (
        <p className="py-4 text-sm text-neutral-400">No saved food matches that.</p>
      ) : (
        <ul className="mt-2 divide-y divide-white/10">
          {matches.map((food) => (
            <li key={food.id} className="flex items-center gap-1 py-1">
              <button
                type="button"
                onClick={() => onChoose(food)}
                className="-ml-2 min-h-14 min-w-0 flex-1 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <span className="line-clamp-2 break-words font-medium text-neutral-100">
                  {food.name}
                </span>
                <span className="mt-0.5 block text-neutral-400">
                  {food.calories} kcal · {macroLine(food)}
                </span>
              </button>
              <DeleteButton name={food.name} onClick={() => setDeleting(food)} />
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Delete "${deleting?.name ?? ""}"?`}
        description="It leaves your food library. Days you already logged it on stay the same."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
