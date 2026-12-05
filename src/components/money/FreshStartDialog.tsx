"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { CalendarDays, LoaderCircle, RotateCcw, X } from "lucide-react";

import { useBodyScrollLock } from "@/lib/ui/useBodyScrollLock";
import {
  accountPath,
  accountsPath,
  budgetPath,
  budgetsPath,
} from "@/lib/db/paths";
import type { AccountBalanceDoc, BudgetDoc } from "@/lib/db/types";
import { getFirebaseDb } from "@/lib/firebase";
import { formatCurrencyAmount, getCurrencySymbol } from "@/lib/money/currency";

type BudgetRow = { id: string; data: BudgetDoc };
type AccountRow = { id: string; data: AccountBalanceDoc };
type BudgetMode = "allowance" | "monthly";

interface FreshStartDialogProps {
  uid: string;
  today: string;
  userCurrency: string;
  hideAmounts: boolean;
  budgets: BudgetRow[];
  activeBudget: BudgetRow | null;
  defaultCategoryBudgets?: Record<string, number>;
  onClose: () => void;
  onComplete: () => void;
}

function addDays(localDate: string, days: number): string {
  const date = new Date(`${localDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function monthEndFor(localDate: string): string {
  const [year, month] = localDate.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function defaultEndDate(today: string, mode: BudgetMode, activeBudget: BudgetRow | null): string {
  if (activeBudget && activeBudget.data.endDate >= today) {
    return activeBudget.data.endDate;
  }
  return mode === "monthly" ? monthEndFor(today) : addDays(today, 6);
}

function budgetName(mode: BudgetMode, startDate: string, endDate: string): string {
  return mode === "monthly"
    ? `${startDate.slice(0, 7)} monthly budget`
    : `${startDate} to ${endDate} allowance`;
}

export default function FreshStartDialog({
  uid,
  today,
  userCurrency,
  hideAmounts,
  budgets,
  activeBudget,
  defaultCategoryBudgets,
  onClose,
  onComplete,
}: FreshStartDialogProps) {
  const initialMode = activeBudget?.data.mode ?? "allowance";
  const [mode, setMode] = useState<BudgetMode>(initialMode);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(defaultEndDate(today, initialMode, activeBudget));
  const [budgetAmount, setBudgetAmount] = useState(
    activeBudget ? String(activeBudget.data.amountMinor / 100) : "",
  );
  const [updateBalances, setUpdateBalances] = useState(false);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [accountAmounts, setAccountAmounts] = useState<Record<string, string>>({});
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useBodyScrollLock(true);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving]);

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    setAccountsError(null);
    try {
      const snapshot = await getDocs(accountsPath(uid));
      const nextAccounts = snapshot.docs.map((account) => ({
        id: account.id,
        data: account.data(),
      }));
      setAccounts(nextAccounts);
      setAccountsLoaded(true);
    } catch (accountError) {
      setAccountsError(
        accountError instanceof Error
          ? accountError.message
          : "Could not load your accounts.",
      );
    } finally {
      setLoadingAccounts(false);
    }
  }, [uid]);

  const handleModeChange = (nextMode: BudgetMode) => {
    setMode(nextMode);
    if (nextMode === "monthly") {
      setEndDate(monthEndFor(startDate));
    } else if (endDate < startDate) {
      setEndDate(addDays(startDate, 6));
    }
  };

  const handleStartDateChange = (nextStartDate: string) => {
    setStartDate(nextStartDate);
    if (mode === "monthly") {
      setEndDate(monthEndFor(nextStartDate));
    } else if (endDate < nextStartDate) {
      setEndDate(addDays(nextStartDate, 6));
    }
  };

  const handleUpdateBalancesChange = (checked: boolean) => {
    setUpdateBalances(checked);
    if (checked && !accountsLoaded && !loadingAccounts) void loadAccounts();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (startDate > today) {
      setError("Choose a start date that is today or earlier.");
      return;
    }
    if (endDate < startDate) {
      setError("The period end date must be on or after its start date.");
      return;
    }

    const parsedBudget = Number(budgetAmount);
    if (!Number.isFinite(parsedBudget) || parsedBudget < 0) {
      setError("Enter a valid budget amount.");
      return;
    }

    const accountUpdates: Array<{ id: string; balanceMinor: number }> = [];
    if (updateBalances) {
      if (!accountsLoaded) {
        setError("Wait for your account list to finish loading, or turn off account balance updates.");
        return;
      }

      for (const account of accounts) {
        const rawAmount = accountAmounts[account.id]?.trim();
        if (!rawAmount) continue;
        const amount = Number(rawAmount);
        if (!Number.isFinite(amount)) {
          setError(`Enter a valid balance for ${account.data.name}.`);
          return;
        }
        accountUpdates.push({
          id: account.id,
          balanceMinor: Math.round(amount * 100),
        });
      }
    }

    setSaving(true);
    try {
      const batch = writeBatch(getFirebaseDb());
      const now = serverTimestamp();
      const previousEndDate = addDays(startDate, -1);
      const inheritedCategoryBudgets = activeBudget?.data.categoryBudgetsMinor ?? defaultCategoryBudgets;
      const categoryBudgetsMinor = inheritedCategoryBudgets
        ? Object.fromEntries(
            Object.entries(inheritedCategoryBudgets).filter(
              ([categoryId, amount]) => categoryId !== "__monthly_total" && Number.isFinite(amount) && amount > 0,
            ),
          )
        : undefined;

      for (const budget of budgets) {
        if (!budget.data.active) continue;
        const shouldCloseDateRange =
          startDate > budget.data.startDate && startDate <= budget.data.endDate;
        batch.update(budgetPath(uid, budget.id), {
          active: false,
          updatedAt: now,
          ...(shouldCloseDateRange ? { endDate: previousEndDate } : {}),
        });
      }

      const nextBudget = doc(budgetsPath(uid));
      batch.set(nextBudget, {
        name: budgetName(mode, startDate, endDate),
        mode,
        amountMinor: Math.round(parsedBudget * 100),
        currency: userCurrency,
        startDate,
        endDate,
        active: true,
        ...(inheritedCategoryBudgets ? { categoryBudgetsMinor: categoryBudgetsMinor ?? {} } : {}),
        createdAt: now,
        updatedAt: now,
      } as BudgetDoc);

      for (const account of accountUpdates) {
        batch.update(accountPath(uid, account.id), {
          balanceMinor: account.balanceMinor,
          updatedAt: now,
        });
      }

      await batch.commit();
      onComplete();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not start a new finance period.");
      setSaving(false);
    }
  };

  return (
    <div className="ui-modal-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fresh-start-title"
        aria-describedby="fresh-start-description"
        className="ui-centered-panel w-full max-w-xl overflow-y-auto rounded-t-2xl border border-border bg-panel shadow-2xl sm:max-h-[min(90dvh,760px)] sm:rounded-2xl"
      >
        <form onSubmit={handleSubmit}>
          <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <h2 id="fresh-start-title" className="text-base font-semibold text-neutral-100">
                  Start fresh
                </h2>
                <p id="fresh-start-description" className="mt-1 max-w-prose text-xs leading-relaxed text-muted">
                  Start a new spending period from a date you trust. Your past transactions stay in history.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Close"
              className="rounded-md p-1.5 text-muted transition hover:bg-neutral-800 hover:text-neutral-100 disabled:opacity-50"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </header>

          <div className="space-y-5 px-5 py-5 sm:px-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fresh-start-date" className="text-xs font-medium text-neutral-200">
                  Start date
                </label>
                <div className="relative mt-1.5">
                  <CalendarDays aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    id="fresh-start-date"
                    type="date"
                    required
                    max={today}
                    value={startDate}
                    onChange={(event) => handleStartDateChange(event.target.value)}
                    className="w-full rounded-lg border border-border bg-neutral-900 px-3 py-2.5 pl-9 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="fresh-budget-mode" className="text-xs font-medium text-neutral-200">
                  Period type
                </label>
                <select
                  id="fresh-budget-mode"
                  value={mode}
                  onChange={(event) => handleModeChange(event.target.value as BudgetMode)}
                  className="mt-1.5 w-full rounded-lg border border-border bg-neutral-900 px-3 py-2.5 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="allowance">Allowance cycle</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>

              <div>
                <label htmlFor="fresh-budget-amount" className="text-xs font-medium text-neutral-200">
                  Budget for this period ({getCurrencySymbol(userCurrency)})
                </label>
                <input
                  id="fresh-budget-amount"
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={budgetAmount}
                  onChange={(event) => setBudgetAmount(event.target.value)}
                  placeholder="0.00"
                  className="mt-1.5 w-full rounded-lg border border-border bg-neutral-900 px-3 py-2.5 text-sm text-neutral-100 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div>
                <label htmlFor="fresh-end-date" className="text-xs font-medium text-neutral-200">
                  Period ends
                </label>
                <input
                  id="fresh-end-date"
                  type="date"
                  required
                  min={startDate}
                  value={endDate}
                  disabled={mode === "monthly"}
                  onChange={(event) => setEndDate(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-border bg-neutral-900 px-3 py-2.5 text-sm text-neutral-100 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>

            {mode === "monthly" ? (
              <p className="-mt-3 text-[11px] leading-relaxed text-muted">
                This period runs from the chosen start date through the end of that month.
              </p>
            ) : null}

            <div className="border-y border-border py-4">
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-neutral-200">
                <input
                  type="checkbox"
                  checked={updateBalances}
                  onChange={(event) => handleUpdateBalancesChange(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border bg-neutral-900 accent-accent focus:ring-accent"
                />
                <span>
                  <span className="block text-xs font-semibold">Also update account balances</span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-muted">
                    Enter verified balances for any accounts you want to correct. Leave the rest unchanged.
                  </span>
                </span>
              </label>

              {updateBalances ? (
                <div className="mt-4 space-y-3 pl-6">
                  {loadingAccounts ? (
                    <p className="flex items-center gap-2 text-xs text-muted">
                      <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                      Loading accounts…
                    </p>
                  ) : accountsError ? (
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                      <span>Could not load accounts: {accountsError}</span>
                      <button type="button" onClick={() => void loadAccounts()} className="font-semibold underline underline-offset-2">
                        Retry
                      </button>
                    </div>
                  ) : accounts.length === 0 ? (
                    <p className="text-xs text-muted">No accounts yet. You can add balances later in the Accounts tab.</p>
                  ) : (
                    <div className="max-h-56 space-y-3 overflow-y-auto pr-1">
                      {accounts.map((account) => {
                        const currency = account.data.currency || userCurrency;
                        return (
                          <div key={account.id} className="grid gap-1.5 sm:grid-cols-[1fr_13rem] sm:items-center">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-neutral-100">{account.data.name}</p>
                              <p className="text-[10px] capitalize text-muted">
                                {account.data.type} · currently {formatCurrencyAmount(account.data.balanceMinor / 100, currency, 2, hideAmounts)}
                              </p>
                            </div>
                            <label className="sr-only" htmlFor={`fresh-account-${account.id}`}>
                              Verified balance for {account.data.name} in {currency}
                            </label>
                            <div className="relative">
                              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted">
                                {getCurrencySymbol(currency)}
                              </span>
                              <input
                                id={`fresh-account-${account.id}`}
                                type="number"
                                step="any"
                                inputMode="decimal"
                                value={accountAmounts[account.id] ?? ""}
                                onChange={(event) => setAccountAmounts((current) => ({ ...current, [account.id]: event.target.value }))}
                                placeholder="Verified balance"
                                className="w-full rounded-lg border border-border bg-neutral-900 py-2 pl-8 pr-3 text-xs text-neutral-100 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <p className="text-xs leading-relaxed text-muted">
              Spending totals for the new period use transactions dated from {startDate} through {endDate}. Earlier transactions stay available under All Transactions. Add any remembered missing entries dated within this period to include them in its totals.
            </p>

            {error ? (
              <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-300">
                {error}
              </div>
            ) : null}
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-border bg-neutral-900/40 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-10 rounded-lg border border-border px-4 text-xs font-semibold text-neutral-200 transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || (updateBalances && loadingAccounts)}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-xs font-semibold text-accent-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : null}
              {saving ? "Starting…" : "Start Fresh"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
