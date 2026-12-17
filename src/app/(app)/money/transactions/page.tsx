"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import {
  deleteField,
  getCountFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { format, isValid, parseISO } from "date-fns";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Eye, EyeOff, X } from "lucide-react";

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
const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

type AccountRow = { id: string; data: AccountBalanceDoc };

interface TransactionRouteFilter {
  accountId: string | null;
  accountName: string | null;
}

const EMPTY_ROUTE_FILTER: TransactionRouteFilter = {
  accountId: null,
  accountName: null,
};

function currentMonthKey(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
}

function isMonthKey(value: string | null): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

function monthFromParams(params: URLSearchParams): string {
  const explicitMonth = params.get("month");
  if (isMonthKey(explicitMonth)) return explicitMonth;

  const startDate = params.get("startDate");
  const linkedMonth = startDate?.slice(0, 7) ?? null;
  return isMonthKey(linkedMonth) ? linkedMonth : currentMonthKey();
}

function monthBounds(month: string): { startDate: string; endDate: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return {
    startDate: `${month}-01`,
    endDate: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

function formatMonth(month: string): string {
  const date = parseISO(`${month}-01`);
  return isValid(date) ? format(date, "MMMM yyyy") : month;
}

function transactionScopeConstraints(
  month: string,
  accountId: string | null,
  kindFilter: TransactionKindFilter,
): QueryConstraint[] {
  const bounds = monthBounds(month);
  const constraints: QueryConstraint[] = [
    where("localDate", ">=", bounds.startDate),
    where("localDate", "<=", bounds.endDate),
  ];
  if (accountId) constraints.push(where("accountId", "==", accountId));
  if (kindFilter !== "all") constraints.push(where("kind", "==", kindFilter));
  return constraints;
}

export default function TransactionsPage() {
  const { uid, profile } = useUserData();
  const currency = profile?.currency ?? "PHP";
  const [rows, setRows] = useState<TransactionRowData[] | null>(null);
  const [searchRows, setSearchRows] = useState<TransactionRowData[] | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [month, setMonth] = useState("");
  const [kindFilter, setKindFilter] = useState<TransactionKindFilter>("all");
  const [routeFilter, setRouteFilter] = useState(EMPTY_ROUTE_FILTER);
  const [routeFilterReady, setRouteFilterReady] = useState(false);
  const [transactionCount, setTransactionCount] = useState<number | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageCursors, setPageCursors] = useState<Array<QueryDocumentSnapshot<ExpenseDoc> | null>>([null]);
  const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot<ExpenseDoc> | null>(null);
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

  const resetPagination = useCallback(() => {
    setPageIndex(0);
    setPageCursors([null]);
    setLastVisible(null);
    setEditingId(null);
  }, []);
  const activePageCursor = searchTerm ? null : pageCursors[pageIndex] ?? null;

  useEffect(() => {
    const updateRouteFilter = () => {
      const params = new URLSearchParams(window.location.search);
      setRouteFilter({
        accountId: params.get("accountId"),
        accountName: params.get("accountName"),
      });
      setMonth(monthFromParams(params));
      setSearch(params.get("search") ?? "");
      resetPagination();
      setRouteFilterReady(true);
    };

    updateRouteFilter();
    window.addEventListener("popstate", updateRouteFilter);
    return () => window.removeEventListener("popstate", updateRouteFilter);
  }, [resetPagination]);

  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => setSearchTerm(search.trim()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timeoutId);
  }, [search]);

  useEffect(() => {
    if (!uid || !routeFilterReady || !isMonthKey(month) || searchTerm) {
      setTransactionCount(null);
      return;
    }

    let active = true;
    setTransactionCount(null);
    const countQuery = query(
      expensesPath(uid),
      ...transactionScopeConstraints(month, routeFilter.accountId, kindFilter),
    );

    void getCountFromServer(countQuery)
      .then((snapshot) => {
        if (active) setTransactionCount(snapshot.data().count);
      })
      .catch(() => {
        // Counts are an enhancement; the page query still works offline.
      });

    return () => {
      active = false;
    };
  }, [uid, routeFilterReady, month, routeFilter.accountId, kindFilter, searchTerm, reloadKey]);

  useEffect(() => {
    const searchPending = search.trim() !== searchTerm;
    if (!uid || !routeFilterReady || !isMonthKey(month) || searchPending) return;

    let receivedSnapshot = false;
    let active = true;
    setRows(null);
    setSearchRows(null);
    setError(null);
    setHasNextPage(false);
    setLastVisible(null);

    const scopeConstraints = transactionScopeConstraints(
      month,
      routeFilter.accountId,
      kindFilter,
    );

    const timeoutId = window.setTimeout(() => {
      if (!active || receivedSnapshot) return;
      if (searchTerm) setSearchRows([]);
      else setRows([]);
      setError(
        "Transaction history has not responded. Check your Firestore connection and try again.",
      );
    }, LOAD_TIMEOUT_MS);

    const onQueryError = (snapshotError: Error) => {
      if (!active) return;
      receivedSnapshot = true;
      window.clearTimeout(timeoutId);
      if (searchTerm) setSearchRows([]);
      else setRows([]);
      setHasNextPage(false);
      setError(snapshotError.message);
    };

    let unsubscribe: () => void = () => {};
    if (searchTerm) {
      const searchQuery = query(
        expensesPath(uid),
        ...scopeConstraints,
        orderBy("localDate", "desc"),
      );
      unsubscribe = onSnapshot(
        searchQuery,
        (snapshot) => {
          if (!active) return;
          receivedSnapshot = true;
          window.clearTimeout(timeoutId);
          const term = searchTerm.toLocaleLowerCase();
          const matches = snapshot.docs
            .map((document) => ({ id: document.id, data: document.data() }))
            .filter(({ data }) =>
              [displayCategory(data.category), data.note ?? "", data.localDate]
                .join(" ")
                .toLocaleLowerCase()
                .includes(term),
            );
          setSearchRows(matches);
          setTransactionCount(matches.length);
          setError(null);
        },
        onQueryError,
      );
    } else {
      const pagingConstraints: QueryConstraint[] = [
        ...scopeConstraints,
        orderBy("localDate", "desc"),
      ];
      if (activePageCursor) pagingConstraints.push(startAfter(activePageCursor));
      pagingConstraints.push(limit(PAGE_SIZE + 1));

      const pageQuery = query(expensesPath(uid), ...pagingConstraints);
      unsubscribe = onSnapshot(
        pageQuery,
        (snapshot) => {
          if (!active) return;
          receivedSnapshot = true;
          window.clearTimeout(timeoutId);
          const visibleDocs = snapshot.docs.slice(0, PAGE_SIZE);
          setRows(visibleDocs.map((document) => ({ id: document.id, data: document.data() })));
          setLastVisible(visibleDocs.at(-1) ?? null);
          setHasNextPage(snapshot.docs.length > PAGE_SIZE);
          setError(null);
        },
        onQueryError,
      );
    }

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, [
    uid,
    routeFilterReady,
    month,
    routeFilter.accountId,
    kindFilter,
    search,
    searchTerm,
    activePageCursor,
    reloadKey,
  ]);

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
    const sourceRows = searchTerm ? searchRows : rows;
    const original = sourceRows?.find((row) => row.id === editingId);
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
      resetPagination();
      setReloadKey((key) => key + 1);
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : "Failed to save transaction.");
    } finally {
      setSavingEdit(false);
    }
  };

  const editCategoryOptions = useMemo(
    () => editKind === "income" ? listIncomeCategories() : listExpenseCategories(profile),
    [editKind, profile],
  );

  const monthLabel = isMonthKey(month) ? formatMonth(month) : "this month";
  const searchPending = search.trim() !== searchTerm;
  const currentRows = searchTerm ? searchRows : rows;
  const visibleRows = searchTerm
    ? (searchRows ?? []).slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)
    : rows ?? [];
  const visibleCount = searchTerm ? searchRows?.length ?? null : transactionCount;
  const pageCount = visibleCount === null ? null : Math.max(1, Math.ceil(visibleCount / PAGE_SIZE));
  const canGoNextPage = searchTerm
    ? (searchRows?.length ?? 0) > (pageIndex + 1) * PAGE_SIZE
    : hasNextPage;
  const isLoadingTransactions =
    !routeFilterReady || !isMonthKey(month) || searchPending || currentRows === null;
  const rangeStart = visibleRows.length ? pageIndex * PAGE_SIZE + 1 : 0;
  const rangeEnd = pageIndex * PAGE_SIZE + visibleRows.length;
  const transactionNoun = kindFilter === "all"
    ? "transactions"
    : kindFilter === "income" ? "income transactions" : "expense transactions";
  const rangeSummary = visibleCount === 0
    ? searchTerm ? `No matches in ${monthLabel}` : `0 ${transactionNoun} in ${monthLabel}`
    : visibleCount === null
      ? `Showing ${rangeStart}–${rangeEnd}${hasNextPage ? "+" : ""} transactions`
      : `Showing ${rangeStart}–${rangeEnd} of ${visibleCount} ${visibleCount === 1 ? "transaction" : "transactions"}`;

  const handleMonthChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextMonth = event.target.value;
    if (!isMonthKey(nextMonth)) return;
    setMonth(nextMonth);
    resetPagination();

    const params = new URLSearchParams(window.location.search);
    params.set("month", nextMonth);
    params.delete("startDate");
    params.delete("endDate");
    const queryString = params.toString();
    window.history.pushState(
      {},
      "",
      `${window.location.pathname}${queryString ? `?${queryString}` : ""}`,
    );
  };

  const handleNextPage = () => {
    if (!canGoNextPage) return;
    if (!searchTerm) {
      if (!lastVisible) return;
      setPageCursors((cursors) => [
        ...cursors.slice(0, pageIndex + 1),
        lastVisible,
      ]);
    }
    setEditingId(null);
    setPageIndex((current) => current + 1);
  };

  const handlePreviousPage = () => {
    if (pageIndex === 0) return;
    setEditingId(null);
    setPageIndex((current) => current - 1);
  };

  const pageTitle = routeFilter.accountId
    ? `Transactions · ${routeFilter.accountName || "Selected account"}`
    : "All transactions";
  const pageDescription = routeFilter.accountId
    ? `Transactions for ${monthLabel}.`
    : `Income and expenses for ${monthLabel}.`;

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
                onClick={() => {
                  setRouteFilter(EMPTY_ROUTE_FILTER);
                  setMonth(currentMonthKey());
                  resetPagination();
                }}
                className="mt-2 inline-flex text-xs font-semibold text-accent transition hover:text-neutral-100"
              >
                Clear account filter
              </Link>
            ) : null}
          </div>
          <button
            type="button"
            onClick={toggleHideAmounts}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-neutral-800/80 px-3 text-xs font-medium text-muted transition hover:border-neutral-600 hover:text-neutral-100 sm:min-h-9"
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

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[190px_176px_minmax(0,1fr)]">
        <label
          htmlFor="transaction-month"
          className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-neutral-800 px-3 text-neutral-100 focus-within:border-neutral-600 focus-within:ring-2 focus-within:ring-accent sm:h-10"
        >
          <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
          <span className="sr-only">Month</span>
          <input
            id="transaction-month"
            type="month"
            value={month}
            onChange={handleMonthChange}
            aria-label="Choose transaction month"
            className="min-w-0 flex-1 bg-transparent text-sm text-neutral-100 focus:outline-none"
          />
        </label>
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            resetPagination();
          }}
          placeholder="Search this month"
          aria-label="Search this month by category, note, or date"
          className="col-span-2 h-11 min-w-0 rounded-lg border border-border bg-neutral-800 px-3 text-sm text-neutral-100 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:h-10"
        />
        <select
          value={kindFilter}
          onChange={(event) => {
            setKindFilter(event.target.value as TransactionKindFilter);
            resetPagination();
          }}
          aria-label="Filter by transaction type"
          className="col-start-2 row-start-1 h-11 min-w-0 rounded-lg border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent sm:col-start-2 sm:row-start-1 sm:h-10"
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
      ) : isLoadingTransactions ? (
        <div className="space-y-2" aria-label="Loading transactions">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <>
          <p className="text-sm text-muted" aria-live="polite">
            {rangeSummary}
          </p>

          {visibleRows.length === 0 ? (
            <div className="rounded-lg border border-border/50 p-6 text-center text-sm text-muted">
              {searchTerm
                ? `No transactions match “${searchTerm}” in ${monthLabel}.`
                : routeFilter.accountId
                  ? `No ${transactionNoun} for ${routeFilter.accountName || "this account"} in ${monthLabel}.`
                  : `No ${transactionNoun} in ${monthLabel}.`}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleRows.map((row) => (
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

          {visibleRows.length > 0 && (pageIndex > 0 || canGoNextPage) ? (
            <nav
              aria-label="Transaction pages"
              className="flex items-center justify-between gap-3 border-t border-border/60 pt-3"
            >
              <span className="text-sm text-muted" aria-current="page">
                Page {pageIndex + 1}{pageCount ? ` of ${pageCount}` : ""}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePreviousPage}
                  disabled={pageIndex === 0 || isLoadingTransactions}
                  className="inline-flex min-h-11 items-center gap-1 rounded-md border border-border px-3 text-sm text-neutral-200 transition hover:border-neutral-600 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-9"
                  aria-label="Previous transaction page"
                >
                  <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={handleNextPage}
                  disabled={!canGoNextPage || isLoadingTransactions}
                  className="inline-flex min-h-11 items-center gap-1 rounded-md border border-border px-3 text-sm text-neutral-200 transition hover:border-neutral-600 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-9"
                  aria-label="Next transaction page"
                >
                  Next
                  <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            </nav>
          ) : null}
        </>
      )}
    </section>
  );
}
