"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  addDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { CalendarDays, Pencil, X } from "lucide-react";
import clsx from "clsx";

import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import {
  accountsPath,
  budgetPath,
  budgetsPath,
  expensePath,
  expensesPath,
} from "@/lib/db/paths";
import type { AccountBalanceDoc, BudgetDoc, ExpenseDoc } from "@/lib/db/types";
import EntryFields from "@/components/money/EntryFields";
import EntryMessages from "@/components/money/EntryMessages";
import HideAmountsButton from "@/components/money/HideAmountsButton";
import SpendingBlock, { NoBudgetBlock } from "@/components/money/SpendingBlock";
import Card, { CARD_LINK_CLASS, CardSkeleton, InlineError } from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import PageTabs from "@/components/ui/PageTabs";
import Skeleton from "@/components/ui/Skeleton";
import StartDayPrompt from "@/components/day/StartDayPrompt";
import RecurringFeesSection from "@/components/money/RecurringFeesSection";
import FreshStartDialog from "@/components/money/FreshStartDialog";
import CategoryBudgetSection from "@/components/money/CategoryBudgetSection";
import { DEFAULT_INCOME_CATEGORY, displayCategory, listExpenseCategories, listIncomeCategories } from "@/lib/money/categories";
import PortfolioTab from "@/components/money/PortfolioTab";
import BalancesTab from "@/components/money/BalancesTab";
import NetWorthTab from "@/components/money/NetWorthTab";
import InsightsTab from "@/components/money/InsightsTab";
import {
  FINANCE_HERO_BACKGROUND_STYLE,
  FINANCE_HERO_CARD_CLASS,
} from "@/components/money/financeHeroStyles";
import TransactionRow from "@/components/money/TransactionRow";
import { formatCurrencyAmount, getCurrencySymbol } from "@/lib/money/currency";
import {
  convertMinorAmount,
  stageAccountBalanceChange,
} from "@/lib/money/accountBalanceLedger";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { useHideAmounts } from "@/lib/money/useHideAmounts";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { ensureDefaultCashWallet } from "@/lib/money/defaultCashWallet";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";
import {
  buildTransferFields,
  fillTransferSelection,
  isCashWithdrawal,
  isTransfer,
  removeTransferFields,
  transferRoute,
  type TransferSelection,
} from "@/lib/money/transfers";

const TRANSACTION_LOAD_TIMEOUT_MS = 10_000;

function formatMoney(minor: number, currency: string, hideAmounts: boolean = false): string {
  return formatCurrencyAmount(minor / 100, currency, 2, hideAmounts);
}

type BudgetRow = { id: string; data: BudgetDoc };
type ExpenseRow = { id: string; data: ExpenseDoc };
type FinanceAccountRow = { id: string; data: AccountBalanceDoc };
type BudgetMode = "allowance" | "monthly";
type EntryKind = ExpenseDoc["kind"];

const NO_TRANSFER_SELECTION: TransferSelection = { fromId: "", toId: "" };

