"use client";

import { useMemo, useState } from "react";
import { serverTimestamp, setDoc } from "firebase/firestore";
import {
  Car,
  Clapperboard,
  HeartPulse,
  House,
  Lightbulb,
  LoaderCircle,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Utensils,
} from "lucide-react";

import type { BudgetDoc, Profile } from "@/lib/db/types";
import { budgetPath } from "@/lib/db/paths";
import { displayCategory, listExpenseCategories } from "@/lib/money/categories";
import { formatCurrencyAmount } from "@/lib/money/currency";

type BudgetRow = { id: string; data: BudgetDoc };

const SUGGESTED_CATEGORIES = ["food", "transport", "groceries", "utilities"];
const CATEGORY_ICONS = {
  food: Utensils,
  groceries: ShoppingCart,
  transport: Car,
  rent: House,
  utilities: Lightbulb,
  subscriptions: Receipt,
  entertainment: Clapperboard,
  health: HeartPulse,
  shopping: ShoppingBag,
  savings: PiggyBank,
  other: Tag,
} as const;

interface CategoryBudgetSectionProps {
  uid: string;
  activeBudget: BudgetRow | null;
  profile: Profile | null;
  spendByCategory: Map<string, number>;
  currency: string;
  hideAmounts: boolean;
}

function formatMoney(minor: number, currency: string, hideAmounts: boolean): string {
  return formatCurrencyAmount(minor / 100, currency, 2, hideAmounts);
}

function categoryIcon(categoryId: string) {
  return CATEGORY_ICONS[categoryId as keyof typeof CATEGORY_ICONS] ?? Tag;
}

