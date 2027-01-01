import type { BudgetDoc, Profile } from "@/lib/db/types";

/** Kept beside the limits by an old version of the app. Not a category. */
const TOTAL_KEY = "__monthly_total";

/** Each category's limit for this budget, in minor units. */
export function categoryLimits(
  budget: BudgetDoc | null | undefined,
  profile: Profile | null,
): Record<string, number> {
  // Budgets made before limits had a period fall back to the profile's.
  const saved = budget?.categoryBudgetsMinor ?? profile?.budgets ?? {};
  return Object.fromEntries(
    Object.entries(saved).filter(([id, amount]) => id !== TOTAL_KEY && Number.isFinite(amount)),
  );
}

export interface LimitLeft {
  categoryId: string;
  /** Below zero when more was spent than the limit. */
  leftMinor: number;
}

/** What is left of every limit, the one closest to running out first. */
export function limitsByNeed(
  limits: Record<string, number>,
  spendByCategory: ReadonlyMap<string, number>,
): LimitLeft[] {
  return Object.entries(limits)
    .filter(([, limitMinor]) => limitMinor > 0)
    .map(([categoryId, limitMinor]) => {
      const spentMinor = spendByCategory.get(categoryId) ?? 0;
      return { categoryId, leftMinor: limitMinor - spentMinor, used: spentMinor / limitMinor };
    })
    .sort((a, b) => b.used - a.used || a.categoryId.localeCompare(b.categoryId))
    .map(({ categoryId, leftMinor }) => ({ categoryId, leftMinor }));
}
