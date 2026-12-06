"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { BookOpen, Plus, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { Timestamp } from "firebase/firestore";
import type { FavoriteFood, LoggedMealItem, Profile } from "@/lib/db/types";
import FoodLibraryModal from "./FoodLibraryModal";

const PRESETS = [
  { name: "Chicken breast", calories: 165, protein: 31, carbs: 0, fat: 3.6, base: 100, unit: "g" },
  { name: "White cooked rice", calories: 130, protein: 2.7, carbs: 28, fat: 0.3, base: 100, unit: "g" },
  { name: "Eggs", calories: 70, protein: 6, carbs: 0, fat: 5, base: 1, unit: "egg" },
  { name: "Banana", calories: 105, protein: 1.3, carbs: 27, fat: 0.3, base: 1, unit: "banana" },
  { name: "Protein Powder", calories: 120, protein: 24, carbs: 3, fat: 1.5, base: 1, unit: "scoop" },
] as const;

type Category = LoggedMealItem["category"];
const CATEGORIES: { key: Category; label: string }[] = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
  { key: "snack", label: "Snacks" },
];

export interface MealLoggerProps {
  loggedMeals: LoggedMealItem[];
  profile: Profile;
  onUpdateMeals?: (newMeals: LoggedMealItem[]) => void;
  onUpdateProfileFavorites?: (newFavorites: FavoriteFood[]) => Promise<void>;
  readOnly?: boolean;
}

const inputClass = "h-11 w-full rounded-lg border border-white/15 bg-[#202023] px-3 text-sm text-white outline-none placeholder:text-neutral-500 focus:border-white/60 focus-visible:ring-2 focus-visible:ring-white/20";

