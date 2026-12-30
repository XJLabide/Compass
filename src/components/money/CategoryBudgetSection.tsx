"use client";

import { useMemo, useState } from "react";
import { serverTimestamp, setDoc } from "firebase/firestore";

import Card, { CARD_LINK_CLASS, InlineError } from "@/components/ui/Card";
import { SelectField, TextField } from "@/components/ui/Field";
import MeterRow from "@/components/ui/MeterRow";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import type { BudgetDoc, Profile } from "@/lib/db/types";
import { budgetPath } from "@/lib/db/paths";
import { displayCategory, listExpenseCategories } from "@/lib/money/categories";
import { formatMinorMoney } from "@/lib/money/currency";

type BudgetRow = { id: string; data: BudgetDoc };

const SUGGESTED_CATEGORIES = ["food", "transport", "groceries", "utilities"];

interface CategoryBudgetSectionProps {
  uid: string;
  activeBudget: BudgetRow | null;
  profile: Profile | null;
  spendByCategory: Map<string, number>;
  currency: string;
  hideAmounts: boolean;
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

  if (!activeBudget) return null;

  const money = (minor: number) => formatMinorMoney(minor, currency, hideAmounts);
  // Suggestions with no limit and no spending only show while editing.
  const tracked = visibleCategoryIds.filter(
    (id) => (categoryBudgets[id] ?? 0) > 0 || (spendByCategory.get(id) ?? 0) > 0,
  );

  return (
    <Card
      id="category-limits"
      title="Category limits"
      action={
        <button type="button" onClick={startEditing} className={CARD_LINK_CLASS}>
          Edit limits
        </button>
      }
    >
      <p className="break-words text-sm tabular-nums text-neutral-400">
        {money(assignedBudgetMinor)} of {money(totalBudgetMinor)} assigned,{" "}
        <span className={unassignedMinor < 0 ? "text-rose-300" : undefined}>
          {unassignedMinor < 0
            ? `${money(Math.abs(unassignedMinor))} over the total`
            : `${money(unassignedMinor)} unassigned`}
        </span>
      </p>

      {tracked.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-400">
          Set a limit for food, transport or anything else you want to keep an eye on.
        </p>
      ) : (
        <ul className="mt-4 grid gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-1">
          {tracked.map((id) => {
            const spentMinor = spendByCategory.get(id) ?? 0;
            const limitMinor = categoryBudgets[id] ?? 0;
            const leftMinor = limitMinor - spentMinor;
            const isOver = limitMinor > 0 && leftMinor < 0;
            return (
              <li key={id}>
                {limitMinor > 0 ? (
                  <>
                    <MeterRow
                      label={displayCategory(id)}
                      value={`${money(spentMinor)} of ${money(limitMinor)}`}
                      share={spentMinor / limitMinor}
                      barClass={isOver ? "bg-rose-400" : "bg-accent"}
                    />
                    <p
                      className={`mt-1.5 text-sm tabular-nums ${isOver ? "text-rose-300" : "text-neutral-400"}`}
                    >
                      {money(Math.abs(leftMinor))} {isOver ? "over" : "left"}
                    </p>
                  </>
                ) : (
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="line-clamp-2 min-w-0 break-words text-neutral-100">
                      {displayCategory(id)}
                      <span className="block text-neutral-400">No limit</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-neutral-400">
                      {money(spentMinor)} spent
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <PageDialog
        open={editing}
        onOpenChange={(open) => {
          if (!open && !saving) cancelEditing();
        }}
        title="Category limits"
        description="Leave one blank to track it without a limit."
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void saveAllocations();
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <PageDialogBody>
            <div className="grid gap-x-3 gap-y-4 pt-1 sm:grid-cols-2">
              {categoriesToShow.map((id) => (
                <TextField
                  key={id}
                  id={`limit-${id}`}
                  label={displayCategory(id)}
                  unit={currency}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder="No limit"
                  className="tabular-nums"
                  value={drafts[id] ?? ""}
                  onChange={(event) =>
                    setDrafts((current) => ({ ...current, [id]: event.target.value }))
                  }
                />
              ))}
            </div>
            {unallocatedCategories.length > 0 ? (
              <div className="mt-5 flex items-end gap-2 border-t border-white/10 pt-4">
                <div className="min-w-0 flex-1">
                  <SelectField
                    id="add-budget-category"
                    label="Another category"
                    value={newCategoryId}
                    onChange={(event) => setNewCategoryId(event.target.value)}
                  >
                    <option value="">Choose one</option>
                    {unallocatedCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.label}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <button
                  type="button"
                  onClick={addCategory}
                  disabled={!newCategoryId}
                  className={CARD_BUTTON_CLASS}
                >
                  Add
                </button>
              </div>
            ) : null}
          </PageDialogBody>
          <PageDialogFooter>
            <button type="submit" disabled={saving} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
              {saving ? "Saving..." : "Save limits"}
            </button>
            <InlineError>{error}</InlineError>
          </PageDialogFooter>
        </form>
      </PageDialog>
    </Card>
  );
}
