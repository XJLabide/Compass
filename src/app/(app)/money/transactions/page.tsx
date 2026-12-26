"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import {
  and,
  deleteField,
  getCountFromServer,
  getDocs,
  limit,
  onSnapshot,
  or,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type Query,
  type QueryDocumentSnapshot,
  type QueryFieldFilterConstraint,
  type QueryNonFilterConstraint,
} from "firebase/firestore";
import { format, isValid, parseISO } from "date-fns";
import { ArrowLeft, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Eye, EyeOff, RotateCcw, SlidersHorizontal, X } from "lucide-react";

import Skeleton from "@/components/ui/Skeleton";
import TransactionRow, {
  type TransactionRowData,
} from "@/components/money/TransactionRow";
import MonthPicker from "@/components/money/MonthPicker";
import TransferFields from "@/components/money/TransferFields";
import { useUserData } from "@/lib/data/UserDataProvider";
import { accountsPath, expensePath, expensesPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, ExpenseDoc } from "@/lib/db/types";
import {
  DEFAULT_INCOME_CATEGORY,
  displayCategory,
  listExpenseCategories,
  listIncomeCategories,
  listTransferCategories,
} from "@/lib/money/categories";
import { convertMinorAmount, stageAccountBalanceChange } from "@/lib/money/accountBalanceLedger";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";
import { formatCurrencyAmount } from "@/lib/money/currency";
import {
  buildTransferFields,
  fillTransferSelection,
  isTransfer,
  removeTransferFields,
  transferRoute,
  type TransferSelection,
} from "@/lib/money/transfers";

type TransactionKindFilter = "all" | ExpenseDoc["kind"];
type DateScopeMode = "month" | "custom" | "all";
type CurrencyTotal = { currency: string; amountMinor: number };
type PeriodTotals = {
  expensesMinor: number | null;
  incomeMinor: number | null;
  expensesByCurrency: CurrencyTotal[];
  incomeByCurrency: CurrencyTotal[];
  reportingCurrency: string;
};

const LOAD_TIMEOUT_MS = 10_000;
const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const WRITE_ACK_GUARD_MS = 1_200;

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