export default function CategoryBudgetSection({
  uid,
  activeBudget,
  profile,
  spendByCategory,
  currency,
  hideAmounts,
}: CategoryBudgetSectionProps) {
  const categoryOptions = useMemo(() => listExpenseCategories(profile), [profile]);
  const legacyBudgets = profile?.budgets ?? {};
  const categoryBudgets = activeBudget?.data.categoryBudgetsMinor ?? legacyBudgets;
  const totalBudgetMinor = activeBudget?.data.amountMinor ?? 0;

  const visibleCategoryIds = useMemo(() => {
    const ids = new Set<string>([
      ...Object.keys(categoryBudgets).filter((id) => id !== "__monthly_total"),
      ...spendByCategory.keys(),
      ...SUGGESTED_CATEGORIES,
    ]);
    const known = categoryOptions.filter((category) => ids.has(category.id)).map((category) => category.id);
    const customOrLegacy = Array.from(ids)
      .filter((id) => !categoryOptions.some((category) => category.id === id))
      .sort((left, right) => left.localeCompare(right));
    return [...known, ...customOrLegacy];
  }, [categoryBudgets, categoryOptions, spendByCategory]);

  const assignedBudgetMinor = Object.entries(categoryBudgets).reduce((total, [categoryId, amount]) => {
    if (categoryId === "__monthly_total" || !Number.isFinite(amount)) return total;
    return total + amount;
  }, 0);
  const unassignedMinor = totalBudgetMinor - assignedBudgetMinor;

  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newCategoryId, setNewCategoryId] = useState("");
  const [extraCategoryIds, setExtraCategoryIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEditing = () => {
    setDrafts(
      Object.fromEntries(
        visibleCategoryIds.map((categoryId) => {
          const amount = categoryBudgets[categoryId];
          return [categoryId, amount > 0 ? String(amount / 100) : ""];
        }),
      ),
    );
    setExtraCategoryIds([]);
    setError(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setDrafts({});
    setExtraCategoryIds([]);
    setError(null);
  };

  const addCategory = () => {
    if (!newCategoryId) return;
    setDrafts((current) => ({ ...current, [newCategoryId]: "" }));
    setExtraCategoryIds((current) => [...current, newCategoryId]);
    setNewCategoryId("");
  };

  const saveAllocations = async () => {
    if (!uid || !activeBudget) return;

    const next: Record<string, number> = {};
    for (const [categoryId, rawAmount] of Object.entries(drafts)) {
      const trimmed = rawAmount.trim();
      if (!trimmed) continue;
      const amount = Number(trimmed);
      const amountMinor = Math.round(amount * 100);
      if (!Number.isFinite(amount) || amount < 0 || amountMinor > 100_000_000) {
        setError(`Enter a valid limit for ${displayCategory(categoryId)}.`);
        return;
      }
      if (amountMinor > 0) next[categoryId] = amountMinor;
    }

    setSaving(true);
    setError(null);
    try {
      await setDoc(
        budgetPath(uid, activeBudget.id),
        {
          categoryBudgetsMinor: next,
          updatedAt: serverTimestamp(),
        } as Partial<BudgetDoc>,
        { merge: true },
      );
      setEditing(false);
      setExtraCategoryIds([]);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save category limits.");
    } finally {
      setSaving(false);
    }
  };

  const categoriesToShow = [...visibleCategoryIds, ...extraCategoryIds];
  const unallocatedCategories = categoryOptions.filter(
    (category) => !categoriesToShow.includes(category.id),
  );

  return (
    <section className="rounded-xl border border-border bg-neutral-900/40 p-4 sm:p-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-neutral-100">Category plan</h3>
          <p className="mt-1 text-xs text-muted">
            Set a limit for the categories you want to track this period.
          </p>
        </div>
        {activeBudget && !editing ? (
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex h-9 items-center justify-center gap-2 self-start rounded-lg border border-border bg-neutral-800 px-3 text-xs font-semibold text-neutral-100 transition hover:border-neutral-600"
          >
            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
            Edit allocations
          </button>
        ) : null}
      </header>

      {!activeBudget ? (
        <div className="mt-4 rounded-lg border border-border/60 px-4 py-5 text-sm text-muted">
          Create a budget period first. You can then set limits for Food, Transport, and other categories.
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-y border-border py-3 text-xs">
            <span className="text-muted">
              {formatMoney(assignedBudgetMinor, currency, hideAmounts)} allocated
            </span>
            <span className={unassignedMinor < 0 ? "font-semibold text-rose-300" : "text-muted"}>
              {unassignedMinor < 0
                ? `${formatMoney(Math.abs(unassignedMinor), currency, hideAmounts)} over total`
                : `${formatMoney(unassignedMinor, currency, hideAmounts)} unassigned`}
            </span>
            <span className="font-semibold text-neutral-100">
              {formatMoney(totalBudgetMinor, currency, hideAmounts)} total
            </span>
          </div>

          <div className="mt-1 divide-y divide-border/70">
            {categoriesToShow.map((categoryId) => {
              const Icon = categoryIcon(categoryId);
              const spentMinor = spendByCategory.get(categoryId) ?? 0;
              const limitMinor = categoryBudgets[categoryId] ?? 0;
              const isOverLimit = limitMinor > 0 && spentMinor > limitMinor;
              const progress = limitMinor > 0 ? Math.min(100, Math.round((spentMinor / limitMinor) * 100)) : 0;

              return (
                <div key={categoryId} className="grid gap-3 py-3 sm:grid-cols-[minmax(140px,1fr)_minmax(130px,1.5fr)_minmax(150px,1fr)] sm:items-center">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-neutral-950/50 text-muted">
                      <Icon aria-hidden="true" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-neutral-100">{displayCategory(categoryId)}</p>
                      <p className="text-[11px] text-muted">
                        {formatMoney(spentMinor, currency, hideAmounts)} spent
                      </p>
                    </div>
                  </div>

                  {editing ? (
                    <label className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 text-[11px] text-muted">Limit</span>
                      <span className="relative min-w-0 flex-1">
                        <span aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted">
                          {currency === "PHP" ? "₱" : currency === "USD" ? "$" : currency}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          value={drafts[categoryId] ?? ""}
                          onChange={(event) => setDrafts((current) => ({ ...current, [categoryId]: event.target.value }))}
                          aria-label={`${displayCategory(categoryId)} spending limit`}
                          placeholder="Not set"
                          className="w-full rounded-md border border-border bg-neutral-950 px-2.5 py-2 pl-8 text-xs text-neutral-100 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                        />
                      </span>
                    </label>
                  ) : (
                    <div className="min-w-0">
                      {limitMinor > 0 ? (
                        <>
                          <div
                            role="progressbar"
                            aria-label={`${displayCategory(categoryId)} budget used`}
                            aria-valuemin={0}
                            aria-valuemax={limitMinor}
                            aria-valuenow={Math.min(spentMinor, limitMinor)}
                            className="h-2 overflow-hidden rounded-full bg-neutral-800"
                          >
                            <div
                              className={`h-full rounded-full ${isOverLimit ? "bg-rose-400" : "bg-accent"}`}
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                          <p className="mt-1.5 text-[11px] text-muted">
                            {formatMoney(spentMinor, currency, hideAmounts)} of {formatMoney(limitMinor, currency, hideAmounts)}
                          </p>
                        </>
                      ) : (
                        <p className="text-[11px] text-muted">{formatMoney(spentMinor, currency, hideAmounts)} spent · No limit set</p>
                      )}
                    </div>
                  )}

                  <p className={`text-right text-xs font-semibold tabular-nums ${isOverLimit ? "text-rose-300" : limitMinor > 0 ? "text-accent" : "text-muted"}`}>
                    {limitMinor > 0
                      ? isOverLimit
                        ? `${formatMoney(spentMinor - limitMinor, currency, hideAmounts)} over`
                        : `${formatMoney(limitMinor - spentMinor, currency, hideAmounts)} left`
                      : "Not budgeted"}
                  </p>
                </div>
              );
            })}
          </div>

          {editing ? (
            <div className="mt-3 space-y-3 border-t border-border pt-4">
              {unallocatedCategories.length > 0 ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <label className="sr-only" htmlFor="add-budget-category">Category to add</label>
                  <select
                    id="add-budget-category"
                    value={newCategoryId}
                    onChange={(event) => setNewCategoryId(event.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-border bg-neutral-950 px-3 py-2 text-xs text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="">Choose a category to add</option>
                    {unallocatedCategories.map((category) => (
                      <option key={category.id} value={category.id}>{category.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={addCategory}
                    disabled={!newCategoryId}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-neutral-800 px-3 text-xs font-semibold text-neutral-100 transition hover:border-neutral-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    Add category
                  </button>
                </div>
              ) : null}

              {error ? (
                <p role="alert" className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>
              ) : null}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={cancelEditing}
                  disabled={saving}
                  className="h-9 rounded-lg border border-border px-3 text-xs font-semibold text-neutral-200 transition hover:bg-neutral-800 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void saveAllocations()}
                  disabled={saving}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> : null}
                  {saving ? "Saving…" : "Save allocations"}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={startEditing}
              className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-border text-xs font-semibold text-accent transition hover:bg-neutral-800/70"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add category
            </button>
          )}
        </>
      )}
    </section>
  );
}
