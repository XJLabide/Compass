"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { onSnapshot } from "firebase/firestore";
import { format, getDaysInMonth } from "date-fns";
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { accountsPath, budgetsPath, expensesPath, portfolioPath, recurringFeesPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, BudgetDoc, ExpenseDoc, PortfolioHoldingDoc, RecurringFeeDoc } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import { formatCurrencyAmount } from "@/lib/money/currency";
import { isLegacySeededAccount, isLegacySeededPortfolioHolding } from "@/lib/money/legacyFinanceSeeds";
import { isTransfer, transferRoute } from "@/lib/money/transfers";
import AmountBlock, { BlockNote } from "@/components/money/AmountBlock";
import MonthPicker from "@/components/money/MonthPicker";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, CardSkeleton } from "@/components/ui/Card";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { FIELD_CLASS, FIELD_LABEL_CLASS, SelectField, TextField } from "@/components/ui/Field";
import MeterRow from "@/components/ui/MeterRow";
import PageTabs from "@/components/ui/PageTabs";
import { countLabel } from "@/lib/fitness/format";

type Row<T> = { id: string; data: T };
type View = "monthly" | "annual" | "projection";
type MarketQuote = { price: number; currency?: string; isFallback?: boolean };
type RatesResponse = { usdRates?: Record<string, number>; quotes?: Record<string, MarketQuote> };
const INSIGHTS_MONTH_STORAGE_KEY = "compass_money_insights_month";
const BREAKDOWN_COLORS: Record<string, string> = {
  health: "#79aa91",
  food: "#c39a68",
  other: "#8a9bb4",
  utilities: "#aa91c2",
  transport: "#78a6b4",
  entertainment: "#c17d87",
  shopping: "#c28caa",
  rent: "#c98270",
  housing: "#c98270",
  groceries: "#a8a56d",
  savings: "#63aaa0",
};
const FALLBACK_BREAKDOWN_COLORS = ["#67b6bd", "#b18e70", "#8b9cba", "#8eaa86", "#b2819a", "#a18ab8"];

function breakdownColor(category: string): string {
  const key = category.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (BREAKDOWN_COLORS[key]) return BREAKDOWN_COLORS[key];
  let hash = 0;
  for (const character of key) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return FALLBACK_BREAKDOWN_COLORS[hash % FALLBACK_BREAKDOWN_COLORS.length];
}

const TOOLTIP_CONTENT_STYLE = {
  backgroundColor: "#19191d",
  border: "1px solid #45454f",
  borderRadius: 8,
  color: "#f4f4f5",
  boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
};
const TOOLTIP_LABEL_STYLE = { color: "#f4f4f5", fontWeight: 600 };
const TOOLTIP_ITEM_STYLE = { color: "#e4e4e7" };

function startOfMonth(month: string) { return `${month}-01`; }
function endOfMonth(month: string) { return `${month}-${String(getDaysInMonth(new Date(`${month}-01T12:00:00`))).padStart(2, "0")}`; }
function previousMonth(month: string) {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 2, 1)).toISOString().slice(0, 7);
}
function currentRateConvert(amount: number, from: string, to: string, rates: Record<string, number>): number | null {
  const source = from.toUpperCase(); const target = to.toUpperCase();
  if (source === target) return amount;
  const sourceRate = source === "USD" ? 1 : rates[source];
  const targetRate = target === "USD" ? 1 : rates[target];
  if (!sourceRate || !targetRate) return null;
  return amount / sourceRate * targetRate;
}
function sumRows(rows: Row<ExpenseDoc>[], start: string, end: string, kind: "income" | "expense", currency: string, rates: Record<string, number>) {
  let total = 0; let missing = false;
  for (const row of rows) {
    if (row.data.kind !== kind || row.data.localDate < start || row.data.localDate > end) continue;
    const converted = currentRateConvert(row.data.amountMinor / 100, row.data.currency || currency, currency, rates);
    if (converted === null) missing = true; else total += converted;
  }
  return { total, missing };
}
function useFinanceRows<T>(uid: string, path: (uid: string) => any) {
  const [rows, setRows] = useState<Row<T>[] | null>(null);
  useEffect(() => {
    setRows(null);
    const unsubscribe = onSnapshot(path(uid), (snapshot: any) => setRows(snapshot.docs.map((doc: any) => ({ id: doc.id, data: doc.data() }))));
    return unsubscribe;
  }, [uid, path]);
  return rows;
}

const VIEWS: readonly { id: View; label: string }[] = [
  { id: "monthly", label: "Month" },
  { id: "annual", label: "Year" },
  { id: "projection", label: "Outlook" },
];
const BREAKDOWN_VIEWS = [
  { id: "bars", label: "Bars" },
  { id: "pie", label: "Pie" },
] as const;

/** "Dec 26" */
const day = (date: string) => format(new Date(`${date}T12:00:00`), "MMM d");

const ROW_CLASS =
  "-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";