function isDateKey(value: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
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

interface TransactionScope {
  dateScope: DateScopeMode;
  month: string;
  customStartDate: string;
  customEndDate: string;
  accountId: string | null;
  categoryId: string;
  kindFilter: TransactionKindFilter;
}

const NEWEST_FIRST: QueryNonFilterConstraint[] = [
  orderBy("localDate", "desc"),
  orderBy("date", "desc"),
];

function transactionsQuery(
  uid: string,
  {
    dateScope,
    month,
    customStartDate,
    customEndDate,
    accountId,
    categoryId,
    kindFilter,
  }: TransactionScope,
  constraints: QueryNonFilterConstraint[] = [],
): Query<ExpenseDoc> {
  const filters: QueryFieldFilterConstraint[] = [];
  if (dateScope === "month") {
    const bounds = monthBounds(month);
    filters.push(
      where("localDate", ">=", bounds.startDate),
      where("localDate", "<=", bounds.endDate),
    );
  } else if (dateScope === "custom") {
    if (customStartDate) filters.push(where("localDate", ">=", customStartDate));
    if (customEndDate) filters.push(where("localDate", "<=", customEndDate));
  }
  if (categoryId) filters.push(where("category", "==", categoryId));
  if (kindFilter !== "all") filters.push(where("kind", "==", kindFilter));
  // Always sorting newest first lets counts and totals use the same composite
  // indexes as the list.
  const sorted = constraints.length ? constraints : NEWEST_FIRST;
  if (!accountId) return query(expensesPath(uid), ...filters, ...sorted);

  // A transfer belongs to both of its accounts. Every filter has to sit inside
  // the composite.
  return query(
    expensesPath(uid),
    and(or(where("accountId", "==", accountId), where("toAccountId", "==", accountId)), ...filters),
    ...sorted,
  );
}

function formatScopeLabel(
  dateScope: DateScopeMode,
  month: string,
  startDate: string,
  endDate: string,
): string {
  if (dateScope === "month") return formatMonth(month);
  if (dateScope === "all") return "All dates";
  if (startDate && endDate) return `${startDate} – ${endDate}`;
  return "Custom date range";
}

function waitForWriteAcknowledgement(write: Promise<unknown>): Promise<"saved" | "pending"> {
  let timeoutId: number | undefined;
  return Promise.race([
    write.then(() => "saved" as const),
    new Promise<"pending">((resolve) => {
      timeoutId = window.setTimeout(() => resolve("pending"), WRITE_ACK_GUARD_MS);
    }),
  ]).finally(() => {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  });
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
  const [dateScope, setDateScope] = useState<DateScopeMode>("month");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<TransactionKindFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [routeFilter, setRouteFilter] = useState(EMPTY_ROUTE_FILTER);
  const [routeFilterReady, setRouteFilterReady] = useState(false);
  const [transactionCount, setTransactionCount] = useState<number | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageJumpValue, setPageJumpValue] = useState("1");
  const [pageCursors, setPageCursors] = useState<Array<QueryDocumentSnapshot<ExpenseDoc> | null>>([null]);
  const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot<ExpenseDoc> | null>(null);
  const [periodTotals, setPeriodTotals] = useState<PeriodTotals | null>(null);
  const [periodTotalsError, setPeriodTotalsError] = useState<string | null>(null);
  const [jumpingPage, setJumpingPage] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  const [deletedExpense, setDeletedExpense] = useState<TransactionRowData | null>(null);
  // Transaction ids being deleted or restored. A second click before the list
  // updates would otherwise apply the balance change twice.
  const writesInFlight = useRef(new Set<string>());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editAccountId, setEditAccountId] = useState("");
  const [editKind, setEditKind] = useState<ExpenseDoc["kind"]>("expense");
  const [editTransfer, setEditTransfer] = useState<TransferSelection>({ fromId: "", toId: "" });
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
      const nextMonth = monthFromParams(params);
      const monthRange = monthBounds(nextMonth);
      const urlStartDate = params.get("startDate");
      const urlEndDate = params.get("endDate");
      const requestedScope = params.get("dateScope");
      const nextDateScope: DateScopeMode = requestedScope === "all"
        ? "all"
        : requestedScope === "custom"
          ? "custom"
          : isDateKey(urlStartDate) && isDateKey(urlEndDate)
            && (urlStartDate !== monthRange.startDate || urlEndDate !== monthRange.endDate)
            ? "custom"
            : "month";
      setRouteFilter({
        accountId: params.get("accountId"),
        accountName: params.get("accountName"),
      });
      setMonth(nextMonth);
      setDateScope(nextDateScope);
      setCustomStartDate(isDateKey(urlStartDate) ? urlStartDate : monthRange.startDate);
      setCustomEndDate(isDateKey(urlEndDate) ? urlEndDate : monthRange.endDate);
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
    setPageJumpValue(String(pageIndex + 1));
  }, [pageIndex]);

  useEffect(() => {
    const invalidCustomRange = dateScope === "custom"
      && (!customStartDate || !customEndDate || customStartDate > customEndDate);
    if (!uid || !routeFilterReady || !isMonthKey(month) || searchTerm || invalidCustomRange) {
      setTransactionCount(null);
      return;
    }

    let active = true;
    setTransactionCount(null);
    const countQuery = transactionsQuery(uid, {
      dateScope,
      month,
      customStartDate,
      customEndDate,
      accountId: routeFilter.accountId,
      categoryId: categoryFilter,
      kindFilter,
    });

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
  }, [
    uid,
    routeFilterReady,
    dateScope,
    month,
    customStartDate,
    customEndDate,
    routeFilter.accountId,
    categoryFilter,
    kindFilter,
    searchTerm,
    reloadKey,
  ]);

  useEffect(() => {
    if (!uid || !routeFilterReady || !isMonthKey(month)) return;
    if (dateScope === "custom" && (!customStartDate || !customEndDate || customStartDate > customEndDate)) {
      setPeriodTotals(null);
      setPeriodTotalsError(null);
      return;
    }

    let active = true;
    setPeriodTotals(null);
    setPeriodTotalsError(null);
    const totalsQuery = transactionsQuery(uid, {
      dateScope,
      month,
      customStartDate,
      customEndDate,
      accountId: routeFilter.accountId,
      categoryId: categoryFilter,
      kindFilter: "all",
    });

    void getDocs(totalsQuery)
      .then(async (snapshot) => {
        const expenseTotals = new Map<string, number>();
        const incomeTotals = new Map<string, number>();
        for (const document of snapshot.docs) {
          const data = document.data();
          if (isTransfer(data)) continue;
          const currencyCode = (data.currency || currency).toUpperCase();
          const totals = data.kind === "income" ? incomeTotals : expenseTotals;
          totals.set(currencyCode, (totals.get(currencyCode) ?? 0) + data.amountMinor);
        }

        const toCurrencyRows = (totals: Map<string, number>): CurrencyTotal[] =>
          [...totals.entries()]
            .map(([currencyCode, amountMinor]) => ({ currency: currencyCode, amountMinor }))
            .sort((left, right) => left.currency.localeCompare(right.currency));
        const expensesByCurrency = toCurrencyRows(expenseTotals);
        const incomeByCurrency = toCurrencyRows(incomeTotals);
        const convertTotals = async (totals: CurrencyTotal[]): Promise<number | null> => {
          try {
            const converted = await Promise.all(
              totals.map((total) => convertMinorAmount(
                total.amountMinor,
                total.currency,
                currency,
              )),
            );
            return converted.reduce((sum, amountMinor) => sum + amountMinor, 0);
          } catch {
            return null;
          }
        };
        const [expensesMinor, incomeMinor] = await Promise.all([
          convertTotals(expensesByCurrency),
          convertTotals(incomeByCurrency),
        ]);
        if (!active) return;
        setPeriodTotals({
          expensesMinor,
          incomeMinor,
          expensesByCurrency,
          incomeByCurrency,
          reportingCurrency: currency,
        });
      })
      .catch((totalsError) => {
        if (active) {
          setPeriodTotalsError(
            totalsError instanceof Error ? totalsError.message : "Could not load period totals.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [
    uid,
    routeFilterReady,
    dateScope,
    month,
    customStartDate,
    customEndDate,
    routeFilter.accountId,
    categoryFilter,
    currency,
    reloadKey,
  ]);

  useEffect(() => {
    const searchPending = search.trim() !== searchTerm;
    if (!uid || !routeFilterReady || !isMonthKey(month) || searchPending) return;
    if (dateScope === "custom" && (!customStartDate || !customEndDate || customStartDate > customEndDate)) return;

    let receivedSnapshot = false;
    let active = true;
    setRows(null);
    setSearchRows(null);
    setError(null);
    setHasNextPage(false);
    setLastVisible(null);

    const scope: TransactionScope = {
      dateScope,
      month,
      customStartDate,
      customEndDate,
      accountId: routeFilter.accountId,
      categoryId: categoryFilter,
      kindFilter,
    };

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
      const searchQuery = transactionsQuery(uid, scope, NEWEST_FIRST);
      void getDocs(searchQuery)
        .then((snapshot) => {
          if (!active) return;
          receivedSnapshot = true;
          window.clearTimeout(timeoutId);
          const term = searchTerm.toLocaleLowerCase();
          const matches = snapshot.docs
            .map((document) => ({ id: document.id, data: document.data() }))
            .filter(({ data }) =>
              [
                displayCategory(data.category),
                data.note ?? "",
                data.localDate,
                data.accountName ?? "",
                data.toAccountName ?? "",
                data.currency,
                data.kind,
                String(data.amountMinor / 100),
                String(data.amountMinor),
              ]
                .join(" ")
                .toLocaleLowerCase()
                .includes(term),
            );
          setSearchRows(matches);
          setTransactionCount(matches.length);
          setError(null);
        })
        .catch(onQueryError);
    } else {
      const pagingConstraints: QueryNonFilterConstraint[] = [...NEWEST_FIRST];
      if (activePageCursor) pagingConstraints.push(startAfter(activePageCursor));
      pagingConstraints.push(limit(PAGE_SIZE + 1));

      const pageQuery = transactionsQuery(uid, scope, pagingConstraints);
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
    dateScope,
    month,
    customStartDate,
    customEndDate,
    routeFilter.accountId,
    categoryFilter,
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
    setEditTransfer(
      isTransfer(row.data)
        ? { fromId: row.data.accountId ?? "", toId: row.data.toAccountId ?? "" }
        : { fromId: "", toId: "" },
    );
    setEditCategory(isTransfer(row.data) ? "food" : row.data.category || "other");
    setEditDate(row.data.localDate);
    setEditNote(row.data.note ?? "");
    setEditError(null);
  };

  const handleEditKindChange = (original: ExpenseDoc, nextKind: ExpenseDoc["kind"]) => {
    if (nextKind === editKind) return;
    // Carry the entry's account to the matching side: money leaves an
    // expense's account and arrives in an income's account.
    if (nextKind === "transfer") {
      if (!isTransfer(original)) {
        const selection = editKind === "income"
          ? { fromId: "", toId: editAccountId }
          : { fromId: editAccountId, toId: "" };
        setEditTransfer(accounts ? fillTransferSelection(accounts, selection) : selection);
      }
    } else {
      if (isTransfer(original)) {
        setEditAccountId(nextKind === "income" ? editTransfer.toId : editTransfer.fromId);
      }
      setEditCategory(nextKind === "income" ? DEFAULT_INCOME_CATEGORY : "food");
    }
    setEditKind(nextKind);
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
    const savingTransfer = editKind === "transfer";
    const selectedAccount = accounts.find(
      (account) => account.id === (savingTransfer ? editTransfer.fromId : editAccountId),
    );
    const destinationAccount = savingTransfer
      ? accounts.find((account) => account.id === editTransfer.toId)
      : undefined;
    if (savingTransfer && (!selectedAccount || !destinationAccount)) {
      setEditError("Choose the accounts to transfer from and to.");
      return;
    }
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
    setSavingEdit(true);
    setEditError(null);
    try {
      const buildAccountFields = async () => {
        const accountCurrency = selectedAccount.data.currency || currency;
        const accountAmountMinor = await convertMinorAmount(
          amountMinor,
          entryCurrency,
          accountCurrency,
        );
        return {
          kind: editKind,
          category: editCategory.trim() || (editKind === "income" ? DEFAULT_INCOME_CATEGORY : "other"),
          accountId: selectedAccount.id,
          accountName: selectedAccount.data.name,
          accountBalanceDeltaMinor: editKind === "income" ? accountAmountMinor : -accountAmountMinor,
          accountBalanceCurrency: accountCurrency,
        };
      };
      const entryFields = destinationAccount
        ? await buildTransferFields({
            amountMinor,
            currency: entryCurrency,
            from: selectedAccount,
            to: destinationAccount,
          })
        : await buildAccountFields();
      const payload: ExpenseDoc = {
        amountMinor,
        currency: entryCurrency,
        localDate: editDate,
        ...entryFields,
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
        ...(savingTransfer ? {} : removeTransferFields()),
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

  const handleDeleteTransaction = async (row: TransactionRowData) => {
    if (!uid) return;
    if (row.data.accountId && !accounts) {
      setDeleteError("Accounts are still loading. Try deleting this transaction again in a moment.");
      return;
    }
    if (row.data.accountId && accountsError) {
      setDeleteError("Accounts could not load. Reconnect before deleting this transaction.");
      return;
    }

    if (writesInFlight.current.has(row.id)) return;
    writesInFlight.current.add(row.id);
    try {
      setDeleteError(null);
      setDeleteNotice(null);
      const expenseCollection = expensesPath(uid);
      const batch = writeBatch(expenseCollection.firestore);
      stageAccountBalanceChange(
        batch,
        uid,
        row.data,
        null,
        new Set((accounts ?? []).map((account) => account.id)),
        expenseCollection.firestore,
      );
      batch.delete(expensePath(uid, row.id));
      const write = batch.commit();
      const writeStatus = await waitForWriteAcknowledgement(write);
      const successNotice = isTransfer(row.data)
        ? `${displayCategory(row.data.category)} deleted: ${transferRoute(row.data)}.`
        : `${displayCategory(row.data.category)} transaction deleted.`;
      const pendingNotice = `${successNotice} Saved locally; syncing to Firestore.`;
      setDeletedExpense(row);
      setDeleteNotice(writeStatus === "pending" ? pendingNotice : successNotice);
      resetPagination();
      setReloadKey((key) => key + 1);
      if (writeStatus === "pending") {
        void write
          .then(() => setDeleteNotice((current) => current === pendingNotice ? successNotice : current))
          .catch((writeError) => {
            setDeleteError(writeError instanceof Error ? writeError.message : "Failed to delete transaction.");
            setDeleteNotice((current) => current === pendingNotice ? null : current);
            setDeletedExpense((current) => current?.id === row.id ? null : current);
          });
      }
    } catch (deleteError) {
      setDeleteError(deleteError instanceof Error ? deleteError.message : "Failed to delete transaction.");
      setDeleteNotice(null);
      setDeletedExpense(null);
    } finally {
      writesInFlight.current.delete(row.id);
    }
  };

  const handleUndoDelete = async () => {
    if (!uid || !deletedExpense) return;
    if (deletedExpense.data.accountId && !accounts) {
      setDeleteError("Accounts are still loading. Try restoring this transaction again in a moment.");
      return;
    }
    if (deletedExpense.data.accountId && accountsError) {
      setDeleteError("Accounts could not load. Reconnect before restoring this transaction.");
      return;
    }

    const restored = deletedExpense;
    if (writesInFlight.current.has(restored.id)) return;
    writesInFlight.current.add(restored.id);
    try {
      setDeleteError(null);
      const expenseCollection = expensesPath(uid);
      const batch = writeBatch(expenseCollection.firestore);
      stageAccountBalanceChange(
        batch,
        uid,
        null,
        restored.data,
        new Set((accounts ?? []).map((account) => account.id)),
        expenseCollection.firestore,
      );
      batch.set(expensePath(uid, restored.id), restored.data);
      const write = batch.commit();
      // The write is queued, even offline, so Undo must not be offered again.
      setDeletedExpense((current) => current?.id === restored.id ? null : current);
      const writeStatus = await waitForWriteAcknowledgement(write);
      const successNotice = isTransfer(restored.data)
        ? `${displayCategory(restored.data.category)} restored: ${transferRoute(restored.data)}.`
        : "Transaction restored.";
      const pendingNotice = `${successNotice} Saved locally; syncing to Firestore.`;
      setDeleteNotice(writeStatus === "pending" ? pendingNotice : successNotice);
      resetPagination();
      setReloadKey((key) => key + 1);
      if (writeStatus === "pending") {
        void write
          .then(() => setDeleteNotice((current) => current === pendingNotice ? successNotice : current))
          .catch((writeError) => {
            setDeleteError(writeError instanceof Error ? writeError.message : "Failed to restore transaction.");
            setDeleteNotice((current) => current === pendingNotice ? null : current);
          });
      }
    } catch (undoError) {
      // Nothing was restored, so offer Undo again unless another transaction was deleted since.
      setDeletedExpense((current) => current ?? restored);
      setDeleteError(undoError instanceof Error ? undoError.message : "Failed to restore transaction.");
    } finally {
      writesInFlight.current.delete(restored.id);
    }
  };

  const editCategoryOptions = useMemo(
    () => editKind === "income" ? listIncomeCategories() : listExpenseCategories(profile),
    [editKind, profile],
  );
  const categoryOptions = useMemo(() => {
    const entries = [
      ...listExpenseCategories(profile, { includeIncome: true }),
      ...listIncomeCategories(),
      ...listTransferCategories(),
    ];
    return [...new Map(entries.map((entry) => [entry.id, entry])).values()]
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [profile]);

  const scopeLabel = formatScopeLabel(dateScope, month, customStartDate, customEndDate);
  const invalidCustomRange = dateScope === "custom"
    && (!customStartDate || !customEndDate || customStartDate > customEndDate);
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
    !routeFilterReady || !isMonthKey(month) || searchPending || jumpingPage || currentRows === null;
  const hasActiveFilters = dateScope !== "month"
    || month !== currentMonthKey()
    || kindFilter !== "all"
    || Boolean(categoryFilter || routeFilter.accountId || search.trim());
  const advancedFilterCount = Number(Boolean(categoryFilter)) + Number(Boolean(routeFilter.accountId));
  const dateScopePlacement = dateScope === "custom"
    ? "col-span-2 row-start-1 md:col-span-1 md:col-start-1 md:row-start-1"
    : "col-start-1 row-start-1";
  const typeFilterPlacement = dateScope === "custom"
    ? "col-span-2 row-start-3 md:col-span-3 md:col-start-1 md:row-start-2 xl:col-span-1 xl:col-start-4 xl:row-start-1"
    : dateScope === "all"
      ? "col-start-2 row-start-1 md:col-start-2 md:row-start-1 xl:col-start-2"
      : "col-span-2 row-start-2 md:col-span-1 md:col-start-3 md:row-start-1 xl:col-start-3";
  const searchPlacement = dateScope === "custom"
    ? "col-span-2 row-start-4 md:col-span-3 md:col-start-1 md:row-start-3 xl:col-span-4 xl:col-start-1 xl:row-start-2"
    : dateScope === "all"
      ? "col-span-2 row-start-2 md:col-span-1 md:col-start-3 md:row-start-1 xl:col-span-2 xl:col-start-3 xl:row-start-1"
      : "col-span-2 row-start-3 md:col-span-3 md:col-start-1 md:row-start-2 xl:col-span-1 xl:col-start-4 xl:row-start-1";
  const rangeStart = visibleRows.length ? pageIndex * PAGE_SIZE + 1 : 0;
  const rangeEnd = pageIndex * PAGE_SIZE + visibleRows.length;
  const transactionNoun = kindFilter === "all"
    ? "transactions"
    : kindFilter === "income"
      ? "income transactions"
      : kindFilter === "transfer" ? "transfers" : "expense transactions";
  const rangeSummary = visibleCount === 0
    ? searchTerm ? `No matches` : `0 ${transactionNoun}`
    : visibleCount === null
      ? `Showing ${rangeStart}–${rangeEnd}${hasNextPage ? "+" : ""} transactions`
      : `Showing ${rangeStart}–${rangeEnd} of ${visibleCount} ${visibleCount === 1 ? "transaction" : "transactions"}`;
  const formatPeriodTotal = (kind: "expenses" | "income") => {
    if (periodTotalsError) return "Unavailable";
    if (!periodTotals) return "Loading…";
    const converted = kind === "expenses" ? periodTotals.expensesMinor : periodTotals.incomeMinor;
    const byCurrency = kind === "expenses" ? periodTotals.expensesByCurrency : periodTotals.incomeByCurrency;
    if (converted !== null) {
      return formatCurrencyAmount(converted / 100, periodTotals.reportingCurrency, 2, hideAmounts);
    }
    return byCurrency.length
      ? byCurrency.map(({ currency: code, amountMinor }) => formatCurrencyAmount(amountMinor / 100, code, 2, hideAmounts)).join(" · ")
      : formatCurrencyAmount(0, periodTotals.reportingCurrency, 2, hideAmounts);
  };
  const periodUsesCurrentFx = Boolean(periodTotals && [
    ...periodTotals.expensesByCurrency,
    ...periodTotals.incomeByCurrency,
  ].some(({ currency: code }) => code !== periodTotals.reportingCurrency));
  const periodFxFallback = Boolean(periodTotals && (
    (periodTotals.expensesMinor === null && periodTotals.expensesByCurrency.length)
    || (periodTotals.incomeMinor === null && periodTotals.incomeByCurrency.length)
  ));

  const handleMonthChange = (nextMonth: string) => {
    if (!isMonthKey(nextMonth)) return;
    const nextBounds = monthBounds(nextMonth);
    setMonth(nextMonth);
    setDateScope("month");
    setCustomStartDate(nextBounds.startDate);
    setCustomEndDate(nextBounds.endDate);
    resetPagination();

    const params = new URLSearchParams(window.location.search);
    params.set("month", nextMonth);
    params.set("dateScope", "month");
    params.delete("startDate");
    params.delete("endDate");
    const queryString = params.toString();
    window.history.pushState(
      {},
      "",
      `${window.location.pathname}${queryString ? `?${queryString}` : ""}`,
    );
  };

  const handleDateScopeChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const nextScope = event.target.value as DateScopeMode;
    setDateScope(nextScope);
    if (nextScope === "custom") {
      const bounds = monthBounds(month);
      setCustomStartDate(bounds.startDate);
      setCustomEndDate(bounds.endDate);
    }
    resetPagination();

    const params = new URLSearchParams(window.location.search);
    params.set("dateScope", nextScope);
    if (nextScope === "month") {
      params.set("month", month);
      params.delete("startDate");
      params.delete("endDate");
    } else if (nextScope === "all") {
      params.delete("startDate");
      params.delete("endDate");
    } else {
      params.set("startDate", customStartDate);
      params.set("endDate", customEndDate);
    }
    const queryString = params.toString();
    window.history.pushState({}, "", `${window.location.pathname}${queryString ? `?${queryString}` : ""}`);
  };

  const handleCustomDateChange = (field: "start" | "end", value: string) => {
    if (field === "start") setCustomStartDate(value);
    else setCustomEndDate(value);
    resetPagination();

    const params = new URLSearchParams(window.location.search);
    params.set("dateScope", "custom");
    params.set("startDate", field === "start" ? value : customStartDate);
    params.set("endDate", field === "end" ? value : customEndDate);
    const queryString = params.toString();
    window.history.pushState({}, "", `${window.location.pathname}${queryString ? `?${queryString}` : ""}`);
  };

  const handleAccountFilterChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const accountId = event.target.value || null;
    const selectedAccount = accounts?.find((account) => account.id === accountId);
    setRouteFilter({
      accountId,
      accountName: selectedAccount?.data.name ?? null,
    });
    resetPagination();

    const params = new URLSearchParams(window.location.search);
    if (accountId && selectedAccount) {
      params.set("accountId", accountId);
      params.set("accountName", selectedAccount.data.name);
    } else {
      params.delete("accountId");
      params.delete("accountName");
    }
    const queryString = params.toString();
    window.history.pushState({}, "", `${window.location.pathname}${queryString ? `?${queryString}` : ""}`);
  };

  const clearFilters = () => {
    const bounds = monthBounds(currentMonthKey());
    setDateScope("month");
    setMonth(currentMonthKey());
    setCustomStartDate(bounds.startDate);
    setCustomEndDate(bounds.endDate);
    setKindFilter("all");
    setCategoryFilter("");
    setRouteFilter(EMPTY_ROUTE_FILTER);
    setSearch("");
    resetPagination();
    const params = new URLSearchParams();
    params.set("month", currentMonthKey());
    params.set("dateScope", "month");
    window.history.pushState({}, "", `${window.location.pathname}?${params.toString()}`);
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

  const handlePageJump = async (targetPage: number) => {
    if (!uid || invalidCustomRange || !Number.isInteger(targetPage) || targetPage < 1 || targetPage > (pageCount ?? 1)) return;
    setEditingId(null);
    if (searchTerm || targetPage === 1) {
      if (targetPage === 1 && !searchTerm) resetPagination();
      else setPageIndex(targetPage - 1);
      return;
    }
    if (pageCursors[targetPage - 1] !== undefined) {
      setPageIndex(targetPage - 1);
      return;
    }

    setJumpingPage(true);
    setError(null);
    try {
      const boundaryCount = (targetPage - 1) * PAGE_SIZE;
      const cursorQuery = transactionsQuery(
        uid,
        {
          dateScope,
          month,
          customStartDate,
          customEndDate,
          accountId: routeFilter.accountId,
          categoryId: categoryFilter,
          kindFilter,
        },
        [...NEWEST_FIRST, limit(boundaryCount)],
      );
      const snapshot = await getDocs(cursorQuery);
      if (snapshot.docs.length < boundaryCount) return;
      const cursors: Array<QueryDocumentSnapshot<ExpenseDoc> | null> = [null];
      for (let page = 1; page < targetPage; page += 1) {
        cursors[page] = snapshot.docs[page * PAGE_SIZE - 1] ?? null;
      }
      setPageCursors(cursors);
      setPageIndex(targetPage - 1);
    } catch (jumpError) {
      setError(jumpError instanceof Error ? jumpError.message : "Could not jump to that page.");
    } finally {
      setJumpingPage(false);
    }
  };

  const pageTitle = routeFilter.accountId
    ? `Transactions · ${routeFilter.accountName || "Selected account"}`
    : "All transactions";
  const pageDescription = routeFilter.accountId
    ? `Transactions for ${scopeLabel}.`
    : `Income, expenses, and transfers for ${scopeLabel}.`;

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

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-[138px_170px_145px_minmax(220px,1fr)]">
        <select
          value={dateScope}
          onChange={handleDateScopeChange}
          aria-label="Choose transaction date scope"
          className={`${dateScopePlacement} h-11 min-w-0 rounded-lg border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent sm:h-10`}
        >
          <option value="month">By month</option>
          <option value="custom">Custom range</option>
          <option value="all">All time</option>
        </select>

        {dateScope === "month" ? (
          <div
            role="group"
            aria-label="Choose transaction month"
            className="col-start-2 row-start-1 flex h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-neutral-800 px-3 text-neutral-100 focus-within:border-neutral-600 focus-within:ring-2 focus-within:ring-accent sm:h-10 md:col-start-2 md:row-start-1 xl:col-start-2"
          >
            <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
            <MonthPicker id="transaction-month" value={month} maxMonth={currentMonthKey()} ariaLabel="Choose transaction month" onChange={handleMonthChange} />
          </div>
        ) : dateScope === "custom" ? (
          <div className="col-span-2 row-start-2 grid grid-cols-2 gap-2.5 md:col-start-2 md:row-start-1 md:col-span-2 xl:col-start-2 xl:col-span-2">
            <label className="sr-only" htmlFor="transaction-start-date">Start date</label>
            <input
              id="transaction-start-date"
              type="date"
              value={customStartDate}
              onChange={(event) => handleCustomDateChange("start", event.target.value)}
              aria-label="Start date"
              className="h-11 min-w-0 rounded-lg border border-border bg-neutral-800 px-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent sm:h-10 sm:px-3 [color-scheme:dark]"
            />
            <label className="sr-only" htmlFor="transaction-end-date">End date</label>
            <input
              id="transaction-end-date"
              type="date"
              value={customEndDate}
              onChange={(event) => handleCustomDateChange("end", event.target.value)}
              aria-label="End date"
              className="h-11 min-w-0 rounded-lg border border-border bg-neutral-800 px-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent sm:h-10 sm:px-3 [color-scheme:dark]"
            />
          </div>
        ) : null}

        <select
          value={kindFilter}
          onChange={(event) => {
            setKindFilter(event.target.value as TransactionKindFilter);
            resetPagination();
          }}
          aria-label="Filter by transaction type"
          className={`${typeFilterPlacement} h-11 min-w-0 rounded-lg border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent sm:h-10`}
        >
          <option value="all">All types</option>
          <option value="expense">Expenses</option>
          <option value="income">Income</option>
          <option value="transfer">Transfers</option>
        </select>

        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            resetPagination();
          }}
          placeholder={dateScope === "all" ? "Search all transactions" : "Search this period"}
          aria-label="Search transactions by category, note, date, account, or amount"
          className={`${searchPlacement} h-11 min-w-0 rounded-lg border border-border bg-neutral-800 px-3 text-sm text-neutral-100 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent sm:h-10`}
        />
      </div>

      <div className="space-y-2">
        <button
          type="button"
          aria-expanded={advancedFiltersOpen}
          aria-controls="transaction-advanced-filters"
          onClick={() => setAdvancedFiltersOpen((open) => !open)}
          className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-medium text-neutral-300 transition hover:bg-neutral-800 hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-muted" />
          Advanced filters
          {advancedFilterCount > 0 ? <span className="text-xs text-muted">{advancedFilterCount} active</span> : null}
          <ChevronDown aria-hidden="true" className={`h-4 w-4 text-muted transition-transform ${advancedFiltersOpen ? "rotate-180" : ""}`} />
        </button>

        <div
          id="transaction-advanced-filters"
          className={`${advancedFiltersOpen ? "grid" : "hidden"} grid-cols-1 gap-2.5 rounded-lg border border-border/60 bg-neutral-900/30 p-3 sm:grid-cols-2`}
        >
            <label className="min-w-0 text-xs font-medium text-neutral-300">
              Category
              <select
                value={categoryFilter}
                onChange={(event) => {
                  setCategoryFilter(event.target.value);
                  resetPagination();
                }}
                aria-label="Filter by category"
                className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 text-sm font-normal text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent sm:h-10"
              >
                <option value="">All categories</option>
                {categoryOptions.map((category) => (
                  <option key={category.id} value={category.id}>{category.label}</option>
                ))}
              </select>
            </label>

            <label className="min-w-0 text-xs font-medium text-neutral-300">
              Account
              <select
                value={routeFilter.accountId ?? ""}
                onChange={handleAccountFilterChange}
                aria-label="Filter by account"
                disabled={Boolean(accountsError)}
                className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 text-sm font-normal text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60 sm:h-10"
              >
                <option value="">{accountsError ? "Accounts unavailable" : "All accounts"}</option>
                {accounts?.map((account) => (
                  <option key={account.id} value={account.id}>{account.data.name}</option>
                ))}
              </select>
            </label>
            {accountsError ? <p role="status" className="text-xs text-muted sm:col-span-2">Account filtering is unavailable until accounts reconnect.</p> : null}
        </div>
      </div>

      <section aria-labelledby="period-totals-title" className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="period-totals-title" className="text-sm font-semibold text-neutral-200">Period totals</h2>
          <span className="text-xs text-muted">{scopeLabel}</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="min-w-0 rounded-lg border border-border/60 bg-neutral-900/30 p-3">
            <p className="text-sm text-muted">Expenses</p>
            <p className="mt-1 break-words text-base font-semibold tabular-nums text-neutral-100 sm:text-lg">
              {formatPeriodTotal("expenses")}
            </p>
          </div>
          <div className="min-w-0 rounded-lg border border-border/60 bg-neutral-900/30 p-3">
            <p className="text-sm text-muted">Income</p>
            <p className="mt-1 break-words text-base font-semibold tabular-nums text-emerald-300 sm:text-lg">
              {formatPeriodTotal("income")}
            </p>
          </div>
        </div>
        {periodTotalsError ? (
          <p role="status" className="text-xs text-muted">Period totals could not load: {periodTotalsError}</p>
        ) : periodFxFallback ? (
          <p className="text-xs text-muted">Some exchange rates are unavailable; totals show original currencies.</p>
        ) : periodUsesCurrentFx ? (
          <p className="text-xs text-muted">Converted to {currency} using current exchange rates.</p>
        ) : null}
      </section>

      {deleteError ? (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300 sm:flex-row sm:items-center sm:justify-between">
          <span>{deleteError}</span>
          <button type="button" onClick={() => setDeleteError(null)} className="self-start underline underline-offset-4 sm:self-auto">Dismiss</button>
        </div>
      ) : null}

      {deleteNotice ? (
        <div role="status" aria-live="polite" className="flex flex-col gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300 sm:flex-row sm:items-center sm:justify-between">
          <span>{deleteNotice}</span>
          {deletedExpense ? (
            <button type="button" onClick={handleUndoDelete} className="inline-flex min-h-10 items-center gap-1 font-semibold text-emerald-200 transition hover:text-emerald-100">
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
              Undo
            </button>
          ) : null}
        </div>
      ) : null}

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
      ) : invalidCustomRange ? (
        <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          Choose a start and end date, with the start on or before the end.
        </p>
      ) : isLoadingTransactions ? (
        <div className="space-y-2" aria-label="Loading transactions">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted" aria-live="polite">{rangeSummary}</p>
            {hasActiveFilters ? (
              <button type="button" onClick={clearFilters} className="min-h-10 text-sm font-medium text-accent transition hover:text-neutral-100">
                Clear filters
              </button>
            ) : null}
          </div>

          {visibleRows.length === 0 ? (
            <div className="rounded-lg border border-border/50 p-6 text-center text-sm text-muted">
              {searchTerm
                ? `No transactions match “${searchTerm}” in ${scopeLabel}.`
                : routeFilter.accountId
                  ? `No ${transactionNoun} for ${routeFilter.accountName || "this account"} in ${scopeLabel}.`
                  : `No ${transactionNoun} in ${scopeLabel}.`}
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
                    onDelete={handleDeleteTransaction}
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
                            className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent [color-scheme:dark]"
                          />
                        </div>
                        <div>
                          <label htmlFor={"edit-kind-" + row.id} className="text-xs font-medium text-neutral-300">Type</label>
                          <select
                            id={"edit-kind-" + row.id}
                            value={editKind}
                            onChange={(inputEvent) =>
                              handleEditKindChange(row.data, inputEvent.target.value as ExpenseDoc["kind"])
                            }
                            className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                          >
                            <option value="expense">Expense</option>
                            <option value="income">Income</option>
                            <option value="transfer">Transfer</option>
                          </select>
                        </div>
                        {editKind === "transfer" ? (
                          <div className="sm:col-span-2 lg:col-span-3">
                            <TransferFields
                              idPrefix={"edit-transfer-" + row.id}
                              accounts={accounts}
                              accountsUnavailable={Boolean(accountsError)}
                              selection={editTransfer}
                              onChange={setEditTransfer}
                              amount={editAmount}
                              currency={row.data.currency || currency}
                              original={row.data}
                              hideAmounts={hideAmounts}
                              labelClassName="text-xs font-medium text-neutral-300"
                              selectClassName="rounded-md border border-border bg-neutral-800 px-3 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                            />
                          </div>
                        ) : (
                          <>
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
                          </>
                        )}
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
              className="flex items-center justify-between gap-2 border-t border-border/60 pt-3"
            >
              <button
                type="button"
                onClick={handlePreviousPage}
                disabled={pageIndex === 0 || isLoadingTransactions}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-border px-2 text-sm text-neutral-200 transition hover:border-neutral-600 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-9 sm:min-w-0 sm:px-3"
                aria-label="Previous transaction page"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                <span className="hidden sm:inline">Previous</span>
              </button>

              <div className="flex min-w-0 items-center justify-center gap-1.5">
                <label htmlFor="transaction-page-jump" className="sr-only">Jump to page</label>
                <input
                  id="transaction-page-jump"
                  type="number"
                  min={1}
                  max={pageCount ?? undefined}
                  value={pageJumpValue}
                  onChange={(event) => setPageJumpValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void handlePageJump(Number(pageJumpValue));
                    }
                  }}
                  disabled={!pageCount || pageCount < 2 || isLoadingTransactions}
                  className="h-11 w-[4.25rem] rounded-md border border-border bg-neutral-800 px-2 text-center text-sm tabular-nums text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60 sm:h-9"
                  aria-label="Jump to transaction page"
                />
                <span className="whitespace-nowrap text-xs text-muted">of {pageCount ?? "—"}</span>
                <button
                  type="button"
                  onClick={() => void handlePageJump(Number(pageJumpValue))}
                  disabled={!pageCount || pageCount < 2 || isLoadingTransactions}
                  className="inline-flex min-h-11 items-center rounded-md border border-border px-2.5 text-sm font-medium text-neutral-200 transition hover:border-neutral-600 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-9"
                >
                  Go
                </button>
              </div>

              <button
                type="button"
                onClick={handleNextPage}
                disabled={!canGoNextPage || isLoadingTransactions}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-border px-2 text-sm text-neutral-200 transition hover:border-neutral-600 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-9 sm:min-w-0 sm:px-3"
                aria-label="Next transaction page"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </nav>
          ) : null}
        </>
      )}
    </section>
  );
}