export default function MealLogger({ loggedMeals = [], profile, onUpdateMeals, onUpdateProfileFavorites, readOnly = false }: MealLoggerProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [name, setName] = useState("");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [category, setCategory] = useState<Category>("breakfast");
  const [selectedPreset, setSelectedPreset] = useState<typeof PRESETS[number] | null>(null);
  const [servingSize, setServingSize] = useState("");

  const totals = useMemo(() => loggedMeals.reduce((sum, meal) => ({
    calories: sum.calories + meal.calories,
    protein: sum.protein + meal.proteinG,
    carbs: sum.carbs + meal.carbsG,
    fat: sum.fat + meal.fatG,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 }), [loggedMeals]);
  const targets = {
    calories: profile.calorieTargetKcal || 2000,
    protein: profile.proteinTargetG || 150,
    carbs: profile.carbTargetG || 250,
    fat: profile.fatTargetG || 70,
  };
  const remaining = Math.max(0, targets.calories - totals.calories);
  const macroEnergy = [totals.protein * 4, totals.carbs * 4, totals.fat * 9];
  const macroEnergyTotal = macroEnergy.reduce((sum, value) => sum + value, 0);
  const energyShares = macroEnergyTotal > 0 ? macroEnergy.map((value) => Math.round(value / macroEnergyTotal * 100)) : [0, 0, 0];
  if (macroEnergyTotal > 0) energyShares[2] = 100 - energyShares[0] - energyShares[1];
  const caloriePercent = Math.min(100, Math.round(totals.calories / targets.calories * 100));
  const macroRows = [
    { label: "Protein", value: totals.protein, target: targets.protein, text: "text-cyan-300", fill: "bg-cyan-400" },
    { label: "Carbs", value: totals.carbs, target: targets.carbs, text: "text-amber-300", fill: "bg-amber-400" },
    { label: "Fat", value: totals.fat, target: targets.fat, text: "text-rose-300", fill: "bg-rose-400" },
  ];

  const addMeal = (item: Omit<LoggedMealItem, "id" | "createdAt">) => {
    if (readOnly) return;
    onUpdateMeals?.([...loggedMeals, { ...item, id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`, createdAt: Timestamp.now() }]);
  };
  const selectPreset = (preset: typeof PRESETS[number]) => {
    setShowCustomForm(false);
    setSelectedPreset(preset);
    setServingSize(String(preset.base));
    setName(preset.name);
    setCalories(String(preset.calories));
    setProtein(String(preset.protein));
    setCarbs(String(preset.carbs));
    setFat(String(preset.fat));
  };
  const startCustomFood = () => {
    setSelectedPreset(null);
    setServingSize("");
    setName("");
    setCalories("");
    setProtein("");
    setCarbs("");
    setFat("");
    setShowCustomForm(true);
  };
  const updatePortion = (value: string) => {
    setServingSize(value);
    if (!selectedPreset) return;
    const scale = Number(value) / selectedPreset.base;
    if (!Number.isFinite(scale) || scale <= 0) return;
    setCalories(String(Math.round(selectedPreset.calories * scale)));
    setProtein(String(Math.round(selectedPreset.protein * scale)));
    setCarbs(String(Math.round(selectedPreset.carbs * scale)));
    setFat(String(Math.round(selectedPreset.fat * scale)));
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) return;
    const servingDescription = selectedPreset?.unit === "g"
      ? `${servingSize}g`
      : selectedPreset
        ? `${servingSize} ${selectedPreset.unit}${Number(servingSize) === 1 ? "" : "s"}`
        : "";
    const foodName = selectedPreset && (selectedPreset.unit === "g" || Number(servingSize) !== selectedPreset.base)
      ? `${selectedPreset.name} (${servingDescription})` : name.trim();
    addMeal({ name: foodName, calories: Number(calories) || 0, proteinG: Number(protein) || 0, carbsG: Number(carbs) || 0, fatG: Number(fat) || 0, category });
    setName(""); setCalories(""); setProtein(""); setCarbs(""); setFat(""); setSelectedPreset(null); setServingSize(""); setShowCustomForm(false); setShowAddForm(false);
  };
  const favorites = profile.favoriteFoods || [];

  return (
    <div className="space-y-6 sm:space-y-8">
      {!readOnly && <button type="button" onClick={() => { setShowAddForm(true); setShowLibrary(false); }} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#63d3ed] text-sm font-semibold text-[#001821] hover:bg-[#52c5df] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:hidden"><Plus className="h-4 w-4" /> Log food</button>}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)]">
        <section aria-label="Daily calories" style={{ backgroundImage: "radial-gradient(ellipse at 68% 28%, #214e67 0%, #173c51 42%, #0e2b3c 100%)" }} className="relative isolate flex min-h-[225px] h-full flex-col overflow-hidden rounded-2xl bg-[#0e2b3c] p-6 text-white sm:p-7">
          <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 h-[42%] w-[34%] rounded-bl-[3rem] border-b-[7px] border-l-[7px] border-[#1682a2]/30" />
          <div aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-7 w-[29%] rounded-tr-[2.5rem] border-r-[7px] border-t-[7px] border-[#1682a2]/35" />
          <div aria-hidden="true" className="pointer-events-none absolute bottom-0 right-[8%] h-7 w-[27%] rounded-tl-[2.5rem] border-l-[7px] border-t-[7px] border-[#1682a2]/35" />
          <div className="relative z-10 flex flex-1 flex-col">
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-base font-semibold text-white">Daily Energy</h2>
            <span className="rounded-full border border-[#19c6ed]/35 bg-[#19c6ed]/10 px-4 py-1.5 text-sm font-semibold tabular-nums text-[#19c6ed]">{caloriePercent}%</span>
          </div>
          <div className="mt-5 flex items-baseline gap-2">
            <strong className="text-[clamp(3.5rem,6vw,5.25rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums">{remaining.toLocaleString()}</strong>
            <span className="text-base font-semibold text-[#c1d2da]">kcal left</span>
          </div>
          <p className="mt-2 text-sm text-[#b3c6cf]">{totals.calories.toLocaleString()} of {targets.calories.toLocaleString()} kcal logged</p>
          {totals.calories > targets.calories && <p className="mt-1 text-sm font-medium">{(totals.calories - targets.calories).toLocaleString()} kcal above target</p>}
          <div className="mt-auto flex items-end gap-4 pt-6">
            <div className="min-w-0 flex-1">
              <div role="progressbar" aria-label="Calories logged" aria-valuenow={Math.min(totals.calories, targets.calories)} aria-valuemin={0} aria-valuemax={targets.calories} aria-valuetext={`${totals.calories.toLocaleString()} of ${targets.calories.toLocaleString()} kcal logged`} className="h-2 overflow-hidden rounded-full bg-[#3d6d81]">
                <div className="h-full rounded-full bg-[#19c6ed] transition-[width] duration-300" style={{ width: `${caloriePercent}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between gap-3 text-xs font-medium tabular-nums text-[#c1d2da]">
                <span>{totals.calories.toLocaleString()} logged</span>
                <span>{targets.calories.toLocaleString()} target</span>
              </div>
            </div>
          </div>
          </div>
        </section>
        <section aria-labelledby="macro-heading" className="rounded-2xl bg-[#18181a] p-5 sm:p-7">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="macro-heading" className="text-base font-semibold text-white">Macros</h2>
            <span className="text-sm text-neutral-400">Logged / target</span>
          </div>
          <div className="mt-5 space-y-5">
            {macroRows.map((row) => {
              const percent = Math.min(100, Math.round(row.value / row.target * 100));
              return <div key={row.label}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className={`font-medium ${row.text}`}>{row.label}</span>
                  <span className="tabular-nums text-neutral-300">{Math.round(row.value)} <span className="text-neutral-500">/ {row.target} g</span></span>
                </div>
                <div role="progressbar" aria-label={`${row.label} logged`} aria-valuenow={row.value} aria-valuemin={0} aria-valuemax={row.target} className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#343438]">
                  <div className={`h-full rounded-full ${row.fill} transition-[width] duration-300`} style={{ width: `${percent}%` }} />
                </div>
              </div>;
            })}
          </div>
          {macroEnergyTotal > 0 && <div className="mt-5 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between gap-3 text-xs text-neutral-400"><span>Energy split</span><span className="tabular-nums">P {energyShares[0]}% · C {energyShares[1]}% · F {energyShares[2]}%</span></div>
            <div role="img" aria-label={`Energy from macros: ${energyShares[0]}% protein, ${energyShares[1]}% carbs, ${energyShares[2]}% fat`} className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-[#343438]">
              {energyShares.map((share, index) => <span key={index} className={index === 0 ? "bg-cyan-400" : index === 1 ? "bg-amber-400" : "bg-rose-400"} style={{ width: `${share}%` }} />)}
            </div>
          </div>}
        </section>
      </div>

      <section aria-labelledby="food-log-heading">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="food-log-heading" className="text-xl font-semibold tracking-tight text-white">Food log</h2>
            <p className="mt-1 text-sm text-neutral-400">{loggedMeals.length === 0 ? "Nothing logged for this day yet." : `${loggedMeals.length} ${loggedMeals.length === 1 ? "entry" : "entries"} across your meals`}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/nutrition/history" className="inline-flex h-10 items-center rounded-full px-3 text-sm font-medium text-accent hover:bg-accent/10 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">History</Link>
            {!readOnly && <>
            <button type="button" onClick={() => { setShowLibrary(true); setShowAddForm(false); }} className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium text-neutral-200 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"><BookOpen className="h-4 w-4 text-accent" /> <span className="hidden sm:inline">Food library</span><span className="sm:hidden">Library</span></button>
            <button type="button" onClick={() => { setShowAddForm(true); setShowLibrary(false); }} className="hidden lg:inline-flex h-10 items-center gap-2 rounded-full bg-[#63d3ed] px-5 text-sm font-semibold text-[#001821] transition-colors hover:bg-[#52c5df] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"><Plus className="h-4 w-4" />Log food</button>
            </>}
          </div>
        </div>

        <Dialog.Root open={showAddForm && !readOnly} onOpenChange={setShowAddForm}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/75" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-[61] w-[calc(100%-32px)] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl bg-[#1b1b1e] shadow-2xl focus:outline-none">
              <form id="nutrition-log-form" onSubmit={submit} className="flex max-h-[90dvh] flex-col">
                <div className="shrink-0 px-5 pt-5 sm:px-7 sm:pt-7">
                  <div className="flex items-center justify-between">
                    <Dialog.Title className="text-lg font-semibold text-white">Log food</Dialog.Title>
                    <Dialog.Close type="button" aria-label="Close food form" className="rounded-full p-2 text-neutral-400 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><X className="h-5 w-5" /></Dialog.Close>
                  </div>
                  <Dialog.Description className="mt-1 text-sm text-neutral-400">Choose a quick food or enter your own details.</Dialog.Description>
                </div>
                <div className="min-h-0 overflow-y-auto px-5 pb-5 sm:px-7">
          <fieldset className="mt-5">
            <legend className="text-sm font-medium text-neutral-200">Quick foods</legend>
            <div className="mt-2 flex flex-wrap gap-2" aria-label="Quick foods">
              {PRESETS.map((preset) => <button key={preset.name} type="button" onClick={() => selectPreset(preset)} aria-pressed={selectedPreset?.name === preset.name} className={clsx("min-h-10 rounded-full px-4 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white", selectedPreset?.name === preset.name ? "bg-accent text-neutral-950" : "bg-[#303034] text-neutral-200 hover:bg-[#414146]")}>{preset.name}</button>)}
            </div>
          </fieldset>
          {selectedPreset && !showCustomForm && <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-end">
            <div className="rounded-xl bg-[#29292d] p-4">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-white">{selectedPreset.name}</h3><p className="mt-2 text-sm text-neutral-400">P {protein || 0}g · C {carbs || 0}g · F {fat || 0}g</p></div><span className="shrink-0 text-sm font-medium tabular-nums text-accent">{calories || 0} kcal</span></div>
              <button type="button" onClick={() => setShowCustomForm(true)} className="mt-3 text-sm font-medium text-neutral-300 underline underline-offset-4 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">Adjust details</button>
            </div>
            <label className="block text-sm text-neutral-200">{selectedPreset.unit === "g" ? "Portion (grams)" : `Portion (${selectedPreset.unit}s)`}<input type="number" min={selectedPreset.unit === "g" ? 1 : 0.25} step={selectedPreset.unit === "g" ? 1 : 0.25} value={servingSize} onChange={(event) => updatePortion(event.target.value)} className={`${inputClass} mt-2`} /></label>
          </div>}
          {!selectedPreset && !showCustomForm && <button type="button" onClick={startCustomFood} className="mt-5 min-h-11 rounded-full border border-white/15 px-4 text-sm font-medium text-neutral-200 transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">Enter custom food</button>}
          {showCustomForm && <div className="mt-5">
            <div className="mb-4 flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-neutral-200">Food details</h3><button type="button" onClick={() => { setSelectedPreset(null); setServingSize(""); setName(""); setCalories(""); setProtein(""); setCarbs(""); setFat(""); setShowCustomForm(false); }} className="text-sm text-neutral-400 underline underline-offset-4 hover:text-white">Back to quick foods</button></div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-sm text-neutral-200 sm:col-span-2 lg:col-span-4">Food name<input required value={name} onChange={(event) => { setName(event.target.value); setSelectedPreset(null); }} placeholder="e.g. Oatmeal" className={`${inputClass} mt-2`} /></label>
              {[{ label: "Calories", value: calories, set: setCalories, unit: "kcal", required: true }, { label: "Protein", value: protein, set: setProtein, unit: "g" }, { label: "Carbs", value: carbs, set: setCarbs, unit: "g" }, { label: "Fat", value: fat, set: setFat, unit: "g" }].map((field) => <label key={field.label} className="text-sm text-neutral-200">{field.label} <span className="text-neutral-500">({field.unit})</span><input type="number" min="0" step="any" required={field.required} value={field.value} onChange={(event) => { field.set(event.target.value); setSelectedPreset(null); }} placeholder="0" className={`${inputClass} mt-2`} /></label>)}
            </div>
          </div>}
                </div>
          <div className="flex shrink-0 flex-wrap items-end justify-between gap-4 border-t border-white/10 bg-[#1b1b1e] px-5 py-4 sm:px-7">
            <fieldset><legend className="mb-2 text-sm text-neutral-200">Meal</legend><div className="flex flex-wrap gap-2">{CATEGORIES.map((item) => <button key={item.key} type="button" onClick={() => setCategory(item.key)} aria-pressed={category === item.key} className={clsx("rounded-full px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-white", category === item.key ? "bg-accent text-neutral-950" : "bg-[#303034] text-neutral-200 hover:bg-[#414146]")}>{item.label}</button>)}</div></fieldset>
            <button type="submit" disabled={!name.trim() || !calories.trim()} className="h-10 rounded-full bg-accent px-6 text-sm font-semibold text-neutral-950 hover:bg-accent/85 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Add to log</button>
          </div>
              </form>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        <div className="grid gap-3 lg:grid-cols-2">
          {CATEGORIES.map((item) => {
            const meals = loggedMeals.filter((meal) => meal.category === item.key);
            const subtotal = meals.reduce((sum, meal) => sum + meal.calories, 0);
            return <section key={item.key} aria-label={item.label} className="min-h-[145px] rounded-2xl bg-[#18181a] p-5 sm:p-6">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-base font-semibold text-white">{item.label}</h3>
                <span className={`text-sm tabular-nums ${subtotal > 0 ? "text-accent" : "text-neutral-400"}`}>{subtotal.toLocaleString()} kcal</span>
              </div>
              {meals.length === 0 ? <p className="mt-6 text-sm text-neutral-500">No food logged</p> : <ul className="mt-3 divide-y divide-white/10">{meals.map((meal) => <li key={meal.id} className="flex items-center gap-3 py-3 first:pt-1">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-neutral-100">{meal.name}</p><p className="mt-1 text-xs text-neutral-400">P {meal.proteinG}g · C {meal.carbsG}g · F {meal.fatG}g</p></div>
                <span className="shrink-0 text-sm tabular-nums text-neutral-200">{meal.calories} kcal</span>
                {!readOnly && <button type="button" onClick={() => onUpdateMeals?.(loggedMeals.filter((entry) => entry.id !== meal.id))} aria-label={`Delete ${meal.name}`} className="rounded-full p-2 text-neutral-500 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><Trash2 className="h-4 w-4" /></button>}
              </li>)}</ul>}
            </section>;
          })}
        </div>
      </section>
      <FoodLibraryModal open={showLibrary} onClose={() => setShowLibrary(false)} favorites={favorites} onAddMealItem={addMeal} onSaveFavorite={async (favorite) => { if (!readOnly) await onUpdateProfileFavorites?.([...favorites, favorite]); }} onDeleteFavorite={async (id) => { if (!readOnly) await onUpdateProfileFavorites?.(favorites.filter((favorite) => favorite.id !== id)); }} />
    </div>
  );
}
