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
import { ChevronLeft, ChevronRight } from "lucide-react";

import EntryFields from "@/components/money/EntryFields";
import EntryMessages from "@/components/money/EntryMessages";
import HideAmountsButton from "@/components/money/HideAmountsButton";
import Block from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, InlineError } from "@/components/ui/Card";
import { FIELD_CLASS, FIELD_LABEL_CLASS, SelectField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import PageHeader from "@/components/ui/PageHeader";
import Skeleton from "@/components/ui/Skeleton";
import TransactionRow, {
  type TransactionRowData,
} from "@/components/money/TransactionRow";
import MonthPicker from "@/components/money/MonthPicker";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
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
import { useHideAmounts } from "@/lib/money/useHideAmounts";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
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

/** "Dec 26, 2026" */
function shortDay(date: string): string {
  const parsed = parseISO(date);
  return isValid(parsed) ? format(parsed, "MMM d, yyyy") : date;
}

function formatScopeLabel(
  dateScope: DateScopeMode,
  month: string,
  startDate: string,
  endDate: string,
): string {
  if (dateScope === "month") return formatMonth(month);
  if (dateScope === "all") return "all time";
  if (startDate && endDate) return `${shortDay(startDate)} to ${shortDay(endDate)}`;
  return "custom dates";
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
  const { actualDate: today } = useActiveDay();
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
  const [hideAmounts, toggleHideAmounts] = useHideAmounts();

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
      const pendingNotice = `${successNotice} Saved on this device; it will sync later.`;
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
      const pendingNotice = `${successNotice} Saved on this device; it will sync later.`;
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
  const inScope = dateScope === "all" ? "" : ` in ${scopeLabel}`;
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

  const editing = (editingId && currentRows?.find((row) => row.id === editingId)) || null;
  const canJump = Boolean(pageCount && pageCount >= 2) && !isLoadingTransactions;

  if (!uid) return null;

  return (
    <section className="space-y-6">
      <PageHeader
        title="Transactions"
        note={
          <Link href="/money" className={CARD_LINK_CLASS}>
            Back to Finances
          </Link>
        }
      >
        <HideAmountsButton hidden={hideAmounts} onToggle={toggleHideAmounts} />
      </PageHeader>

      <div className="space-y-3">
        <Block labelledBy="period-totals-title" tone="green">
          <h2 id="period-totals-title" className="break-words text-base font-semibold">
            Spent, {scopeLabel}
          </h2>
          <p className="mt-1 break-words text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
            {formatPeriodTotal("expenses")}
          </p>
          <p className="mt-3 break-words text-sm tabular-nums text-[#c8ded4]">
            Income {formatPeriodTotal("income")}
          </p>
          {routeFilter.accountId ? (
            <p className="mt-1 break-words text-sm text-[#c8ded4]">
              {routeFilter.accountName || "One account"} only
            </p>
          ) : null}
          {periodTotalsError ? (
            <p role="status" className="mt-3 text-sm text-amber-200">
              Totals couldn&apos;t load. Reload the page to try again.
            </p>
          ) : periodFxFallback ? (
            <p className="mt-3 text-sm text-[#c8ded4]">
              Some exchange rates are missing, so totals show the original currencies.
            </p>
          ) : periodUsesCurrentFx ? (
            <p className="mt-3 text-sm text-[#c8ded4]">
              Converted to {currency} at today&apos;s exchange rates.
            </p>
          ) : null}
        </Block>

        <Card id="filters" title="Find a transaction">
          <div className="space-y-3">
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                resetPagination();
              }}
              placeholder={dateScope === "all" ? "Search all transactions" : "Search this period"}
              aria-label="Search transactions by category, note, date, account, or amount"
              className={`${FIELD_CLASS} h-11`}
            />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <SelectField
                id="transaction-date-scope"
                label="Dates"
                value={dateScope}
                onChange={handleDateScopeChange}
              >
                <option value="month">By month</option>
                <option value="custom">Custom range</option>
                <option value="all">All time</option>
              </SelectField>
              {dateScope === "month" ? (
                <div role="group" aria-label="Choose transaction month" className="min-w-0">
                  <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
                    Month
                  </p>
                  <div
                    className={`${FIELD_CLASS} mt-2 !flex h-11 items-center focus-within:ring-2 focus-within:ring-accent/40`}
                  >
                    <MonthPicker
                      id="transaction-month"
                      value={month}
                      maxMonth={currentMonthKey()}
                      ariaLabel="Choose transaction month"
                      onChange={handleMonthChange}
                    />
                  </div>
                </div>
              ) : null}
              <SelectField
                id="transaction-kind"
                label="Type"
                value={kindFilter}
                onChange={(event) => {
                  setKindFilter(event.target.value as TransactionKindFilter);
                  resetPagination();
                }}
              >
                <option value="all">All types</option>
                <option value="expense">Expenses</option>
                <option value="income">Income</option>
                <option value="transfer">Transfers</option>
              </SelectField>
              {dateScope === "custom" ? (
                <>
                  <TextField
                    id="transaction-start-date"
                    label="Start date"
                    type="date"
                    className="cashflow-date-input [color-scheme:dark]"
                    value={customStartDate}
                    onChange={(event) => handleCustomDateChange("start", event.target.value)}
                  />
                  <TextField
                    id="transaction-end-date"
                    label="End date"
                    type="date"
                    className="cashflow-date-input [color-scheme:dark]"
                    value={customEndDate}
                    onChange={(event) => handleCustomDateChange("end", event.target.value)}
                  />
                </>
              ) : null}
              {advancedFiltersOpen ? (
                <>
                  <SelectField
                    id="transaction-category"
                    label="Category"
                    value={categoryFilter}
                    onChange={(event) => {
                      setCategoryFilter(event.target.value);
                      resetPagination();
                    }}
                  >
                    <option value="">All categories</option>
                    {categoryOptions.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.label}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    id="transaction-account"
                    label="Account"
                    value={routeFilter.accountId ?? ""}
                    onChange={handleAccountFilterChange}
                    disabled={Boolean(accountsError)}
                  >
                    <option value="">
                      {accountsError ? "Accounts unavailable" : "All accounts"}
                    </option>
                    {accounts?.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.data.name}
                      </option>
                    ))}
                  </SelectField>
                </>
              ) : null}
            </div>
            {invalidCustomRange ? (
              <p role="alert" className="text-sm text-amber-200">
                Choose a start and end date, with the start on or before the end.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-expanded={advancedFiltersOpen}
                onClick={() => setAdvancedFiltersOpen((open) => !open)}
                className={CARD_BUTTON_CLASS}
              >
                {advancedFiltersOpen ? "Fewer filters" : "More filters"}
                {!advancedFiltersOpen && advancedFilterCount > 0
                  ? ` (${advancedFilterCount} on)`
                  : null}
              </button>
              {hasActiveFilters ? (
                <button type="button" onClick={clearFilters} className={CARD_BUTTON_CLASS}>
                  Clear filters
                </button>
              ) : null}
            </div>
          </div>
        </Card>

        {invalidCustomRange ? null : (
          <Card
            id="transactions"
            title={isLoadingTransactions || error ? "Entries" : rangeSummary}
          >
            <EntryMessages
              error={deleteError}
              notice={deleteNotice}
              onUndo={deletedExpense ? () => void handleUndoDelete() : undefined}
            />
            {error ? (
              <>
                <InlineError>Couldn&apos;t load your transactions.</InlineError>
                <button
                  type="button"
                  onClick={() => setReloadKey((key) => key + 1)}
                  className={`${CARD_BUTTON_CLASS} mt-3`}
                >
                  Try again
                </button>
              </>
            ) : isLoadingTransactions ? (
              <div role="status" className="space-y-2">
                <span className="sr-only">Loading transactions</span>
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : visibleRows.length === 0 ? (
              <p className="break-words text-sm text-neutral-400">
                {searchTerm
                  ? `No transactions match “${searchTerm}”${inScope}.`
                  : routeFilter.accountId
                    ? `No ${transactionNoun} for ${routeFilter.accountName || "this account"}${inScope}.`
                    : `No ${transactionNoun}${inScope}.`}
              </p>
            ) : (
              <ul className="divide-y divide-white/10">
                {visibleRows.map((row) => (
                  <TransactionRow
                    key={row.id}
                    row={row}
                    today={today}
                    fallbackCurrency={currency}
                    hideAmounts={hideAmounts}
                    onEdit={startEdit}
                    onDelete={(chosen) => void handleDeleteTransaction(chosen)}
                  />
                ))}
              </ul>
            )}

            {!error &&
            !isLoadingTransactions &&
            visibleRows.length > 0 &&
            (pageIndex > 0 || canGoNextPage) ? (
              <nav
                aria-label="Transaction pages"
                className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3"
              >
                <PageButton
                  label="Previous transaction page"
                  Icon={ChevronLeft}
                  disabled={pageIndex === 0}
                  onClick={handlePreviousPage}
                />
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handlePageJump(Number(pageJumpValue));
                  }}
                  className="flex min-w-0 items-center gap-2 text-sm text-neutral-400"
                >
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label="Jump to transaction page"
                    min={1}
                    max={pageCount ?? undefined}
                    value={pageJumpValue}
                    onChange={(event) => setPageJumpValue(event.target.value)}
                    disabled={!canJump}
                    className={`${FIELD_CLASS} h-11 !w-16 text-center tabular-nums disabled:opacity-60`}
                  />
                  <span className="whitespace-nowrap tabular-nums">of {pageCount ?? "–"}</span>
                  <button type="submit" disabled={!canJump} className={CARD_BUTTON_CLASS}>
                    Go
                  </button>
                </form>
                <PageButton
                  label="Next transaction page"
                  Icon={ChevronRight}
                  disabled={!canGoNextPage}
                  onClick={handleNextPage}
                />
              </nav>
            ) : null}
          </Card>
        )}
      </div>

      <PageDialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open && !savingEdit) cancelEdit();
        }}
        title="Edit transaction"
        description="Its accounts are corrected to match when you save."
      >
        {editing ? (
          <form onSubmit={saveEdit} className="flex min-h-0 flex-1 flex-col">
            <PageDialogBody>
              <div className="pt-1">
                <EntryFields
                  idPrefix="edit-transaction"
                  draft={{
                    kind: editKind,
                    amount: editAmount,
                    date: editDate,
                    note: editNote,
                    category: editCategory,
                    accountId: editAccountId,
                    transfer: editTransfer,
                  }}
                  onKindChange={(kind) => handleEditKindChange(editing.data, kind)}
                  onChange={(change) => {
                    if (change.amount !== undefined) setEditAmount(change.amount);
                    if (change.date !== undefined) setEditDate(change.date);
                    if (change.note !== undefined) setEditNote(change.note);
                    if (change.category !== undefined) setEditCategory(change.category);
                    if (change.accountId !== undefined) setEditAccountId(change.accountId);
                    if (change.transfer !== undefined) setEditTransfer(change.transfer);
                  }}
                  currency={editing.data.currency || currency}
                  categoryOptions={editCategoryOptions}
                  accounts={accounts}
                  accountsUnavailable={Boolean(accountsError)}
                  original={editing.data}
                  hideAmounts={hideAmounts}
                />
              </div>
            </PageDialogBody>
            <PageDialogFooter>
              <button
                type="submit"
                disabled={savingEdit || !accounts?.length || Boolean(accountsError)}
                className={`${SUBMIT_BUTTON_CLASS} w-full`}
              >
                {savingEdit ? "Saving..." : "Save changes"}
              </button>
              <InlineError>{editError}</InlineError>
            </PageDialogFooter>
          </form>
        ) : null}
      </PageDialog>
    </section>
  );
}

function PageButton({
  label,
  Icon,
  disabled,
  onClick,
}: {
  label: string;
  Icon: typeof ChevronLeft;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2a2a2e] text-white transition-colors hover:bg-[#343438] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon aria-hidden="true" className="h-5 w-5" />
    </button>
  );
}
