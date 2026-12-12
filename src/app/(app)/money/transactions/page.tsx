"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  deleteField,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { format, isValid, parseISO } from "date-fns";
import { ArrowLeft, Eye, EyeOff, X } from "lucide-react";

import Skeleton from "@/components/ui/Skeleton";
import TransactionRow, {
  type TransactionRowData,
} from "@/components/money/TransactionRow";
import { useUserData } from "@/lib/data/UserDataProvider";
import { accountsPath, expensePath, expensesPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, ExpenseDoc } from "@/lib/db/types";
import {
  DEFAULT_INCOME_CATEGORY,
  displayCategory,
  listExpenseCategories,
  listIncomeCategories,
} from "@/lib/money/categories";
import { convertMinorAmount, stageAccountBalanceChange } from "@/lib/money/accountBalanceLedger";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";

type TransactionKindFilter = "all" | "expense" | "income";

const LOAD_TIMEOUT_MS = 10_000;

type AccountRow = { id: string; data: AccountBalanceDoc };

interface TransactionRouteFilter {
  accountId: string | null;
  accountName: string | null;
  startDate: string | null;
  endDate: string | null;
}

const EMPTY_ROUTE_FILTER: TransactionRouteFilter = {
  accountId: null,
  accountName: null,
  startDate: null,
  endDate: null,
};

function formatPeriodDate(localDate: string | null): string | null {
  if (!localDate) return null;
  const date = parseISO(localDate);
  return isValid(date) ? format(date, "MMM d, yyyy") : localDate;
}

function transactionTimestamp(row: TransactionRowData): number {
  const date = row.data.date as { toMillis?: () => number } | undefined;
  return typeof date?.toMillis === "function" ? date.toMillis() : 0;
}

