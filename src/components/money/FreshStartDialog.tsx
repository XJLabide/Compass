"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";

import { InlineError } from "@/components/ui/Card";
import { SelectField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import {
  accountPath,
  accountsPath,
  budgetPath,
  budgetsPath,
} from "@/lib/db/paths";
import type { AccountBalanceDoc, BudgetDoc } from "@/lib/db/types";
import { getFirebaseDb } from "@/lib/firebase";
import { formatMinorMoney } from "@/lib/money/currency";
import { monthDay } from "@/lib/today/dates";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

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
    <PageDialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      title="Start fresh"
      description="Begin a new budget period from a date you trust. Past transactions stay in your history."
    >
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <PageDialogBody>
          <div className="space-y-4 pt-1">
            <TextField
              id="fresh-budget-amount"
              label="Budget for this period"
              unit={userCurrency}
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              required
              placeholder="0.00"
              className="tabular-nums"
              value={budgetAmount}
              onChange={(event) => setBudgetAmount(event.target.value)}
            />
            <SelectField
              id="fresh-budget-mode"
              label="Period type"
              value={mode}
              onChange={(event) => handleModeChange(event.target.value as BudgetMode)}
            >
              <option value="allowance">Allowance cycle</option>
              <option value="monthly">Monthly</option>
            </SelectField>
            <div className="grid grid-cols-2 gap-3">
              <TextField
                id="fresh-start-date"
                label="Start date"
                type="date"
                required
                max={today}
                className="cashflow-date-input [color-scheme:dark]"
                value={startDate}
                onChange={(event) => handleStartDateChange(event.target.value)}
              />
              <TextField
                id="fresh-end-date"
                label="Period ends"
                type="date"
                required
                min={startDate}
                disabled={mode === "monthly"}
                className="cashflow-date-input [color-scheme:dark] disabled:cursor-not-allowed disabled:opacity-60"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </div>
            <p className="text-sm text-neutral-400">
              {mode === "monthly" ? "Monthly periods end with the month. " : ""}
              Expenses dated {monthDay(startDate)} to {monthDay(endDate)} count toward this budget,
              including any you add later.
            </p>

            <div className="border-t border-white/10 pt-2">
              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={updateBalances}
                  onChange={(event) => handleUpdateBalancesChange(event.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
                />
                <span className="text-neutral-100">
                  Also update account balances
                  <span className="mt-0.5 block text-neutral-400">
                    Enter the real balance of any account you want to correct. Blank ones stay as
                    they are.
                  </span>
                </span>
              </label>

              {updateBalances ? (
                loadingAccounts ? (
                  <p role="status" className="py-2 text-sm text-neutral-400">
                    Loading accounts...
                  </p>
                ) : accountsError ? (
                  <>
                    <InlineError>Couldn&apos;t load your accounts.</InlineError>
                    <button
                      type="button"
                      onClick={() => void loadAccounts()}
                      className={`${CARD_BUTTON_CLASS} mt-3`}
                    >
                      Try again
                    </button>
                  </>
                ) : accounts.length === 0 ? (
                  <p className="py-2 text-sm text-neutral-400">
                    No accounts yet. You can add them later in Accounts.
                  </p>
                ) : (
                  <div className="mt-2 space-y-4">
                    {accounts.map(({ id, data }) => {
                      const currency = data.currency || userCurrency;
                      return (
                        <div key={id}>
                          <TextField
                            id={`fresh-account-${id}`}
                            label={data.name}
                            unit={currency}
                            type="number"
                            inputMode="decimal"
                            step="any"
                            placeholder="Real balance"
                            className="tabular-nums"
                            value={accountAmounts[id] ?? ""}
                            onChange={(event) =>
                              setAccountAmounts((current) => ({
                                ...current,
                                [id]: event.target.value,
                              }))
                            }
                          />
                          <p className="mt-1 text-xs tabular-nums text-neutral-400">
                            Now {formatMinorMoney(data.balanceMinor, currency, hideAmounts)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : null}
            </div>
          </div>
        </PageDialogBody>
        <PageDialogFooter>
          <button
            type="submit"
            disabled={saving || (updateBalances && loadingAccounts)}
            className={`${SUBMIT_BUTTON_CLASS} w-full`}
          >
            {saving ? "Starting..." : "Start fresh"}
          </button>
          <InlineError>{error}</InlineError>
        </PageDialogFooter>
      </form>
    </PageDialog>
  );
}