const TABS = [
  { id: "spending", label: "Spending" },
  { id: "insights", label: "Insights" },
  { id: "budget", label: "Budget" },
  { id: "accounts", label: "Accounts" },
  { id: "investments", label: "Investments" },
  { id: "netWorth", label: "Net worth" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** "Cash withdrawal deleted: BPI to Cash Wallet." */
function transferNotice(
  entry: Pick<ExpenseDoc, "category" | "accountName" | "toAccountName">,
  action: "saved" | "updated" | "deleted" | "restored",
): string {
  return `${displayCategory(entry.category)} ${action}: ${transferRoute(entry)}.`;
}

function monthStartFor(localDate: string): string {
  return `${localDate.slice(0, 7)}-01`;
}

function monthEndFor(localDate: string): string {
  const [year, month] = localDate.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function addDays(localDate: string, days: number): string {
  const date = new Date(`${localDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatShortDate(localDate: string): string {
  const [year, month, day] = localDate.split("-").map(Number);
  if (!year || !month || !day) return localDate;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function defaultBudgetName(mode: BudgetMode, startDate: string, endDate: string): string {
  if (mode === "monthly") return `${startDate.slice(0, 7)} monthly budget`;
  return `${startDate} to ${endDate} allowance`;
}

export default function FinancePage() {
  const { uid, profile } = useUserData();
  const { actualDate, hasActiveDay } = useActiveDay();
  const userCurrency = profile?.currency ?? "PHP";
  // Finance entries default to the current local calendar date, even when the
  // app's active day is being carried over for daily logging.
  const today = actualDate;
  const currentMonthStart = useMemo(() => monthStartFor(today), [today]);
  const currentMonthEnd = useMemo(() => monthEndFor(today), [today]);

  const [activeTab, setActiveTab] = useState<TabId>("spending");
  const [hasVisitedNetWorth, setHasVisitedNetWorth] = useState(false);
  const openTab = (tab: TabId) => {
    if (tab === "netWorth") setHasVisitedNetWorth(true);
    setActiveTab(tab);
  };
  const [hideAmounts, toggleHideAmounts] = useHideAmounts();

  // Spending state
  const [budgets, setBudgets] = useState<BudgetRow[] | null>(null);
  const [allRows, setAllRows] = useState<ExpenseRow[] | null>(null);
  const [financeAccounts, setFinanceAccounts] = useState<FinanceAccountRow[] | null>(null);
  const [financeAccountsError, setFinanceAccountsError] = useState<string | null>(null);
  const [defaultCashAccountId, setDefaultCashAccountId] = useState<string | null>(null);
  const [defaultCashSetupError, setDefaultCashSetupError] = useState<string | null>(null);
  const [transactionsError, setTransactionsError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryNotice, setEntryNotice] = useState<string | null>(null);
  const [dismissedOutsidePeriodKey, setDismissedOutsidePeriodKey] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [category, setCategory] = useState<string>("food");
  const [kind, setKind] = useState<EntryKind>("expense");
  const [transferSelection, setTransferSelection] = useState(NO_TRANSFER_SELECTION);
  const [focusEntryForm, setFocusEntryForm] = useState(false);
  /** Deleting and Undo happen in the list, so their messages show there. */
  const [messagesInList, setMessagesInList] = useState(false);
  // Entry ids being deleted or restored. A second click before React re-renders
  // would otherwise apply the balance change twice.
  const entryWritesInFlight = useRef(new Set<string>());
  const [note, setNote] = useState("");
  const [entryDate, setEntryDate] = useState(today);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const editingExpense = editingExpenseId
    ? allRows?.find((row) => row.id === editingExpenseId)?.data
    : null;
  const entryCurrency = editingExpense?.currency || userCurrency;
  const [deletedExpense, setDeletedExpense] = useState<ExpenseRow | null>(null);
  const [transactionReloadKey, setTransactionReloadKey] = useState(0);
  const [adding, setAdding] = useState(false);
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetFormOpen, setBudgetFormOpen] = useState(false);
  const [freshStartOpen, setFreshStartOpen] = useState(false);
  const [freshStartNotice, setFreshStartNotice] = useState<string | null>(null);
  const [budgetMode, setBudgetMode] = useState<BudgetMode>("allowance");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetStartDate, setBudgetStartDate] = useState(today);
  const [budgetEndDate, setBudgetEndDate] = useState(addDays(today, 6));

  useEffect(() => {
    if (!entryNotice) return;

    const timeoutId = window.setTimeout(() => {
      setEntryNotice(null);
      setDeletedExpense(null);
    }, 4_000);

    return () => window.clearTimeout(timeoutId);
  }, [entryNotice]);

  useEffect(() => {
    setFinanceAccounts(null);
    setFinanceAccountsError(null);
    setDefaultCashAccountId(null);
    setDefaultCashSetupError(null);
    if (!uid) return;

    let active = true;
    void ensureDefaultCashWallet(uid, userCurrency)
      .then((id) => {
        if (active) setDefaultCashAccountId(id);
      })
      .catch(() => {
        if (active) setDefaultCashSetupError("Could not prepare the default cash wallet. Refresh to try again.");
      });
    const unsubscribe = onSnapshot(
      accountsPath(uid),
      (snapshot) => {
        const accounts = snapshot.docs.flatMap((account) => {
            const data = account.data();
            return isLegacySeededAccount(data)
              ? []
              : [{ id: account.id, data }];
          });
        accounts.sort(
          (left, right) =>
            Number(Boolean(right.data.isDefaultCashWallet)) -
            Number(Boolean(left.data.isDefaultCashWallet)),
        );
        setFinanceAccounts(accounts);
        setDefaultCashAccountId(accounts.find((account) => account.data.isDefaultCashWallet)?.id ?? null);
        setFinanceAccountsError(null);
      },
      (error) => {
        setFinanceAccounts([]);
        setFinanceAccountsError(error.message);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid, userCurrency]);

  useEffect(() => {
    if (editingExpenseId || accountId || !defaultCashAccountId) return;
    if (financeAccounts?.some((account) => account.id === defaultCashAccountId)) {
      setAccountId(defaultCashAccountId);
    }
  }, [accountId, defaultCashAccountId, editingExpenseId, financeAccounts]);

  // Fill the sides of a transfer that have not been chosen.
  const editingSavedTransfer = Boolean(editingExpense && isTransfer(editingExpense));
  useEffect(() => {
    if (kind !== "transfer" || !financeAccounts) return;
    setTransferSelection((current) => {
      const next = fillTransferSelection(financeAccounts, current);
      return next.fromId === current.fromId && next.toId === current.toId ? current : next;
    });
  }, [kind, financeAccounts, transferSelection]);

  // Opened from an account card or the list: bring the form into view, ready for the amount.
  useEffect(() => {
    if (!focusEntryForm || activeTab !== "spending") return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById("cashflow-entry")?.scrollIntoView({ block: "start" });
      document.getElementById("cashflow-amount")?.focus({ preventScroll: true });
      setFocusEntryForm(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab, focusEntryForm]);

  const expenseCategoryOptions = useMemo(() => listExpenseCategories(profile), [profile]);
  const categoryOptions = kind === "income" ? listIncomeCategories() : expenseCategoryOptions;

  const activeBudget = useMemo(() => {
    if (!budgets?.length) return null;
    return budgets.find((budget) => budget.data.active) ?? null;
  }, [budgets]);

  const periodStart = activeBudget?.data.startDate ?? currentMonthStart;
  const periodEnd = activeBudget?.data.endDate ?? currentMonthEnd;
  const rows = useMemo(
    () => allRows?.filter((row) => row.data.localDate >= periodStart && row.data.localDate <= periodEnd) ?? null,
    [allRows, periodStart, periodEnd],
  );
  const entryOutsidePeriod = entryDate < periodStart || entryDate > periodEnd;
  const outsidePeriodNoticeKey = `${entryDate}:${periodStart}:${periodEnd}`;

  useEffect(() => {
    if (!activeBudget) {
      setBudgetStartDate((prev) => (prev === today ? prev : today));
      setBudgetEndDate((prev) => (prev === addDays(today, 6) ? prev : addDays(today, 6)));
      return;
    }

    setBudgetMode(activeBudget.data.mode);
    setBudgetAmount(String(activeBudget.data.amountMinor / 100));
    setBudgetStartDate(activeBudget.data.startDate);
    setBudgetEndDate(activeBudget.data.endDate);
  }, [activeBudget, today]);

  useEffect(() => {
    if (budgetMode !== "monthly") return;
    setBudgetStartDate(currentMonthStart);
    setBudgetEndDate(currentMonthEnd);
  }, [budgetMode, currentMonthEnd, currentMonthStart]);

  useEffect(() => {
    if (!editingExpenseId) setEntryDate(today);
  }, [editingExpenseId, today]);

  useEffect(() => {
    setBudgets(null);
    if (!uid) return;
    const q = query(budgetsPath(uid), orderBy("updatedAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setBudgets(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
        setPageError(null);
      },
      (err) => {
        setPageError(err.message);
        setBudgets([]);
      },
    );
    return unsub;
  }, [uid]);

  // Keep complete transaction history; only budget calculations use the active period.
  useEffect(() => {
    let receivedSnapshot = false;
    setAllRows(null);
    setTransactionsError(null);
    if (!uid) return;
    const q = query(
      expensesPath(uid),
      orderBy("localDate", "desc"),
    );
    const timeoutId = window.setTimeout(() => {
      if (receivedSnapshot) return;
      setAllRows([]);
      setTransactionsError(
        "Recent transactions have not responded yet. Check your Firestore connection and try again.",
      );
    }, TRANSACTION_LOAD_TIMEOUT_MS);
    const unsub = onSnapshot(
      q,
      (snap) => {
        receivedSnapshot = true;
        window.clearTimeout(timeoutId);
        setAllRows(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
        setTransactionsError(null);
      },
      (err) => {
        receivedSnapshot = true;
        window.clearTimeout(timeoutId);
        setTransactionsError(err.message);
        setAllRows([]);
      },
    );
    return () => {
      window.clearTimeout(timeoutId);
      unsub();
    };
  }, [uid, transactionReloadKey]);

  const periodExpenseMinor = useMemo(() => {
    if (!rows) return 0;
    let exp = 0;
    for (const r of rows) {
      if (r.data.kind === "expense") exp += r.data.amountMinor;
    }
    return exp;
  }, [rows]);

  const spendByCategory = useMemo(() => {
    const map = new Map<string, number>();
    if (!rows) return map;
    for (const r of rows) {
      if (r.data.kind === "expense") {
        const cat = r.data.category || "other";
        map.set(cat, (map.get(cat) || 0) + r.data.amountMinor);
      }
    }
    return map;
  }, [rows]);

  const budgetAmountMinor = activeBudget?.data.amountMinor ?? 0;
  const budgetRemainingMinor = Math.max(0, budgetAmountMinor - periodExpenseMinor);
  const budgetOverMinor = Math.max(0, periodExpenseMinor - budgetAmountMinor);
  const spentPercent =
    budgetAmountMinor > 0 ? Math.min(100, Math.round((periodExpenseMinor / budgetAmountMinor) * 100)) : 0;

  const handleSaveBudget = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!uid) return;

      const parsed = parseFloat(budgetAmount);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setBudgetError("Please enter a valid budget amount.");
        return;
      }
      if (budgetEndDate < budgetStartDate) {
        setBudgetError("Budget end date must be after the start date.");
        return;
      }

      setSavingBudget(true);
      setBudgetError(null);

      try {
        const amountMinor = Math.round(parsed * 100);
        const name = defaultBudgetName(budgetMode, budgetStartDate, budgetEndDate);
        const now = serverTimestamp() as any;

        if (budgets?.length) {
          await Promise.all(
            budgets
              .filter((budget) => budget.id !== activeBudget?.id && budget.data.active)
              .map((budget) =>
                setDoc(
                  budgetPath(uid, budget.id),
                  { active: false, updatedAt: now } as Partial<BudgetDoc>,
                  { merge: true },
                ),
              ),
          );
        }

        const payload = {
          name,
          mode: budgetMode,
          amountMinor,
          currency: userCurrency,
          startDate: budgetStartDate,
          endDate: budgetEndDate,
          active: true,
          updatedAt: now,
          ...(activeBudget ? {} : { createdAt: now }),
        };

        if (activeBudget) {
          await setDoc(budgetPath(uid, activeBudget.id), payload as BudgetDoc, { merge: true });
        } else {
          await addDoc(budgetsPath(uid), payload as BudgetDoc);
        }

        setBudgetFormOpen(false);
      } catch (err) {
        setBudgetError(err instanceof Error ? err.message : "Failed to save budget.");
      } finally {
        setSavingBudget(false);
      }
    },
    [
      activeBudget,
      budgetAmount,
      budgetEndDate,
      budgetMode,
      budgets,
      budgetStartDate,
      uid,
      userCurrency,
    ],
  );

  const handleAddExpense = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!uid) return;
      if (!financeAccounts) {
        setEntryError("Accounts are still loading. Try again in a moment.");
        return;
      }
      if (financeAccountsError) {
        setEntryError("Accounts could not load. Reconnect and try again.");
        return;
      }
      const savingTransfer = kind === "transfer";
      const selectedAccount = financeAccounts.find(
        (account) => account.id === (savingTransfer ? transferSelection.fromId : accountId),
      );
      const destinationAccount = savingTransfer
        ? financeAccounts.find((account) => account.id === transferSelection.toId)
        : undefined;
      if (savingTransfer && (!selectedAccount || !destinationAccount)) {
        setEntryError("Choose the accounts to transfer from and to.");
        return;
      }
      if (!selectedAccount) {
        setEntryError("Choose the account or cash balance for this entry.");
        return;
      }
      const originalEntry = editingExpenseId
        ? allRows?.find((row) => row.id === editingExpenseId)?.data ?? null
        : null;
      if (editingExpenseId && !originalEntry) {
        setEntryError("Could not load the original entry. Refresh the list and try again.");
        return;
      }

      const num = parseFloat(amount);
      if (!Number.isFinite(num) || num <= 0) {
        setEntryError("Please enter a valid positive amount.");
        return;
      }
      const amountMinor = Math.round(num * 100);

      setAdding(true);
      setEntryError(null);
      setEntryNotice(null);

      try {
        const trimmedNote = note.trim();
        const localDate = entryDate || today;
        const buildAccountFields = async () => {
          const accountCurrency = selectedAccount.data.currency || userCurrency;
          const accountAmountMinor = await convertMinorAmount(
            amountMinor,
            entryCurrency,
            accountCurrency,
          );
          return {
            kind,
            category: category.trim() || (kind === "income" ? DEFAULT_INCOME_CATEGORY : "other"),
            accountId: selectedAccount.id,
            accountName: selectedAccount.data.name,
            accountBalanceDeltaMinor: kind === "income" ? accountAmountMinor : -accountAmountMinor,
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
          localDate,
          ...entryFields,
          date: serverTimestamp() as any,
          createdAt: originalEntry?.createdAt ?? (serverTimestamp() as any),
          ...(trimmedNote ? { note: trimmedNote } : {}),
          updatedAt: serverTimestamp() as any,
        };

        const expenseCollection = expensesPath(uid);
        const batch = writeBatch(expenseCollection.firestore);
        stageAccountBalanceChange(
          batch,
          uid,
          originalEntry,
          payload,
          new Set(financeAccounts.map((account) => account.id)),
          expenseCollection.firestore,
        );
        if (editingExpenseId) {
          batch.update(expensePath(uid, editingExpenseId), {
            ...(savingTransfer ? {} : removeTransferFields()),
            ...payload,
            note: trimmedNote || deleteField(),
          });
        } else {
          batch.set(doc(expenseCollection), payload);
        }
        const write = batch.commit();
        const writeStatus = await waitForWriteAcknowledgement(write);

        setAmount("");
        setAccountId(defaultCashAccountId ?? "");
        setTransferSelection(NO_TRANSFER_SELECTION);
        setNote("");
        setEditingExpenseId(null);
        setDeletedExpense(null);
        const successNotice = savingTransfer
          ? transferNotice(payload, editingExpenseId ? "updated" : "saved")
          : localDate < periodStart || localDate > periodEnd
            ? "Saved to " + selectedAccount.data.name + " for " + formatShortDate(localDate) + ". It is outside the budget period, so it won't count toward the budget."
            : editingExpenseId
              ? "Entry updated in " + selectedAccount.data.name + "."
              : "Entry saved to " + selectedAccount.data.name + ".";

        if (writeStatus === "pending") {
          const pendingNotice = successNotice + " Saved on this device; it will sync later.";
          setEntryNotice(pendingNotice);
          void write
            .then(() => {
              setEntryNotice((current) =>
                current === pendingNotice ? successNotice : current,
              );
            })
            .catch((err) => {
              setEntryError(
                err instanceof Error ? err.message : "Failed to save entry.",
              );
              setEntryNotice(null);
            });
        } else {
          setEntryNotice(successNotice);
        }
      } catch (err) {
        setEntryError(err instanceof Error ? err.message : "Failed to save entry.");
      } finally {
        setAdding(false);
      }
    },
    [
      uid,
      amount,
      userCurrency,
      entryCurrency,
      kind,
      category,
      entryDate,
      today,
      note,
      accountId,
      transferSelection,
      financeAccounts,
      financeAccountsError,
      defaultCashAccountId,
      allRows,
      editingExpenseId,
      periodEnd,
      periodStart,
    ],
  );

  const handleEditExpense = useCallback((row: ExpenseRow) => {
    setEditingExpenseId(row.id);
    setAmount(String(row.data.amountMinor / 100));
    setAccountId(row.data.accountId ?? "");
    setKind(row.data.kind);
    setTransferSelection(
      isTransfer(row.data)
        ? { fromId: row.data.accountId ?? "", toId: row.data.toAccountId ?? "" }
        : NO_TRANSFER_SELECTION,
    );
    setCategory(isTransfer(row.data) ? "food" : row.data.category || "other");
    setEntryDate(row.data.localDate || today);
    setNote(row.data.note ?? "");
    setEntryError(null);
    setEntryNotice(null);
  }, [today]);

  const handleCancelEdit = useCallback(() => {
    setEditingExpenseId(null);
    setAmount("");
    setAccountId("");
    setTransferSelection(NO_TRANSFER_SELECTION);
    setNote("");
    setEntryDate(today);
    setEntryError(null);
  }, [today]);

  const handleKindChange = (nextKind: EntryKind) => {
    if (nextKind === kind) return;
    // While editing, carry the entry's account to the matching side: money
    // leaves an expense's account and arrives in an income's account.
    if (nextKind === "transfer") {
      if (editingExpenseId && !editingSavedTransfer) {
        setTransferSelection(
          kind === "income" ? { fromId: "", toId: accountId } : { fromId: accountId, toId: "" },
        );
      }
    } else {
      if (editingSavedTransfer) {
        setAccountId(nextKind === "income" ? transferSelection.toId : transferSelection.fromId);
      }
      setCategory(nextKind === "income" ? DEFAULT_INCOME_CATEGORY : "food");
    }
    setKind(nextKind);
  };

  const handleStartTransfer = (selection: TransferSelection) => {
    if (editingExpenseId) setAccountId("");
    setEditingExpenseId(null);
    setKind("transfer");
    setTransferSelection(selection);
    setAmount("");
    setNote("");
    setEntryDate(today);
    setEntryError(null);
    setEntryNotice(null);
    setDeletedExpense(null);
    setActiveTab("spending");
    setFocusEntryForm(true);
  };

  const handleDeleteExpense = useCallback(
    async (row: ExpenseRow) => {
      if (!uid) return;
      if (row.data.accountId && !financeAccounts) {
        setEntryError("Accounts are still loading. Try deleting this entry again in a moment.");
        return;
      }
      if (row.data.accountId && financeAccountsError) {
        setEntryError("Accounts could not load. Reconnect before deleting this entry.");
        return;
      }
      if (entryWritesInFlight.current.has(row.id)) return;
      entryWritesInFlight.current.add(row.id);
      try {
        setEntryError(null);
        setEntryNotice(null);
        setDeletedExpense(row);
        const expenseCollection = expensesPath(uid);
        const batch = writeBatch(expenseCollection.firestore);
        stageAccountBalanceChange(
          batch,
          uid,
          row.data,
          null,
          new Set((financeAccounts ?? []).map((account) => account.id)),
          expenseCollection.firestore,
        );
        batch.delete(expensePath(uid, row.id));
        const write = batch.commit();
        const writeStatus = await waitForWriteAcknowledgement(write);
        const successNotice = isTransfer(row.data)
          ? transferNotice(row.data, "deleted")
          : "Entry deleted from " + (row.data.accountName || "its account") + ".";
        if (writeStatus === "pending") {
          const pendingNotice = successNotice + " Saved on this device; it will sync later.";
          setEntryNotice(pendingNotice);
          void write
            .then(() => {
              setEntryNotice((current) =>
                current === pendingNotice ? successNotice : current,
              );
            })
            .catch((err) => {
              setEntryError(
                err instanceof Error ? err.message : "Failed to delete entry.",
              );
              setEntryNotice(null);
              setDeletedExpense(null);
            });
        } else {
          setEntryNotice(successNotice);
        }
      } catch (err) {
        setDeletedExpense(null);
        setEntryError(err instanceof Error ? err.message : "Failed to delete entry.");
      } finally {
        entryWritesInFlight.current.delete(row.id);
      }
    },
    [uid, financeAccounts, financeAccountsError],
  );

  const handleUndoDelete = useCallback(async () => {
    if (!uid || !deletedExpense) return;
    if (deletedExpense.data.accountId && !financeAccounts) {
      setEntryError("Accounts are still loading. Try restoring this entry again in a moment.");
      return;
    }
    if (deletedExpense.data.accountId && financeAccountsError) {
      setEntryError("Accounts could not load. Reconnect before restoring this entry.");
      return;
    }
    const restored = deletedExpense;
    if (entryWritesInFlight.current.has(restored.id)) return;
    entryWritesInFlight.current.add(restored.id);
    try {
      setEntryError(null);
      const expenseCollection = expensesPath(uid);
      const batch = writeBatch(expenseCollection.firestore);
      stageAccountBalanceChange(
        batch,
        uid,
        null,
        restored.data,
        new Set((financeAccounts ?? []).map((account) => account.id)),
        expenseCollection.firestore,
      );
      batch.set(expensePath(uid, restored.id), restored.data);
      const write = batch.commit();
      // The write is queued, even offline, so Undo must not be offered again.
      setDeletedExpense((current) => (current?.id === restored.id ? null : current));
      const writeStatus = await waitForWriteAcknowledgement(write);
      const successNotice = isTransfer(restored.data)
        ? transferNotice(restored.data, "restored")
        : "Entry restored to " + (restored.data.accountName || "its account") + ".";
      if (writeStatus === "pending") {
        const pendingNotice = successNotice + " Saved on this device; it will sync later.";
        setEntryNotice(pendingNotice);
        void write
          .then(() => {
            setEntryNotice((current) => (current === pendingNotice ? successNotice : current));
          })
          .catch((err) => {
            setEntryError(err instanceof Error ? err.message : "Failed to restore entry.");
            setEntryNotice((current) => (current === pendingNotice ? null : current));
          });
      } else {
        setEntryNotice(successNotice);
      }
    } catch (err) {
      // Nothing was restored, so offer Undo again unless another entry was deleted since.
      setDeletedExpense((current) => current ?? restored);
      setEntryError(err instanceof Error ? err.message : "Failed to restore entry.");
    } finally {
      entryWritesInFlight.current.delete(restored.id);
    }
  }, [deletedExpense, uid, financeAccounts, financeAccountsError]);

  if (!uid) return null;

  const transferMode = kind === "transfer";
  const needsSecondAccount =
    transferMode && financeAccounts !== null && !financeAccountsError && financeAccounts.length < 2;
  const transferFrom = financeAccounts?.find((account) => account.id === transferSelection.fromId);
  const transferTo = financeAccounts?.find((account) => account.id === transferSelection.toId);
  const entryAccountsChosen = transferMode ? Boolean(transferFrom && transferTo) : Boolean(accountId);
  // New entries need a day in progress. Saved ones can always be corrected.
  const showEntryForm = hasActiveDay || editingExpenseId !== null;
  const submitLabel = editingExpenseId
    ? "Update"
    : !transferMode
      ? "Save entry"
      : isCashWithdrawal(transferFrom?.data, transferTo?.data)
        ? "Withdraw cash"
        : "Transfer money";

  return (
    <section className="space-y-6">
      <div className="space-y-3">
        <PageHeader title="Finances">
          <HideAmountsButton hidden={hideAmounts} onToggle={toggleHideAmounts} />
        </PageHeader>
        <PageTabs label="Finances" tabs={TABS} active={activeTab} onChange={openTab} />
      </div>

      {pageError ? (
        <InlineError>Couldn&apos;t load your budget. Reload the page to try again.</InlineError>
      ) : null}

      {/* Active Tab Views */}
      {hasVisitedNetWorth && (
        <div hidden={activeTab !== "netWorth"}>
          <NetWorthTab
            uid={uid}
            isActive={activeTab === "netWorth"}
            userCurrency={userCurrency}
            hideAmounts={hideAmounts}
            onOpenAccounts={() => setActiveTab("accounts")}
            onOpenInvestments={() => setActiveTab("investments")}
          />
        </div>
      )}

      {activeTab === "accounts" && (
        <BalancesTab
          uid={uid}
          userCurrency={userCurrency}
          hideAmounts={hideAmounts}
          transactions={allRows}
          defaultCashSetupError={defaultCashSetupError}
          transactionsError={transactionsError}
          onRetryTransactions={() => setTransactionReloadKey((key) => key + 1)}
          onStartTransfer={handleStartTransfer}
        />
      )}

      {activeTab === "investments" && (
        <PortfolioTab uid={uid} userCurrency={userCurrency} hideAmounts={hideAmounts} />
      )}

      {activeTab === "insights" && (
        <InsightsTab uid={uid} today={today} currency={userCurrency} hideAmounts={hideAmounts} />
      )}

      {activeTab === "budget" && (
        <div className="space-y-6">
          <div
            style={FINANCE_HERO_BACKGROUND_STYLE}
            className={FINANCE_HERO_CARD_CLASS}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              {activeBudget ? (
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-[#c0d8cd]">
                    <CalendarDays aria-hidden="true" className="h-4 w-4 text-[#78d9a8]" />
                    <span>{activeBudget.data.mode === "monthly" ? "Monthly" : "Allowance cycle"}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(activeBudget.data.startDate)} to {formatShortDate(activeBudget.data.endDate)}</span>
                  </div>
                  <p className="mt-3 text-sm text-[#c0d8cd]">Left to spend</p>
                  <h2 className={clsx("mt-0.5 text-3xl font-extrabold tracking-tight sm:text-4xl", budgetOverMinor > 0 ? "text-rose-300" : "text-white")}>
                    {budgetOverMinor > 0
                      ? `Over by ${formatMoney(budgetOverMinor, userCurrency, hideAmounts)}`
                      : `${formatMoney(budgetRemainingMinor, userCurrency, hideAmounts)} left`}
                  </h2>
                  <p className="mt-1 text-sm text-[#c0d8cd]">
                    {formatMoney(periodExpenseMinor, userCurrency, hideAmounts)} spent of {formatMoney(budgetAmountMinor, userCurrency, hideAmounts)}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    Resets {formatShortDate(activeBudget.data.endDate)}
                  </p>
                </div>
              ) : (
                <div>
                  <h3 className="text-lg font-semibold text-white">Budget period</h3>
                  <p className="mt-1 text-sm text-neutral-300">
                    Set a monthly budget or an allowance cycle, then assign limits to categories.
                  </p>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {activeBudget ? (
                  <button
                    type="button"
                    onClick={() => setBudgetFormOpen((prev) => !prev)}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[#78d9a8]/25 bg-[#164736] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1a5540]"
                  >
                    <Pencil className="h-4 w-4" />
                    {budgetFormOpen ? "Close editor" : "Edit budget"}
                  </button>
                ) : null}
              </div>
            </div>

            {activeBudget ? (
              <div
                role="progressbar"
                aria-label="Budget spent"
                aria-valuemin={0}
                aria-valuemax={budgetAmountMinor}
                aria-valuenow={Math.min(periodExpenseMinor, budgetAmountMinor)}
                className="mt-5 h-2 overflow-hidden rounded-full bg-[#164736]"
              >
                <div
                  className={`h-full rounded-full transition-[width] ${budgetOverMinor > 0 ? "bg-rose-400" : "bg-[#78d9a8]"}`}
                  style={{ width: `${spentPercent}%` }}
                />
              </div>
            ) : null}

            {freshStartNotice ? (
              <p role="status" className="mt-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {freshStartNotice}
              </p>
            ) : null}

            {budgetError ? (
              <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {budgetError}
              </div>
            ) : null}

            {(budgetFormOpen || !activeBudget) && (
              <form onSubmit={handleSaveBudget} className={clsx(
                "mt-5 grid grid-cols-1 gap-4 border-t pt-5 sm:grid-cols-5",
                "border-white/15",
              )}>
                <div>
                  <label htmlFor="budget-mode" className="text-sm text-neutral-300">Mode</label>
                  <select
                    id="budget-mode"
                    value={budgetMode}
                    onChange={(e) => setBudgetMode(e.target.value as BudgetMode)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-white/40"
                  >
                    <option value="allowance">Allowance cycle</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="budget-amount" className="text-sm text-neutral-300">Budget ({getCurrencySymbol(userCurrency)})</label>
                  <input
                    id="budget-amount"
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder="0.00"
                    value={budgetAmount}
                    onChange={(e) => setBudgetAmount(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-white/40"
                  />
                </div>

                <div>
                  <label htmlFor="budget-start" className="text-sm text-neutral-300">Start</label>
                  <input
                    id="budget-start"
                    type="date"
                    value={budgetStartDate}
                    disabled={budgetMode === "monthly"}
                    onChange={(e) => setBudgetStartDate(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-white/40"
                  />
                </div>

                <div>
                  <label htmlFor="budget-end" className="text-sm text-neutral-300">End</label>
                  <input
                    id="budget-end"
                    type="date"
                    value={budgetEndDate}
                    disabled={budgetMode === "monthly"}
                    onChange={(e) => setBudgetEndDate(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-white/40"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={savingBudget}
                    className={clsx(
                      "h-11 w-full rounded-full text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                      "bg-[#78d9a8] text-[#0b3328] hover:bg-[#64c892]",
                    )}
                  >
                    {savingBudget ? "Saving..." : "Save Budget"}
                  </button>
                </div>
              </form>
            )}
          </div>

          <CategoryBudgetSection
            uid={uid}
            activeBudget={activeBudget}
            profile={profile}
            spendByCategory={spendByCategory}
            currency={userCurrency}
            hideAmounts={hideAmounts}
          />
        </div>
      )}

      {activeTab === "spending" && (
        // Two columns on desktop. On phones they dissolve into one, in `order`.
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)] lg:items-start">
          <div className="contents lg:block lg:space-y-3">
            <div className="order-1 min-w-0">
              {budgets === null ? (
                <CardSkeleton />
              ) : activeBudget ? (
                <SpendingBlock
                  budget={activeBudget.data}
                  spentMinor={periodExpenseMinor}
                  currency={userCurrency}
                  hideAmounts={hideAmounts}
                  notice={freshStartNotice}
                  canStartFresh={budgets !== null}
                  onEditBudget={() => setActiveTab("budget")}
                  onStartFresh={() => {
                    setFreshStartNotice(null);
                    setFreshStartOpen(true);
                  }}
                />
              ) : (
                <NoBudgetBlock
                  onCreate={() => {
                    setActiveTab("budget");
                    setBudgetFormOpen(true);
                  }}
                />
              )}
            </div>
            <div className="order-3 min-w-0">
              <Card
                id="recent-transactions"
                title="Recent transactions"
                action={
                  allRows?.length ? (
                    <Link href="/money/transactions" className={CARD_LINK_CLASS}>
                      View all
                    </Link>
                  ) : null
                }
              >
                {messagesInList || !showEntryForm ? (
                  <EntryMessages
                    error={entryError}
                    notice={entryNotice}
                    onUndo={deletedExpense ? () => void handleUndoDelete() : undefined}
                  />
                ) : null}
                {transactionsError ? (
                  <>
                    <InlineError>Couldn&apos;t load your transactions.</InlineError>
                    <button
                      type="button"
                      onClick={() => setTransactionReloadKey((key) => key + 1)}
                      className={`${CARD_BUTTON_CLASS} mt-3`}
                    >
                      Try again
                    </button>
                  </>
                ) : !allRows ? (
                  <Skeleton className="h-24 w-full" />
                ) : allRows.length === 0 ? (
                  <p className="text-sm text-neutral-400">Your latest entries will show here.</p>
                ) : (
                  <ul className="divide-y divide-white/10">
                    {allRows.slice(0, 5).map((row) => (
                      <TransactionRow
                        key={row.id}
                        row={row}
                        today={today}
                        fallbackCurrency={userCurrency}
                        hideAmounts={hideAmounts}
                        onEdit={(chosen) => {
                          handleEditExpense(chosen);
                          // The form is above the list, out of sight on a phone.
                          setFocusEntryForm(true);
                        }}
                        onDelete={(chosen) => {
                          setMessagesInList(true);
                          void handleDeleteExpense(chosen);
                        }}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
          <div className="contents lg:block lg:space-y-3">
            <div className="order-2 min-w-0">
              {showEntryForm ? (
                <div id="cashflow-entry" className="min-w-0 scroll-mt-4">
                  <Card
                    id="entry"
                    title={editingExpenseId ? "Edit entry" : "New entry"}
                    action={
                      editingExpenseId ? (
                        <button type="button" onClick={handleCancelEdit} className={CARD_LINK_CLASS}>
                          Cancel edit
                        </button>
                      ) : null
                    }
                  >
                    {messagesInList ? null : (
                      <EntryMessages error={entryError} notice={entryNotice} />
                    )}
                    <form
                      onSubmit={(event) => {
                        setMessagesInList(false);
                        void handleAddExpense(event);
                      }}
                      className="space-y-4"
                    >
                      <EntryFields
                        idPrefix="cashflow"
                        draft={{
                          kind,
                          amount,
                          date: entryDate,
                          note,
                          category,
                          accountId,
                          transfer: transferSelection,
                        }}
                        onKindChange={handleKindChange}
                        onChange={(change) => {
                          if (change.amount !== undefined) setAmount(change.amount);
                          if (change.date !== undefined) setEntryDate(change.date);
                          if (change.note !== undefined) setNote(change.note);
                          if (change.category !== undefined) setCategory(change.category);
                          if (change.accountId !== undefined) setAccountId(change.accountId);
                          if (change.transfer !== undefined) setTransferSelection(change.transfer);
                        }}
                        currency={entryCurrency}
                        categoryOptions={categoryOptions}
                        accounts={financeAccounts}
                        accountsUnavailable={Boolean(financeAccountsError)}
                        original={editingExpense}
                        hideAmounts={hideAmounts}
                        needsSecondAccount={needsSecondAccount}
                        onOpenAccounts={() => setActiveTab("accounts")}
                      />
                      {activeBudget &&
                      !transferMode &&
                      entryOutsidePeriod &&
                      dismissedOutsidePeriodKey !== outsidePeriodNoticeKey ? (
                        <div role="status" className="flex items-start gap-1 text-sm text-amber-200">
                          <span className="flex-1 pt-2.5">
                            This date is outside your budget period, so it won&apos;t count toward the
                            budget.
                          </span>
                          <button
                            type="button"
                            onClick={() => setDismissedOutsidePeriodKey(outsidePeriodNoticeKey)}
                            aria-label="Dismiss budget period notice"
                            className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                          >
                            <X aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>
                      ) : null}
                      {needsSecondAccount ? null : (
                        <button
                          type="submit"
                          disabled={
                            adding ||
                            !entryAccountsChosen ||
                            !financeAccounts?.length ||
                            Boolean(financeAccountsError)
                          }
                          className={CARD_BUTTON_CLASS}
                        >
                          {adding ? "Saving..." : submitLabel}
                        </button>
                      )}
                    </form>
                  </Card>
                </div>
              ) : (
                <StartDayPrompt action="log spending" />
              )}
            </div>
            <div className="order-4 min-w-0">
              <RecurringFeesSection
                uid={uid}
                profile={profile}
                currency={userCurrency}
                today={today}
                hideAmounts={hideAmounts}
              />
            </div>
          </div>
        </div>
      )}

      {freshStartOpen && budgets ? (
        <FreshStartDialog
          uid={uid}
          today={today}
          userCurrency={userCurrency}
          hideAmounts={hideAmounts}
          budgets={budgets}
          activeBudget={activeBudget}
          defaultCategoryBudgets={profile?.budgets}
          onClose={() => setFreshStartOpen(false)}
          onComplete={() => {
            setFreshStartOpen(false);
            setFreshStartNotice("Fresh start saved. Your previous transactions remain in history.");
          }}
        />
      ) : null}

    </section>
  );
}