/** A list row that opens the transactions behind its number. */
function RowLink({
  href,
  label,
  detail,
  value,
  note,
  color,
}: {
  href: string;
  label: string;
  detail?: string;
  value: string;
  note?: string;
  /** Matches the row to its slice of the pie. */
  color?: string;
}) {
  return (
    <li>
      <Link href={href} className={ROW_CLASS}>
        <span className="flex min-w-0 items-center gap-2">
          {color ? (
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
          ) : null}
          <span className="min-w-0 break-words text-neutral-100">
            {label}
            {detail ? <span className="block text-neutral-400">{detail}</span> : null}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums text-neutral-100">
          {value}
          {note ? <span className="block text-neutral-400">{note}</span> : null}
        </span>
      </Link>
    </li>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-sm text-neutral-400">{children}</p>;
}

type IncomeExpensePoint = { label: string; income: number | null; expense: number | null };

function IncomeExpenseChart({ data, currency, hideAmounts }: { data: IncomeExpensePoint[]; currency: string; hideAmounts: boolean }) {
  const money = (value: number) => formatCurrencyAmount(value, currency, 2, hideAmounts);
  if (!data.some((point) => point.income !== null || point.expense !== null)) {
    return <Note>No entries in this period.</Note>;
  }
  return <div>
    <div className="mb-3 mt-1 flex items-center gap-4 text-sm text-neutral-400">
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-400" />Income</span>
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-400" />Expenses</span>
    </div>
    <div className="h-56 w-full" role="img" aria-label="Income and expenses over time">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#2b2b30" />
          <XAxis dataKey="label" stroke="#9ca3af" tick={{ fontSize: 12 }} />
          <YAxis stroke="#9ca3af" tick={{ fontSize: 12 }} width={52}
            tickFormatter={(value) => hideAmounts ? "•••" : new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value)} />
          <Tooltip formatter={(value: number, name: string) => [money(value), name === "income" ? "Income" : "Expenses"]}
            contentStyle={TOOLTIP_CONTENT_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} />
          <Line type="linear" dataKey="income" stroke="#34d399" strokeWidth={2.5} dot={{ r: 2.5 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
          <Line type="linear" dataKey="expense" stroke="#fb7185" strokeWidth={2.5} dot={{ r: 2.5 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  </div>;
}

export default function InsightsTab({ uid, today, currency, hideAmounts }: { uid: string; today: string; currency: string; hideAmounts: boolean }) {
  const entries = useFinanceRows<ExpenseDoc>(uid, expensesPath);
  // Transfers stay in the recent list below; every figure uses this transfer-free list.
  const expenses = useMemo(() => entries?.filter((row) => !isTransfer(row.data)) ?? null, [entries]);
  const budgets = useFinanceRows<BudgetDoc>(uid, budgetsPath);
  const recurring = useFinanceRows<RecurringFeeDoc>(uid, recurringFeesPath);
  const rawAccounts = useFinanceRows<AccountBalanceDoc>(uid, accountsPath);
  const rawHoldings = useFinanceRows<PortfolioHoldingDoc>(uid, portfolioPath);
  const accounts = useMemo(() => rawAccounts?.filter((account) => !isLegacySeededAccount(account.data)) ?? null, [rawAccounts]);
  const holdings = useMemo(() => rawHoldings?.filter((holding) => !isLegacySeededPortfolioHolding(holding.data)) ?? null, [rawHoldings]);
  const [view, setView] = useState<View>("monthly");
  const [breakdownView, setBreakdownView] = useState<"bars" | "pie">("bars");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(today.slice(0, 4));
  const [rates, setRates] = useState<Record<string, number>>({ USD: 1 });
  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>({});
  const [marketLoaded, setMarketLoaded] = useState(false);
  const [rateError, setRateError] = useState(false);
  const [target, setTarget] = useState("");
  const [contribution, setContribution] = useState("");
  const [contributionEdited, setContributionEdited] = useState(false);

  useEffect(() => {
    try {
      const storedMonth = window.sessionStorage.getItem(INSIGHTS_MONTH_STORAGE_KEY);
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(storedMonth ?? "") && storedMonth! <= today.slice(0, 7)) {
        setMonth(storedMonth!);
      }
    } catch {
      // The Insights picker still works when session storage is unavailable.
    }
  }, [today]);

  const quoteSymbols = useMemo(() => (holdings ?? [])
    .filter(({ data }) => data.category !== "cash" && data.category !== "other" && (data.shares ?? 0) > 0)
    .map(({ data }) => data.ticker.trim().toUpperCase())
    .filter(Boolean).join(","), [holdings]);
  useEffect(() => {
    let active = true;
    setMarketLoaded(false);
    void fetch("/api/finance/quote" + (quoteSymbols ? "?symbols=" + encodeURIComponent(quoteSymbols) : ""), { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Market data unavailable");
        return response.json() as Promise<RatesResponse>;
      }).then((data) => {
        if (!active) return;
        setRates({ USD: 1, ...data.usdRates });
        setQuotes(data.quotes ?? {});
        setRateError(false);
      }).catch(() => { if (active) setRateError(true); })
      .finally(() => { if (active) setMarketLoaded(true); });
    return () => { active = false; };
  }, [quoteSymbols]);

  const money = (value: number) => formatCurrencyAmount(value, currency, 2, hideAmounts);
  const firstRecord = expenses?.length
    ? expenses.reduce((first, row) => row.data.localDate < first ? row.data.localDate : first, expenses[0].data.localDate)
    : null;
  const monthStart = startOfMonth(month);
  const monthEnd = month === today.slice(0, 7) ? today : endOfMonth(month);
  const elapsedDays = Number(monthEnd.slice(8, 10));
  const compareMonth = previousMonth(month);
  const compareStart = startOfMonth(compareMonth);
  const compareEnd = `${compareMonth}-${String(Math.min(elapsedDays, getDaysInMonth(new Date(`${compareMonth}-01T12:00:00`)))).padStart(2, "0")}`;
  const income = expenses ? sumRows(expenses, monthStart, monthEnd, "income", currency, rates) : null;
  const expense = expenses ? sumRows(expenses, monthStart, monthEnd, "expense", currency, rates) : null;
  const priorExpense = expenses ? sumRows(expenses, compareStart, compareEnd, "expense", currency, rates) : null;
  const monthComparisonAvailable = Boolean(expenses?.some(({ data }) => data.localDate >= compareStart && data.localDate <= compareEnd));
  const activeBudget = budgets?.find(({ data }) => data.active && data.startDate <= monthStart && data.endDate >= monthEnd);
  const convertedBudget = activeBudget ? currentRateConvert(activeBudget.data.amountMinor / 100, activeBudget.data.currency || currency, currency, rates) : null;

  const categoryTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of expenses ?? []) {
      if (row.data.kind !== "expense" || row.data.localDate < monthStart || row.data.localDate > monthEnd) continue;
      const amount = currentRateConvert(row.data.amountMinor / 100, row.data.currency || currency, currency, rates);
      if (amount !== null) totals.set(row.data.category || "other", (totals.get(row.data.category || "other") ?? 0) + amount);
    }
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [expenses, monthStart, monthEnd, currency, rates]);
  const weeklyTotals = useMemo(() => Array.from({ length: Math.ceil(elapsedDays / 7) }, (_, index) => {
    const startDay = index * 7 + 1; const endDay = Math.min(startDay + 6, elapsedDays);
    const start = `${month}-${String(startDay).padStart(2, "0")}`; const end = `${month}-${String(endDay).padStart(2, "0")}`;
    return { label: `Week ${index + 1}`, amount: sumRows(expenses ?? [], start, end, "expense", currency, rates).total };
  }), [expenses, elapsedDays, month, currency, rates]);
  const monthlyTrend = useMemo<IncomeExpensePoint[]>(() => {
    if (!expenses) return [];
    const periodRows = expenses.filter(({ data }) => data.localDate >= monthStart && data.localDate <= monthEnd);
    if (!periodRows.length) return [];
    let cumulativeIncome = 0;
    let cumulativeExpense = 0;
    return Array.from({ length: elapsedDays }, (_, index) => {
      const day = index + 1;
      const date = month + "-" + String(day).padStart(2, "0");
      for (const row of periodRows) {
        if (row.data.localDate !== date) continue;
        const amount = currentRateConvert(row.data.amountMinor / 100, row.data.currency || currency, currency, rates);
        if (amount === null) continue;
        if (row.data.kind === "income") cumulativeIncome += amount;
        else cumulativeExpense += amount;
      }
      return { label: String(day), income: cumulativeIncome, expense: cumulativeExpense };
    });
  }, [expenses, monthStart, monthEnd, month, elapsedDays, currency, rates]);
  const keyChanges = useMemo(() => {
    const previous = new Map<string, number>();
    for (const row of expenses ?? []) {
      if (row.data.kind !== "expense" || row.data.localDate < compareStart || row.data.localDate > compareEnd) continue;
      const amount = currentRateConvert(row.data.amountMinor / 100, row.data.currency || currency, currency, rates);
      if (amount !== null) previous.set(row.data.category || "other", (previous.get(row.data.category || "other") ?? 0) + amount);
    }
    const allCategories = new Set([...categoryTotals.map(([category]) => category), ...previous.keys()]);
    return [...allCategories].map((category) => {
      const amount = categoryTotals.find(([key]) => key === category)?.[1] ?? 0;
      return { category, delta: amount - (previous.get(category) ?? 0), previous: previous.get(category) ?? 0 };
    })
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 3);
  }, [expenses, categoryTotals, compareStart, compareEnd, currency, rates]);

  const yearStart = `${year}-01-01`;
  const yearEnd = year === today.slice(0, 4) ? today : `${year}-12-31`;
  const priorYear = String(Number(year) - 1);
  const yearIncome = expenses ? sumRows(expenses, yearStart, yearEnd, "income", currency, rates) : null;
  const yearExpense = expenses ? sumRows(expenses, yearStart, yearEnd, "expense", currency, rates) : null;
  const annualMonths = useMemo(() => Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, "0")}`;
    const end = year === today.slice(0, 4) && key > today.slice(0, 7) ? null : key === today.slice(0, 7) ? today : endOfMonth(key);
    if (!end) return { label: format(new Date(Number(year), index, 1), "MMM"), net: 0, future: true, hasRecords: false };
    const monthlyIncome = sumRows(expenses ?? [], startOfMonth(key), end, "income", currency, rates).total;
    const monthlyExpense = sumRows(expenses ?? [], startOfMonth(key), end, "expense", currency, rates).total;
    const hasRecords = Boolean(expenses?.some(({ data }) => data.localDate >= startOfMonth(key) && data.localDate <= end));
    return { label: format(new Date(Number(year), index, 1), "MMM"), net: monthlyIncome - monthlyExpense, future: false, hasRecords };
  }), [year, today, expenses, currency, rates]);
  const annualTrend = useMemo<IncomeExpensePoint[]>(() => annualMonths.map((item, index) => {
    if (!item.hasRecords) return { label: item.label, income: null, expense: null };
    const key = year + "-" + String(index + 1).padStart(2, "0");
    const end = key === today.slice(0, 7) ? today : endOfMonth(key);
    return {
      label: item.label,
      income: sumRows(expenses ?? [], startOfMonth(key), end, "income", currency, rates).total,
      expense: sumRows(expenses ?? [], startOfMonth(key), end, "expense", currency, rates).total,
    };
  }), [annualMonths, year, today, expenses, currency, rates]);
  const annualCategories = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of expenses ?? []) {
      if (row.data.kind !== "expense" || row.data.localDate < yearStart || row.data.localDate > yearEnd) continue;
      const amount = currentRateConvert(row.data.amountMinor / 100, row.data.currency || currency, currency, rates);
      if (amount !== null) totals.set(row.data.category || "other", (totals.get(row.data.category || "other") ?? 0) + amount);
    }
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [expenses, yearStart, yearEnd, currency, rates]);
  const annualChanges = useMemo(() => {
    const priorEnd = priorYear + "-" + yearEnd.slice(5);
    const current = new Map<string, number>();
    const previous = new Map<string, number>();
    for (const row of expenses ?? []) {
      if (row.data.kind !== "expense") continue;
      const key = row.data.category || "other";
      const amount = currentRateConvert(row.data.amountMinor / 100, row.data.currency || currency, currency, rates);
      if (amount === null) continue;
      if (row.data.localDate >= yearStart && row.data.localDate <= yearEnd) current.set(key, (current.get(key) ?? 0) + amount);
      if (row.data.localDate >= priorYear + "-01-01" && row.data.localDate <= priorEnd) previous.set(key, (previous.get(key) ?? 0) + amount);
    }
    return [...new Set([...current.keys(), ...previous.keys()])].map((category) => ({
      category,
      current: current.get(category) ?? 0,
      previous: previous.get(category) ?? 0,
    })).map((item) => ({ ...item, delta: item.current - item.previous }))
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 3);
  }, [expenses, yearStart, yearEnd, priorYear, currency, rates]);
  const annualComparisonAvailable = Boolean(expenses?.some(({ data }) => data.localDate >= priorYear + "-01-01" && data.localDate <= priorYear + "-" + yearEnd.slice(5)));

  const recentTransactions = [...(entries ?? [])]
    .filter(({ data }) => data.localDate >= monthStart && data.localDate <= monthEnd)
    .sort((a, b) => b.data.localDate.localeCompare(a.data.localDate))
    .slice(0, 4);
  const upcomingFees = (recurring ?? []).filter(({ data }) => data.active && (!data.nextDueDate || data.nextDueDate >= today));
  const monthlyFeeTotal = upcomingFees.reduce((total, { data }) => {
    if (data.kind === "pay_later") return total;
    const amount = currentRateConvert(data.amountMinor / 100, data.currency || currency, currency, rates) ?? 0;
    return total + (data.cadence === "weekly" ? amount * 52 / 12 : data.cadence === "yearly" ? amount / 12 : amount);
  }, 0);
  const financialPosition = useMemo(() => {
    if (!accounts || !holdings || !marketLoaded) return null;
    let total = 0;
    let missing = 0;
    for (const account of accounts) {
      const amount = currentRateConvert(account.data.balanceMinor / 100, account.data.currency || currency, currency, rates);
      if (amount === null) missing += 1; else total += amount;
    }
    for (const holding of holdings) {
      const values = [holding.data.usdAmount, holding.data.totalAmount]
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0);
      const saved = values.find((value) => value > 0) ?? values[0];
      const quote = quotes[holding.data.ticker.trim().toUpperCase()];
      const quoted = holding.data.category !== "cash" && holding.data.category !== "other"
        && quote && !quote.isFallback && quote.price > 0 && (holding.data.shares ?? 0) > 0;
      const value = quoted ? quote.price * (holding.data.shares ?? 0) : saved;
      const sourceCurrency = quoted ? quote.currency || "USD" : "USD";
      const amount = value === undefined ? null : currentRateConvert(value, sourceCurrency, currency, rates);
      if (amount === null) missing += 1; else total += amount;
    }
    return { total, missing };
  }, [accounts, holdings, marketLoaded, rates, quotes, currency]);
  const startBalance = financialPosition?.missing === 0 ? financialPosition.total : null;
  const completedMonths = [previousMonth(today.slice(0, 7)), previousMonth(previousMonth(today.slice(0, 7))), previousMonth(previousMonth(previousMonth(today.slice(0, 7))))];
  const completedMonthsWithRecords = completedMonths.filter((key) =>
    expenses?.some(({ data }) => data.localDate >= startOfMonth(key) && data.localDate <= endOfMonth(key))
  ).length;
  const averageNet = expenses ? completedMonths.reduce((total, key) => {
    const inc = sumRows(expenses, startOfMonth(key), endOfMonth(key), "income", currency, rates).total;
    const out = sumRows(expenses, startOfMonth(key), endOfMonth(key), "expense", currency, rates).total;
    return total + inc - out;
  }, 0) / 3 : 0;
  useEffect(() => {
    if (!contributionEdited && expenses && completedMonthsWithRecords === 3) setContribution(String(Math.round(averageNet)));
  }, [contributionEdited, expenses, averageNet, completedMonthsWithRecords]);

  const hasContribution = contribution.trim() !== "" && Number.isFinite(Number(contribution));
  const monthlyContribution = hasContribution ? Number(contribution) : 0;
  const targetAmount = Number(target) || 0;
  const projected = (months: number, factor: number) => (startBalance ?? 0) + monthlyContribution * factor * months;
  const chartData = Array.from({ length: 13 }, (_, monthIndex) => ({
    month: monthIndex,
    lower: projected(monthIndex, 0.8),
    base: projected(monthIndex, 1),
    upper: projected(monthIndex, 1.2),
  }));
  const monthsToGoal = startBalance !== null && hasContribution && targetAmount > 0 && monthlyContribution > 0 && targetAmount > startBalance
    ? Math.ceil((targetAmount - startBalance) / monthlyContribution)
    : startBalance !== null && targetAmount > 0 && targetAmount <= startBalance ? 0 : null;
  const spendDelta = expense && priorExpense ? expense.total - priorExpense.total : 0;
  const spendPercent = priorExpense && priorExpense.total > 0 ? Math.round((spendDelta / priorExpense.total) * 100) : null;
  const maximumWeek = Math.max(...weeklyTotals.map((week) => week.amount), 1);
  const maximumAnnual = Math.max(...annualMonths.map((item) => Math.abs(item.net)), 1);
  const linkToTransactions = (start: string, end: string, search?: string) => {
    const params = new URLSearchParams({ dateScope: "custom", startDate: start, endDate: end });
    if (search) params.set("search", search);
    return `/money/transactions?${params.toString()}`;
  };
  const linkToTransactionsForMonth = (selectedMonth: string) => {
    const params = new URLSearchParams({ dateScope: "month", month: selectedMonth });
    return `/money/transactions?${params.toString()}`;
  };
  const handleMonthChange = (nextMonth: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(nextMonth) || nextMonth > today.slice(0, 7)) return;
    setMonth(nextMonth);
    try {
      window.sessionStorage.setItem(INSIGHTS_MONTH_STORAGE_KEY, nextMonth);
    } catch {
      // Keep the current selection in React state for this visit.
    }
  };

  const monthName = format(new Date(`${monthStart}T12:00:00`), "MMMM yyyy");
  const monthEntryCount = (expenses ?? []).filter(
    ({ data }) => data.localDate >= monthStart && data.localDate <= monthEnd,
  ).length;
  const share = (amount: number, total: number | undefined) =>
    total ? `${Math.round((amount / total) * 100)}%` : "";
  const change = (delta: number, previous: number) => ({
    value: `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${money(Math.abs(delta))}`,
    note:
      previous > 0
        ? `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(Math.round((delta / previous) * 100))}%`
        : "New",
  });
  const ratesMissing = (
    <Note>
      Some entries are left out because their exchange rates are missing. Totals use today&apos;s
      rates.
    </Note>
  );
  const inflowText = (
    earned: { total: number } | null,
    spent: { total: number } | null,
  ) => `${money(earned?.total ?? 0)} in, ${money(spent?.total ?? 0)} out`;

  if (!expenses) {
    return (
      <div role="status">
        <span className="sr-only">Loading insights</span>
        <CardSkeleton />
      </div>
    );
  }

  const feesCard =
    upcomingFees.length > 0 ? (
      <Card id="insights-fees" title="Upcoming fees">
        <Note>{money(monthlyFeeTotal)} a month in recurring fees</Note>
        <ul className="mt-2 divide-y divide-white/10">
          {upcomingFees.slice(0, 5).map(({ id, data }) => (
            <li key={id} className="flex justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0 break-words text-neutral-100">
                {data.name}
                <span className="block text-neutral-400">
                  {[
                    data.kind === "pay_later" ? "Once" : `${data.cadence ?? "monthly"}`,
                    data.nextDueDate ? `due ${day(data.nextDueDate)}` : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-neutral-100">
                {formatCurrencyAmount(
                  data.amountMinor / 100,
                  data.currency || currency,
                  2,
                  hideAmounts,
                )}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    ) : null;

  return (
    <div className="space-y-3">
      <PageTabs label="Insights period" tabs={VIEWS} active={view} onChange={setView} />
      {rateError ? (
        <p role="status" className="text-sm text-amber-200">
          Exchange rates couldn&apos;t load, so amounts in other currencies may be left out.
        </p>
      ) : null}

      {view === "monthly" ? (
        <>
          <div role="group" aria-label="Select Insights month" className="max-w-xs">
            <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
              Month
            </p>
            <div
              className={`${FIELD_CLASS} mt-2 !flex h-11 items-center focus-within:ring-2 focus-within:ring-accent/40`}
            >
              <MonthPicker
                id="insights-month"
                value={month}
                maxMonth={today.slice(0, 7)}
                ariaLabel="Select Insights month"
                onChange={handleMonthChange}
              />
            </div>
          </div>

          {monthEntryCount === 0 ? (
            <Block labelledBy="insights-heading" tone="green">
              <h2 id="insights-heading" className={BLOCK_STATEMENT_CLASS}>
                {firstRecord ? `Nothing logged in ${monthName}` : "See where your money goes"}
              </h2>
              <BlockNote>
                {firstRecord
                  ? `Your first entry is from ${format(new Date(`${firstRecord}T12:00:00`), "MMMM d, yyyy")}.`
                  : "Log income and expenses in Spending. Their patterns show here."}
              </BlockNote>
            </Block>
          ) : (
            <>
              <div className="grid gap-3 lg:grid-cols-2">
                <AmountBlock
                  id="insights"
                  title={`Net, ${monthName}`}
                  amount={money((income?.total ?? 0) - (expense?.total ?? 0))}
                  isNegative={(income?.total ?? 0) < (expense?.total ?? 0)}
                >
                  <BlockNote>{inflowText(income, expense)}</BlockNote>
                  <BlockNote>
                    {countLabel(monthEntryCount, "entry", "entries")}
                    {firstRecord ? `. Your first is from ${day(firstRecord)}, ${firstRecord.slice(0, 4)}.` : null}
                  </BlockNote>
                </AmountBlock>
                <Card id="insights-compare" title="How it compares">
                  <dl className="divide-y divide-white/10 text-sm">
                    <div className="flex justify-between gap-3 py-3">
                      <dt className="text-neutral-100">
                        Spending
                        <span className="block text-neutral-400">
                          Against {day(compareStart)} to {day(compareEnd)}
                        </span>
                      </dt>
                      <dd className="text-right tabular-nums text-neutral-100">
                        {spendPercent === null ? (
                          <span className="text-neutral-400">Nothing to compare yet</span>
                        ) : (
                          <>
                            {money(Math.abs(spendDelta))} {spendDelta > 0 ? "more" : "less"}
                            <span className="block text-neutral-400">
                              {spendPercent > 0 ? "+" : ""}
                              {spendPercent}%
                            </span>
                          </>
                        )}
                      </dd>
                    </div>
                    {convertedBudget !== null && expense ? (
                      <div className="flex justify-between gap-3 py-3">
                        <dt className="text-neutral-100">Budget</dt>
                        <dd
                          className={`text-right tabular-nums ${convertedBudget >= expense.total ? "text-neutral-100" : "text-rose-300"}`}
                        >
                          {money(Math.abs(convertedBudget - expense.total))}{" "}
                          {convertedBudget >= expense.total ? "left" : "over"}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </Card>
              </div>

              <Card id="insights-trend" title="Income and expenses">
                <Note>Added up through each day of the month</Note>
                <IncomeExpenseChart data={monthlyTrend} currency={currency} hideAmounts={hideAmounts} />
              </Card>

              <div className="grid items-start gap-3 lg:grid-cols-2">
                <Card id="insights-categories" title="Spending by category">
                  {categoryTotals.length === 0 ? (
                    <Note>No expenses this month.</Note>
                  ) : (
                    <>
                      <ChoiceGroup
                        label="Show as"
                        options={BREAKDOWN_VIEWS}
                        value={breakdownView}
                        onChange={setBreakdownView}
                      />
                      {breakdownView === "bars" ? (
                        <ul className="mt-3">
                          {categoryTotals.map(([category, amount]) => (
                            <li key={category}>
                              <Link
                                href={linkToTransactions(
                                  monthStart,
                                  monthEnd,
                                  displayCategory(category),
                                )}
                                className="-mx-2 block rounded-lg px-2 py-2.5 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                              >
                                <MeterRow
                                  label={displayCategory(category)}
                                  value={`${money(amount)}, ${share(amount, expense?.total)}`}
                                  share={amount / Math.max(expense?.total ?? 1, 1)}
                                />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <>
                          <div
                            className="mt-3 h-56 w-full"
                            role="img"
                            aria-label="Spending share by category, listed below"
                          >
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={categoryTotals.map(([category, amount]) => ({
                                    name: displayCategory(category),
                                    value: amount,
                                  }))}
                                  dataKey="value"
                                  nameKey="name"
                                  cx="50%"
                                  cy="50%"
                                  outerRadius={100}
                                  stroke="#18181a"
                                  strokeWidth={2}
                                  isAnimationActive={false}
                                >
                                  {categoryTotals.map(([category]) => (
                                    <Cell key={category} fill={breakdownColor(category)} />
                                  ))}
                                </Pie>
                                <Tooltip
                                  formatter={(value: number, name: string) => [money(value), name]}
                                  contentStyle={TOOLTIP_CONTENT_STYLE}
                                  labelStyle={TOOLTIP_LABEL_STYLE}
                                  itemStyle={TOOLTIP_ITEM_STYLE}
                                />
                              </PieChart>
                            </ResponsiveContainer>
                          </div>
                          <ul className="mt-3 divide-y divide-white/10">
                            {categoryTotals.map(([category, amount]) => (
                              <RowLink
                                key={category}
                                href={linkToTransactions(
                                  monthStart,
                                  monthEnd,
                                  displayCategory(category),
                                )}
                                label={displayCategory(category)}
                                value={money(amount)}
                                note={share(amount, expense?.total)}
                                color={breakdownColor(category)}
                              />
                            ))}
                          </ul>
                        </>
                      )}
                    </>
                  )}
                </Card>

                <div className="space-y-3">
                  <Card id="insights-weeks" title="Spending by week">
                    <ul className="space-y-1">
                      {weeklyTotals.map((week, index) => {
                        const start = `${month}-${String(index * 7 + 1).padStart(2, "0")}`;
                        const end = `${month}-${String(Math.min(index * 7 + 7, elapsedDays)).padStart(2, "0")}`;
                        return (
                          <li key={week.label}>
                            <Link
                              href={linkToTransactions(start, end)}
                              className="-mx-2 block rounded-lg px-2 py-2.5 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                            >
                              <MeterRow
                                label={start === end ? day(start) : `${day(start)} to ${day(end)}`}
                                value={money(week.amount)}
                                share={week.amount / maximumWeek}
                              />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                  {monthComparisonAvailable && keyChanges.length > 0 ? (
                    <Card id="insights-changes" title="Biggest changes">
                      <Note>Against the same dates last month</Note>
                      <ul className="mt-2 divide-y divide-white/10">
                        {keyChanges.map(({ category, delta, previous }) => (
                          <RowLink
                            key={category}
                            href={linkToTransactions(monthStart, monthEnd, displayCategory(category))}
                            label={displayCategory(category)}
                            {...change(delta, previous)}
                          />
                        ))}
                      </ul>
                    </Card>
                  ) : null}
                </div>
              </div>
            </>
          )}

          <div className="grid items-start gap-3 lg:grid-cols-2">
            {recentTransactions.length > 0 ? (
              <Card
                id="insights-recent"
                title="Latest entries"
                action={
                  <Link href={linkToTransactionsForMonth(month)} className={CARD_LINK_CLASS}>
                    View all
                  </Link>
                }
              >
                <ul className="divide-y divide-white/10">
                  {recentTransactions.map(({ id, data }) => (
                    <RowLink
                      key={id}
                      href={linkToTransactions(data.localDate, data.localDate)}
                      label={data.note || displayCategory(data.category)}
                      detail={`${day(data.localDate)}, ${isTransfer(data) ? transferRoute(data) : data.kind}`}
                      value={`${data.kind === "income" ? "+" : ""}${formatCurrencyAmount(
                        data.amountMinor / 100,
                        data.currency || currency,
                        2,
                        hideAmounts,
                      )}`}
                    />
                  ))}
                </ul>
              </Card>
            ) : null}
            {feesCard}
          </div>
          {income?.missing || expense?.missing || priorExpense?.missing ? ratesMissing : null}
        </>
      ) : null}

      {view === "annual" ? (
        <>
          <div className="max-w-xs">
            <SelectField
              id="insights-year"
              label="Year"
              value={year}
              onChange={(event) => setYear(event.target.value)}
            >
              {Array.from({ length: 8 }, (_, index) =>
                String(Number(today.slice(0, 4)) - index),
              ).map((item) => (
                <option key={item}>{item}</option>
              ))}
            </SelectField>
          </div>

          {annualMonths.every((item) => !item.hasRecords) ? (
            <Block labelledBy="insights-heading" tone="green">
              <h2 id="insights-heading" className={BLOCK_STATEMENT_CLASS}>
                Nothing logged in {year}
              </h2>
              <BlockNote>Your income and expenses for the year will add up here.</BlockNote>
            </Block>
          ) : (
            <>
              <AmountBlock
                id="insights"
                title={year === today.slice(0, 4) ? `Net, ${year} so far` : `Net, ${year}`}
                amount={money((yearIncome?.total ?? 0) - (yearExpense?.total ?? 0))}
                isNegative={(yearIncome?.total ?? 0) < (yearExpense?.total ?? 0)}
              >
                <BlockNote>{inflowText(yearIncome, yearExpense)}</BlockNote>
                <BlockNote>
                  {countLabel(annualMonths.filter((item) => item.hasRecords).length, "month")} with
                  entries
                </BlockNote>
              </AmountBlock>

              <Card id="insights-trend" title="Income and expenses">
                <Note>By month. Months without entries are left blank.</Note>
                <IncomeExpenseChart data={annualTrend} currency={currency} hideAmounts={hideAmounts} />
              </Card>

              <div className="grid items-start gap-3 lg:grid-cols-2">
                <Card id="insights-months" title="Net by month">
                  <ul>
                    {annualMonths.map((item, index) => {
                      if (item.future || !item.hasRecords) return null;
                      const key = `${year}-${String(index + 1).padStart(2, "0")}`;
                      return (
                        <li key={item.label}>
                          <Link
                            href={linkToTransactions(`${key}-01`, endOfMonth(key))}
                            className="-mx-2 block rounded-lg px-2 py-2.5 transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                          >
                            <MeterRow
                              label={item.label}
                              value={money(item.net)}
                              share={Math.abs(item.net) / maximumAnnual}
                              barClass={item.net >= 0 ? "bg-emerald-400" : "bg-rose-400"}
                            />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
                <div className="space-y-3">
                  {annualCategories.length > 0 ? (
                    <Card id="insights-categories" title="Most spent on">
                      <ul className="divide-y divide-white/10">
                        {annualCategories.map(([category, amount]) => (
                          <RowLink
                            key={category}
                            href={linkToTransactions(yearStart, yearEnd, displayCategory(category))}
                            label={displayCategory(category)}
                            value={money(amount)}
                            note={share(amount, yearExpense?.total)}
                          />
                        ))}
                      </ul>
                    </Card>
                  ) : null}
                  {annualComparisonAvailable && annualChanges.length > 0 ? (
                    <Card id="insights-changes" title="Biggest changes">
                      <Note>Against the same dates last year</Note>
                      <ul className="mt-2 divide-y divide-white/10">
                        {annualChanges.map(({ category, delta, previous }) => (
                          <RowLink
                            key={category}
                            href={linkToTransactions(yearStart, yearEnd, displayCategory(category))}
                            label={displayCategory(category)}
                            {...change(delta, previous)}
                          />
                        ))}
                      </ul>
                    </Card>
                  ) : null}
                </div>
              </div>
            </>
          )}
          {monthlyFeeTotal > 0 ? (
            <Card id="insights-commitments" title="Recurring fees">
              <p className="text-2xl font-semibold tabular-nums text-white">
                {money(monthlyFeeTotal)}{" "}
                <span className="text-sm font-normal text-neutral-400">a month</span>
              </p>
              <p className="mt-1 text-sm tabular-nums text-neutral-400">
                About {money(monthlyFeeTotal * 12)} over 12 months if they all continue. This is
                separate from what you logged.
              </p>
            </Card>
          ) : null}
          {yearIncome?.missing || yearExpense?.missing ? ratesMissing : null}
        </>
      ) : null}

      {view === "projection" ? (
        <>
          <AmountBlock
            id="insights"
            title="Where you stand today"
            amount={startBalance === null ? "Unavailable" : money(startBalance)}
            isNegative={startBalance !== null && startBalance < 0}
          >
            <BlockNote>
              {countLabel(accounts?.length ?? 0, "account")} and{" "}
              {countLabel(holdings?.length ?? 0, "investment")}, less what you owe
            </BlockNote>
            {startBalance === null ? (
              <BlockNote>
                {financialPosition?.missing
                  ? `${countLabel(financialPosition.missing, "value")} can't be priced or converted right now.`
                  : "Waiting for balances, prices and exchange rates."}
              </BlockNote>
            ) : null}
          </AmountBlock>

          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <Card id="outlook-inputs" title="What if">
              <div className="space-y-4">
                <div>
                  <TextField
                    id="outlook-change"
                    label="Change each month"
                    unit={currency}
                    type="number"
                    inputMode="text"
                    step="any"
                    placeholder="e.g. 5000"
                    className="tabular-nums"
                    value={contribution}
                    onChange={(event) => {
                      setContributionEdited(true);
                      setContribution(event.target.value);
                    }}
                  />
                  <p className="mt-2 text-sm text-neutral-400">
                    Income less spending. Use a minus if you spend more than you earn.{" "}
                    {completedMonthsWithRecords === 3
                      ? "The suggestion is your average over the last three full months."
                      : `${completedMonthsWithRecords} of the last 3 full months have entries, so there is no suggestion yet.`}
                  </p>
                </div>
                <TextField
                  id="outlook-target"
                  label="Target, optional"
                  unit={currency}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="tabular-nums"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                />
              </div>
            </Card>
            {startBalance === null ? null : (
              <Card id="outlook-chart" title="The next 12 months">
                <div
                  className="mt-1 h-64 w-full"
                  role="img"
                  aria-label="Where you would stand over the next twelve months"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#2b2b30" />
                      <XAxis
                        dataKey="month"
                        stroke="#9ca3af"
                        tickFormatter={(value) => (value === 0 ? "Now" : `${value} mo`)}
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis
                        stroke="#9ca3af"
                        tick={{ fontSize: 12 }}
                        width={52}
                        tickFormatter={(value) =>
                          hideAmounts
                            ? "•••"
                            : new Intl.NumberFormat(undefined, {
                                notation: "compact",
                                maximumFractionDigits: 1,
                              }).format(value)
                        }
                      />
                      <Tooltip
                        formatter={(value: number, name: string) => [
                          money(value),
                          name === "base"
                            ? "Expected"
                            : name === "lower"
                              ? "Slower"
                              : "Faster",
                        ]}
                        labelFormatter={(value) => (value === 0 ? "Today" : `Month ${value}`)}
                        contentStyle={TOOLTIP_CONTENT_STYLE}
                        labelStyle={TOOLTIP_LABEL_STYLE}
                        itemStyle={TOOLTIP_ITEM_STYLE}
                      />
                      {targetAmount > 0 ? (
                        <ReferenceLine y={targetAmount} stroke="#94a3b8" strokeDasharray="4 4" />
                      ) : null}
                      {hasContribution
                        ? ["lower", "upper"].map((key) => (
                            <Line
                              key={key}
                              type="linear"
                              dataKey={key}
                              stroke="#64748b"
                              strokeWidth={1.5}
                              dot={false}
                              isAnimationActive={false}
                            />
                          ))
                        : null}
                      <Line
                        type="linear"
                        dataKey="base"
                        stroke={hasContribution ? "#22d3ee" : "#64748b"}
                        strokeDasharray={hasContribution ? undefined : "4 4"}
                        strokeWidth={hasContribution ? 2.5 : 1.5}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                {hasContribution ? (
                  <>
                    <p className="mt-2 text-sm text-neutral-400">
                      Blue is expected. Grey is 20% slower and faster.
                      {targetAmount > 0 ? " Dashed is your target." : ""}
                    </p>
                    <dl className="mt-4 divide-y divide-white/10 border-t border-white/10 text-sm">
                      {[3, 6, 12].map((months) => (
                        <div key={months} className="flex justify-between gap-3 py-2.5">
                          <dt className="text-neutral-400">In {months} months</dt>
                          <dd className="tabular-nums text-neutral-100">
                            {money(projected(months, 1))}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {targetAmount > 0 ? (
                      <p className="mt-3 text-sm text-neutral-100">
                        {monthsToGoal === 0
                          ? "You are already at your target."
                          : monthsToGoal === null
                            ? "This path doesn't reach your target."
                            : `You would reach your target in about ${countLabel(monthsToGoal, "month")}.`}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-2 text-sm text-neutral-400">
                    The dashed line is where you stand now. Enter a monthly change to see where it
                    leads.
                  </p>
                )}
              </Card>
            )}
          </div>
          <Note>
            An estimate from today&apos;s balances and prices. It assumes the same change every
            month, and no growth, losses, interest or inflation.
          </Note>
        </>
      ) : null}
    </div>
  );
}
