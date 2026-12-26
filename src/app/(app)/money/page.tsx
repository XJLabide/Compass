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
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  TrendingUp,
  Wallet,
  DollarSign,
  Eye,
  EyeOff,
  Pencil,
  RotateCcw,
  Scale,
  PieChart,
  X,
} from "lucide-react";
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
import TransferFields from "@/components/money/TransferFields";
import { formatCurrencyAmount, getCurrencySymbol } from "@/lib/money/currency";
import {
  convertMinorAmount,
  stageAccountBalanceChange,
} from "@/lib/money/accountBalanceLedger";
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

const WRITE_ACK_GUARD_MS = 1200;
const TRANSACTION_LOAD_TIMEOUT_MS = 10_000;

function waitForWriteAcknowledgement(
  write: Promise<unknown>,
): Promise<"saved" | "pending"> {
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

function formatMoney(minor: number, currency: string, hideAmounts: boolean = false): string {
  return formatCurrencyAmount(minor / 100, currency, 2, hideAmounts);
}

type BudgetRow = { id: string; data: BudgetDoc };
type ExpenseRow = { id: string; data: ExpenseDoc };
type FinanceAccountRow = { id: string; data: AccountBalanceDoc };
type BudgetMode = "allowance" | "monthly";
type EntryKind = ExpenseDoc["kind"];

const NO_TRANSFER_SELECTION: TransferSelection = { fromId: "", toId: "" };

const ENTRY_KINDS: Array<{ id: EntryKind; label: string; selectedClassName: string }> = [
  { id: "expense", label: "Expense", selectedClassName: "border-accent/40 bg-accent/10 text-accent" },
  { id: "income", label: "Income", selectedClassName: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  { id: "transfer", label: "Transfer", selectedClassName: "border-neutral-500/60 bg-neutral-700 text-neutral-100" },
];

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

  const [activeTab, setActiveTab] = useState<"spending" | "netWorth" | "budget" | "accounts" | "investments" | "insights">("spending");
  const [hasVisitedNetWorth, setHasVisitedNetWorth] = useState(false);
  const [hideAmounts, setHideAmounts] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("compass_finances_privacy_mode") === "true";
  });

  const toggleHideAmounts = () => {
    setHideAmounts((prev) => {
      const next = !prev;
      localStorage.setItem("compass_finances_privacy_mode", next.toString());
      return next;
    });
  };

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
  const amountInputRef = useRef<HTMLInputElement>(null);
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

  // An account card opened the transfer form: bring it into view, ready for the amount.
  useEffect(() => {
    if (!focusEntryForm || activeTab !== "spending" || !hasActiveDay) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById("cashflow-entry")?.scrollIntoView({ block: "start" });
      amountInputRef.current?.focus({ preventScroll: true });
      setFocusEntryForm(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab, focusEntryForm, hasActiveDay]);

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
            ? "Saved to " + selectedAccount.data.name + " for " + localDate + ". It is outside the current budget period and will not affect this budget."
            : editingExpenseId
              ? "Entry updated in " + selectedAccount.data.name + "."
              : "Entry saved to " + selectedAccount.data.name + ".";

        if (writeStatus === "pending") {
          const pendingNotice = successNotice + " Saved locally; syncing to Firestore.";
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
          const pendingNotice = successNotice + " Saved locally; syncing to Firestore.";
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
        const pendingNotice = successNotice + " Saved locally; syncing to Firestore.";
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
  const submitLabel = editingExpenseId
    ? "Update"
    : !transferMode
      ? "Log Entry"
      : isCashWithdrawal(transferFrom?.data, transferTo?.data)
        ? "Withdraw cash"
        : "Transfer money";

  return (
    <section className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-1 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-100">Finances</h1>
            <button
              onClick={toggleHideAmounts}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-neutral-800/80 px-2.5 py-1 text-xs font-medium text-muted transition hover:border-neutral-600 hover:text-neutral-100"
              title={hideAmounts ? "Show Amounts" : "Hide Amounts (Privacy Mode)"}
            >
              {hideAmounts ? (
                <>
                  <EyeOff className="h-3.5 w-3.5 text-amber-400" />
                  <span className="text-[11px] text-amber-400 font-semibold">Hidden</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5 text-muted" />
                  <span className="text-[11px]">Hide</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Finance Tabs */}
      <div className="flex overflow-x-auto whitespace-nowrap scrollbar-none">
        <button
          onClick={() => setActiveTab("spending")}
          className={clsx(
            "flex items-center gap-1.5 border-b-2 px-3 sm:px-4 py-2.5 text-xs font-semibold transition shrink-0",
            activeTab === "spending"
              ? "border-accent text-accent"
              : "border-transparent text-muted hover:text-neutral-200",
          )}
        >
          <DollarSign className="h-4 w-4" />
          Spending
        </button>
        <button
          onClick={() => setActiveTab("insights")}
          className={clsx(
            "flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition sm:px-4",
            activeTab === "insights"
              ? "border-accent text-accent"
              : "border-transparent text-muted hover:text-neutral-200",
          )}
        >
          <PieChart className="h-4 w-4" />
          Insights
        </button>
        <button
          onClick={() => setActiveTab("budget")}
          className={clsx(
            "flex items-center gap-1.5 border-b-2 px-3 sm:px-4 py-2.5 text-xs font-semibold transition shrink-0",
            activeTab === "budget"
              ? "border-accent text-accent"
              : "border-transparent text-muted hover:text-neutral-200",
          )}
        >
          <CalendarDays className="h-4 w-4" />
          Budget
        </button>
        <button
          onClick={() => setActiveTab("accounts")}
          className={clsx(
            "flex items-center gap-1.5 border-b-2 px-3 sm:px-4 py-2.5 text-xs font-semibold transition shrink-0",
            activeTab === "accounts"
              ? "border-accent text-accent"
              : "border-transparent text-muted hover:text-neutral-200",
          )}
        >
          <Wallet className="h-4 w-4" />
          Accounts
        </button>
        <button
          onClick={() => setActiveTab("investments")}
          className={clsx(
            "flex items-center gap-1.5 border-b-2 px-3 sm:px-4 py-2.5 text-xs font-semibold transition shrink-0",
            activeTab === "investments"
              ? "border-accent text-accent"
              : "border-transparent text-muted hover:text-neutral-200",
          )}
        >
          <TrendingUp className="h-4 w-4" />
          Investments
        </button>
        <button
          onClick={() => {
            setHasVisitedNetWorth(true);
            setActiveTab("netWorth");
          }}
          className={clsx(
            "flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition sm:px-4",
            activeTab === "netWorth"
              ? "border-accent text-accent"
              : "border-transparent text-muted hover:text-neutral-200",
          )}
        >
          <Scale className="h-4 w-4" />
          Net Worth
        </button>
      </div>

      {pageError ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {pageError}
        </div>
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

      {activeTab === "spending" && !hasActiveDay ? (
        <StartDayPrompt scope="spending entries" />
      ) : null}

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

      {activeTab === "spending" && hasActiveDay && (
        <div className="space-y-6">
          <section
            style={activeBudget ? FINANCE_HERO_BACKGROUND_STYLE : undefined}
            className={clsx(activeBudget && FINANCE_HERO_CARD_CLASS)}
          >
            {activeBudget ? (
              <>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#c0d8cd]">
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
                  <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setFreshStartNotice(null);
                        setFreshStartOpen(true);
                      }}
                      disabled={budgets === null}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[#78d9a8]/25 bg-[#164736] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1a5540] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Start Fresh
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("budget")}
                      className="inline-flex h-10 items-center justify-center rounded-full border border-[#78d9a8]/25 bg-[#164736] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1a5540]"
                    >
                      Edit budget
                    </button>
                  </div>
                </div>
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
                {freshStartNotice ? (
                  <p role="status" className="mt-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    {freshStartNotice}
                  </p>
                ) : null}
              </>
            ) : (
              <div style={FINANCE_HERO_BACKGROUND_STYLE} className="relative isolate flex flex-col gap-6 overflow-hidden rounded-2xl bg-[#0b3328] p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-7">
                <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 h-[48%] w-[28%] rounded-bl-[3rem] border-b-[7px] border-l-[7px] border-[#35a975]/30" />
                <div className="relative z-10 min-w-0">
                  <p className="text-sm font-medium text-[#78d9a8]">No budget period yet</p>
                  <h2 className="mt-2 text-xl font-semibold text-white sm:text-2xl">Set a budget to see what you have left.</h2>
                  <p className="mt-2 text-sm text-[#c0d8cd]">Your income and expense entries will still be saved.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("budget");
                    setBudgetFormOpen(true);
                  }}
                  className="relative z-10 inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-[#78d9a8] px-6 text-sm font-semibold text-[#0b3328] transition-colors hover:bg-[#64c892] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Create budget
                </button>
              </div>
            )}
          </section>

          {/* Quick Expense/Income Entry Form */}
          <div id="cashflow-entry" className="scroll-mt-4 rounded-xl border border-border bg-neutral-900/40 p-4 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-sm font-semibold text-neutral-100">
                {editingExpenseId ? "Edit Cash Flow Entry" : "Log Cash Flow Entry"}
              </h3>
              {editingExpenseId ? (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="text-left text-xs font-semibold text-muted transition hover:text-neutral-100 sm:text-right"
                >
                  Cancel edit
                </button>
              ) : null}
            </div>

            {entryError ? (
              <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {entryError}
              </div>
            ) : null}

            {entryNotice ? (
              <div role="status" aria-live="polite" className="flex flex-col gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 sm:flex-row sm:items-center sm:justify-between">
                <span>{entryNotice}</span>
                {deletedExpense ? (
                  <button
                    type="button"
                    onClick={handleUndoDelete}
                    className="inline-flex items-center gap-1 font-semibold text-emerald-200 transition hover:text-emerald-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Undo
                  </button>
                ) : null}
              </div>
            ) : null}

            {!transferMode && entryOutsidePeriod && dismissedOutsidePeriodKey !== outsidePeriodNoticeKey ? (
              <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <span>This date is outside the active budget period. The entry will appear in transactions but will not count toward this budget.</span>
                <button
                  type="button"
                  onClick={() => setDismissedOutsidePeriodKey(outsidePeriodNoticeKey)}
                  aria-label="Dismiss budget period notice"
                  className="shrink-0 rounded p-0.5 text-amber-200 transition-colors hover:bg-amber-500/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            ) : null}

            <form onSubmit={handleAddExpense} className="space-y-3">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-[300px_minmax(0,1fr)]">
                <div className="min-w-0">
                  <span id="cashflow-kind-label" className="block text-sm font-medium text-neutral-300">
                    Type
                  </span>
                  <div
                    role="group"
                    aria-labelledby="cashflow-kind-label"
                    className="mt-1.5 grid h-12 grid-cols-3 gap-1 rounded-lg border border-border bg-neutral-800 p-1"
                  >
                    {ENTRY_KINDS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={kind === option.id}
                        onClick={() => handleKindChange(option.id)}
                        className={clsx(
                          "inline-flex min-w-0 items-center justify-center rounded-md border px-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                          kind === option.id
                            ? option.selectedClassName
                            : "border-transparent text-muted hover:bg-neutral-700/50 hover:text-neutral-100",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="min-w-0">
                  <label htmlFor="cashflow-amount" className="block text-sm font-medium text-neutral-300">
                    Amount
                  </label>
                  <div className="mt-1.5 flex h-14 min-w-0 items-center rounded-lg border border-border bg-neutral-800 px-3 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent">
                    <span aria-hidden="true" className="shrink-0 text-lg font-medium text-muted">
                      {getCurrencySymbol(entryCurrency)}
                    </span>
                    <input
                      ref={amountInputRef}
                      id="cashflow-amount"
                      type="number"
                      step="any"
                      required
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="h-full min-w-0 w-full bg-transparent px-2 text-2xl font-semibold tabular-nums text-neutral-100 placeholder:text-muted focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {needsSecondAccount ? (
                <div className="flex flex-col gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-neutral-300">
                    You need at least two accounts to make a transfer. Add a bank, e-wallet, or cash account first.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("accounts")}
                    className="h-11 shrink-0 rounded-lg border border-border px-4 text-sm font-semibold text-neutral-100 transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Open Accounts
                  </button>
                </div>
              ) : null}

              {transferMode && !needsSecondAccount ? (
                <TransferFields
                  idPrefix="cashflow"
                  accounts={financeAccounts}
                  accountsUnavailable={Boolean(financeAccountsError)}
                  selection={transferSelection}
                  onChange={setTransferSelection}
                  amount={amount}
                  currency={entryCurrency}
                  original={editingExpense}
                  hideAmounts={hideAmounts}
                  labelClassName="text-sm font-medium text-neutral-300"
                  selectClassName="rounded-lg border border-border bg-neutral-800 px-3 text-base text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                />
              ) : null}

              {!needsSecondAccount ? (
                <div
                  className={clsx(
                    "grid grid-cols-2 gap-4",
                    transferMode
                      ? "md:grid-cols-[180px_minmax(0,1fr)_180px]"
                      : "md:grid-cols-3 xl:grid-cols-5",
                  )}
                >
                  <div className={clsx("min-w-0", transferMode && "col-span-2 md:col-span-1")}>
                    <label htmlFor="cashflow-date" className="block text-sm font-medium text-neutral-300">
                      Date
                    </label>
                    <input
                      id="cashflow-date"
                      type="date"
                      required
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="cashflow-date-input mt-1.5 h-11 w-full min-w-0 max-w-full rounded-lg border border-border bg-neutral-800 px-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent sm:px-3 sm:text-base"
                    />
                  </div>

                  {!transferMode ? (
                    <>
                      <div className="min-w-0">
                        <label htmlFor="cashflow-category" className="block text-sm font-medium text-neutral-300">
                          Category
                        </label>
                        <select
                          id="cashflow-category"
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 text-base text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          {categoryOptions.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.label}
                            </option>
                          ))}
                          {category && !categoryOptions.some((cat) => cat.id === category) ? (
                            <option value={category}>{displayCategory(category)} (existing)</option>
                          ) : null}
                        </select>
                      </div>

                      <div className="col-span-2 min-w-0 md:col-span-1">
                        <label htmlFor="cashflow-account" className="block text-sm font-medium text-neutral-300">
                          {kind === "expense" ? "Paid from account / cash" : "Deposit to account / cash"}
                        </label>
                        <select
                          id="cashflow-account"
                          required
                          value={accountId}
                          onChange={(e) => setAccountId(e.target.value)}
                          disabled={!financeAccounts || financeAccounts.length === 0 || Boolean(financeAccountsError)}
                          aria-describedby="cashflow-account-help"
                          className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 text-base text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <option value="" disabled>
                            {!financeAccounts
                              ? "Loading accounts..."
                              : financeAccounts.length === 0
                                ? "Add an account first"
                                : "Choose an account"}
                          </option>
                          {financeAccounts?.map((account) => (
                            <option key={account.id} value={account.id}>
                              {account.data.name}
                              {account.data.isDefaultCashWallet ? " · Default" : ""}
                              {" · " + (account.data.type === "cash" ? "Cash" : account.data.type)}
                            </option>
                          ))}
                        </select>
                        <p id="cashflow-account-help" className="mt-1 text-[11px] text-muted">
                          Cash Wallet is selected by default; choose another account when needed.
                        </p>
                      </div>
                    </>
                  ) : null}

                  <div className={clsx("col-span-2 min-w-0 xl:col-span-1", transferMode ? "md:col-span-1" : "md:col-span-2")}>
                    <label htmlFor="cashflow-note" className="block text-sm font-medium text-neutral-300">
                      Note
                    </label>
                    <input
                      id="cashflow-note"
                      type="text"
                      placeholder="Optional note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-lg border border-border bg-neutral-800 px-3 text-base text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>

                  <div className="col-span-2 flex min-w-0 items-end md:col-span-1">
                    <button
                      type="submit"
                      disabled={adding || !entryAccountsChosen || !financeAccounts?.length || Boolean(financeAccountsError)}
                      className="h-11 w-full rounded-lg bg-accent px-3 text-sm font-semibold text-accent-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {adding ? "Saving..." : submitLabel}
                    </button>
                  </div>
                </div>
              ) : null}
            </form>
          </div>

          {/* Transactions History */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-neutral-200">Recent Transactions</h3>
              <Link
                href="/money/transactions"
                className="text-xs font-semibold text-accent transition hover:text-neutral-100"
              >
                View all transactions
              </Link>
            </div>

            {transactionsError ? (
              <div className="flex flex-col gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                <p role="alert" className="text-sm text-red-300">
                  Could not load transactions: {transactionsError}
                </p>
                <button
                  type="button"
                  onClick={() => setTransactionReloadKey((key) => key + 1)}
                  className="shrink-0 self-start text-sm font-semibold text-red-200 underline underline-offset-4 hover:text-white sm:self-auto"
                >
                  Retry
                </button>
              </div>
            ) : !allRows ? (
              <Skeleton className="h-24 w-full" />
            ) : allRows.length === 0 ? (
              <div className="rounded-lg border border-border/50 px-4 py-5 text-center">
                <p className="text-sm text-neutral-300">
                  No transactions yet.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {allRows.slice(0, 5).map((row) => (
                  <TransactionRow
                    key={row.id}
                    row={row}
                    fallbackCurrency={userCurrency}
                    hideAmounts={hideAmounts}
                    onEdit={handleEditExpense}
                    onDelete={handleDeleteExpense}
                  />
                ))}
              </div>
            )}
          </div>

          <RecurringFeesSection
            uid={uid}
            profile={profile}
            currency={userCurrency}
            today={today}
          />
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