export default function TransactionsPage() {
  const { uid, profile } = useUserData();
  const currency = profile?.currency ?? "PHP";
  const [rows, setRows] = useState<TransactionRowData[] | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<TransactionKindFilter>("all");
  const [routeFilter, setRouteFilter] = useState(EMPTY_ROUTE_FILTER);
  const [routeFilterReady, setRouteFilterReady] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editAccountId, setEditAccountId] = useState("");
  const [editKind, setEditKind] = useState<"expense" | "income">("expense");
  const [editCategory, setEditCategory] = useState("other");
  const [editDate, setEditDate] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [hideAmounts, setHideAmounts] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("compass_finances_privacy_mode") === "true";
  });

  useEffect(() => {
    const updateRouteFilter = () => {
      const params = new URLSearchParams(window.location.search);
      setRouteFilter({
        accountId: params.get("accountId"),
        accountName: params.get("accountName"),
        startDate: params.get("startDate"),
        endDate: params.get("endDate"),
      });
      setSearch(params.get("search") ?? "");
      setRouteFilterReady(true);
    };

    updateRouteFilter();
    window.addEventListener("popstate", updateRouteFilter);
    return () => window.removeEventListener("popstate", updateRouteFilter);
  }, []);

  useEffect(() => {
    if (!uid) return;

    let receivedSnapshot = false;
    setRows(null);
    setError(null);

    const transactionsQuery = query(
      expensesPath(uid),
      orderBy("localDate", "desc"),
    );
    const timeoutId = window.setTimeout(() => {
      if (receivedSnapshot) return;
      setRows([]);
      setError(
        "Transaction history has not responded. Check your Firestore connection and try again.",
      );
    }, LOAD_TIMEOUT_MS);

    const unsubscribe = onSnapshot(
      transactionsQuery,
      (snapshot) => {
        receivedSnapshot = true;
        window.clearTimeout(timeoutId);
        setRows(
          snapshot.docs.map((document) => ({
            id: document.id,
            data: document.data(),
          })),
        );
        setError(null);
      },
      (snapshotError) => {
        receivedSnapshot = true;
        window.clearTimeout(timeoutId);
        setRows([]);
        setError(snapshotError.message);
      },
    );

    return () => {
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, [uid, reloadKey]);

  useEffect(() => {
    if (!uid) return;
    setAccounts(null);
    setAccountsError(null);
    const unsubscribe = onSnapshot(
      accountsPath(uid),
      (snapshot) => {
        setAccounts(snapshot.docs.flatMap((document) => {
          const data = document.data();
          return isLegacySeededAccount(data) ? [] : [{ id: document.id, data }];
        }));
        setAccountsError(null);
      },
      (snapshotError) => {
        setAccounts([]);
        setAccountsError(snapshotError.message);
      },
    );
    return () => unsubscribe();
  }, [uid]);

  const startEdit = (row: TransactionRowData) => {
    setEditingId(row.id);
    setEditAmount(String(row.data.amountMinor / 100));
    setEditAccountId(row.data.accountId ?? "");
    setEditKind(row.data.kind);
    setEditCategory(row.data.category || "other");
    setEditDate(row.data.localDate);
    setEditNote(row.data.note ?? "");
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditError(null);
  };

  const saveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!uid || !editingId || savingEdit) return;
    const original = rows?.find((row) => row.id === editingId);
    if (!original) {
      setEditError("This transaction could not be found. Refresh the list and try again.");
      return;
    }
    if (!accounts) {
      setEditError("Accounts are still loading. Try again in a moment.");
      return;
    }
    if (accountsError) {
      setEditError("Accounts could not load. Reconnect before editing this transaction.");
      return;
    }
    const selectedAccount = accounts.find((account) => account.id === editAccountId);
    if (!selectedAccount) {
      setEditError("Choose the account or cash balance for this transaction.");
      return;
    }
    const value = Number.parseFloat(editAmount);
    if (!Number.isFinite(value) || value <= 0 || !editDate) {
      setEditError("Enter a valid positive amount and date.");
      return;
    }

    const amountMinor = Math.round(value * 100);
    const entryCurrency = original.data.currency || currency;
    const accountCurrency = selectedAccount.data.currency || currency;
    setSavingEdit(true);
    setEditError(null);
    try {
      const accountAmountMinor = await convertMinorAmount(
        amountMinor,
        entryCurrency,
        accountCurrency,
      );
      const payload: ExpenseDoc = {
        amountMinor,
        currency: entryCurrency,
        kind: editKind,
        category: editCategory.trim() || (editKind === "income" ? DEFAULT_INCOME_CATEGORY : "other"),
        localDate: editDate,
        accountId: selectedAccount.id,
        accountName: selectedAccount.data.name,
        accountBalanceDeltaMinor: editKind === "income" ? accountAmountMinor : -accountAmountMinor,
        accountBalanceCurrency: accountCurrency,
        date: serverTimestamp() as any,
        createdAt: original.data.createdAt,
        updatedAt: serverTimestamp() as any,
        ...(editNote.trim() ? { note: editNote.trim() } : {}),
      };
      const collection = expensesPath(uid);
      const batch = writeBatch(collection.firestore);
      stageAccountBalanceChange(
        batch,
        uid,
        original.data,
        payload,
        new Set(accounts.map((account) => account.id)),
        collection.firestore,
      );
      batch.update(expensePath(uid, editingId), {
        ...payload,
        note: editNote.trim() || deleteField(),
      });
      await batch.commit();
      setEditingId(null);
      setEditError(null);
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : "Failed to save transaction.");
    } finally {
      setSavingEdit(false);
    }
  };

  const orderedRows = useMemo(
    () =>
      [...(rows ?? [])].sort((left, right) => {
        const dateDifference = right.data.localDate.localeCompare(left.data.localDate);
        return dateDifference || transactionTimestamp(right) - transactionTimestamp(left);
      }),
    [rows],
  );

  const scopedRows = useMemo(
    () =>
      orderedRows.filter(({ data }) => {
        if (routeFilter.accountId && data.accountId !== routeFilter.accountId) return false;
        if (routeFilter.startDate && data.localDate < routeFilter.startDate) return false;
        if (routeFilter.endDate && data.localDate > routeFilter.endDate) return false;
        return true;
      }),
    [orderedRows, routeFilter],
  );

  const filteredRows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return scopedRows.filter(({ data }) => {
      if (kindFilter !== "all" && data.kind !== kindFilter) return false;
      if (!term) return true;
      return [displayCategory(data.category), data.note ?? "", data.localDate]
        .join(" ")
        .toLocaleLowerCase()
        .includes(term);
    });
  }, [kindFilter, scopedRows, search]);
  const editCategoryOptions = useMemo(
    () => editKind === "income" ? listIncomeCategories() : listExpenseCategories(profile),
    [editKind, profile],
  );

  const periodStartLabel = formatPeriodDate(routeFilter.startDate);
  const periodEndLabel = formatPeriodDate(routeFilter.endDate);
  const pageTitle = routeFilter.accountId
    ? `Transactions · ${routeFilter.accountName || "Selected account"}`
    : "All transactions";
  const pageDescription = routeFilter.accountId
    ? periodStartLabel && periodEndLabel
      ? `Transactions from ${periodStartLabel} through ${periodEndLabel}.`
      : "Transactions for this account across all dates."
    : "Income and expenses across all dates.";

  const toggleHideAmounts = () => {
    setHideAmounts((previous) => {
      const next = !previous;
      localStorage.setItem("compass_finances_privacy_mode", String(next));
      return next;
    });
  };

  if (!uid) return null;

  return (
    <section className="space-y-6 pb-12">
      <header className="space-y-4 pb-4">
        <Link
          href="/money"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-neutral-100"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Finances
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-100 sm:text-2xl">
              {pageTitle}
            </h1>
            <p className="mt-1 text-sm text-muted">{pageDescription}</p>
            {routeFilter.accountId ? (
              <Link
                href="/money/transactions"
                onClick={() => setRouteFilter(EMPTY_ROUTE_FILTER)}
                className="mt-2 inline-flex text-xs font-semibold text-accent transition hover:text-neutral-100"
              >
                Clear account filter
              </Link>
            ) : null}
          </div>
          <button
            type="button"
            onClick={toggleHideAmounts}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-neutral-800/80 px-2.5 py-1.5 text-xs font-medium text-muted transition hover:border-neutral-600 hover:text-neutral-100"
            aria-label={hideAmounts ? "Show transaction amounts" : "Hide transaction amounts"}
          >
            {hideAmounts ? (
              <>
                <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />
                Show amounts
              </>
            ) : (
              <>
                <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                Hide amounts
              </>
            )}
          </button>
        </div>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search category, note, or date"
          aria-label="Search transactions"
          className="min-w-0 flex-1 rounded-lg border border-border bg-neutral-800 px-3 py-2.5 text-sm text-neutral-100 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <select
          value={kindFilter}
          onChange={(event) => setKindFilter(event.target.value as TransactionKindFilter)}
          aria-label="Filter by transaction type"
          className="rounded-lg border border-border bg-neutral-800 px-3 py-2.5 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent sm:w-44"
        >
          <option value="all">All types</option>
          <option value="expense">Expenses</option>
          <option value="income">Income</option>
        </select>
      </div>

      {error ? (
        <div className="flex flex-col gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p role="alert" className="text-sm text-red-300">
            Could not load transactions: {error}
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="shrink-0 self-start text-sm font-semibold text-red-200 underline underline-offset-4 hover:text-white sm:self-auto"
          >
            Retry
          </button>
        </div>
      ) : rows === null || !routeFilterReady ? (
        <div className="space-y-2" aria-label="Loading transactions">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <>
          <p className="text-xs text-muted" aria-live="polite">
            {filteredRows.length} of {scopedRows.length} {scopedRows.length === 1 ? "transaction" : "transactions"}
          </p>

          {scopedRows.length === 0 ? (
            <div className="rounded-lg border border-border/50 p-6 text-center text-sm text-muted">
              {routeFilter.accountId
                ? `No transactions for ${routeFilter.accountName || "this account"} in this period.`
                : "No transactions have been logged yet."}
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="rounded-lg border border-border/50 p-6 text-center text-sm text-muted">
              No transactions match those filters.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredRows.map((row) => (
                <div key={row.id} className="space-y-2">
                  <TransactionRow
                    row={row}
                    fallbackCurrency={currency}
                    hideAmounts={hideAmounts}
                    onEdit={startEdit}
                  />
                  {editingId === row.id ? (
                    <form
                      onSubmit={saveEdit}
                      className="space-y-4 rounded-lg border border-accent/30 bg-neutral-900/70 p-4"
                      aria-label={"Edit " + displayCategory(row.data.category) + " transaction"}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="text-sm font-semibold text-neutral-100">Edit transaction</h2>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          aria-label="Cancel editing transaction"
                          className="rounded-md p-1.5 text-muted transition hover:bg-neutral-800 hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <X aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                      {editError ? <p role="alert" className="text-sm text-red-300">{editError}</p> : null}
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                          <label htmlFor={"edit-amount-" + row.id} className="text-xs font-medium text-neutral-300">Amount ({row.data.currency || currency})</label>
                          <input
                            id={"edit-amount-" + row.id}
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                            value={editAmount}
                            onChange={(inputEvent) => setEditAmount(inputEvent.target.value)}
                            className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                          />
                        </div>
                        <div>
                          <label htmlFor={"edit-date-" + row.id} className="text-xs font-medium text-neutral-300">Date</label>
                          <input
                            id={"edit-date-" + row.id}
                            type="date"
                            required
                            value={editDate}
                            onChange={(inputEvent) => setEditDate(inputEvent.target.value)}
                            className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                          />
                        </div>
                        <div>
                          <label htmlFor={"edit-kind-" + row.id} className="text-xs font-medium text-neutral-300">Type</label>
                          <select
                            id={"edit-kind-" + row.id}
                            value={editKind}
                            onChange={(inputEvent) => {
                              const nextKind = inputEvent.target.value as "expense" | "income";
                              setEditKind(nextKind);
                              setEditCategory(nextKind === "income" ? DEFAULT_INCOME_CATEGORY : "food");
                            }}
                            className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                          >
                            <option value="expense">Expense</option>
                            <option value="income">Income</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor={"edit-category-" + row.id} className="text-xs font-medium text-neutral-300">Category</label>
                          <select
                            id={"edit-category-" + row.id}
                            value={editCategory}
                            onChange={(inputEvent) => setEditCategory(inputEvent.target.value)}
                            className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                          >
                            {editCategoryOptions.map((categoryOption) => (
                              <option key={categoryOption.id} value={categoryOption.id}>{categoryOption.label}</option>
                            ))}
                            {editCategory && !editCategoryOptions.some((categoryOption) => categoryOption.id === editCategory) ? (
                              <option value={editCategory}>{displayCategory(editCategory)} (existing)</option>
                            ) : null}
                          </select>
                        </div>
                        <div>
                          <label htmlFor={"edit-account-" + row.id} className="text-xs font-medium text-neutral-300">Account / cash balance</label>
                          <select
                            id={"edit-account-" + row.id}
                            required
                            value={editAccountId}
                            onChange={(inputEvent) => setEditAccountId(inputEvent.target.value)}
                            disabled={!accounts || Boolean(accountsError) || accounts.length === 0}
                            className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60"
                          >
                            <option value="" disabled>{accounts ? "Choose an account" : "Loading accounts…"}</option>
                            {accounts?.map((account) => (
                              <option key={account.id} value={account.id}>{account.data.name} · {account.data.currency}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor={"edit-note-" + row.id} className="text-xs font-medium text-neutral-300">Note</label>
                          <input
                            id={"edit-note-" + row.id}
                            type="text"
                            value={editNote}
                            onChange={(inputEvent) => setEditNote(inputEvent.target.value)}
                            className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                          />
                        </div>
                      </div>
                      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="h-10 rounded-md border border-border px-4 text-sm font-medium text-neutral-200 transition hover:border-neutral-600"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingEdit || !accounts?.length || Boolean(accountsError)}
                          className="h-10 rounded-md bg-accent px-4 text-sm font-semibold text-accent-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {savingEdit ? "Saving…" : "Save changes"}
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
