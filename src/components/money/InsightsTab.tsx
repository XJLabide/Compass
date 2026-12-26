"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { onSnapshot } from "firebase/firestore";
import { format, getDaysInMonth } from "date-fns";
import { CalendarDays, ChevronRight, CircleAlert, CircleCheck, Database, List, PieChart as PieChartIcon, TrendingDown, TrendingUp } from "lucide-react";
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { accountsPath, budgetsPath, expensesPath, portfolioPath, recurringFeesPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, BudgetDoc, ExpenseDoc, PortfolioHoldingDoc, RecurringFeeDoc } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import { formatCurrencyAmount } from "@/lib/money/currency";
import { isLegacySeededAccount, isLegacySeededPortfolioHolding } from "@/lib/money/legacyFinanceSeeds";
import { isTransfer, transferRoute } from "@/lib/money/transfers";
import MonthPicker from "@/components/money/MonthPicker";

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

function Panel({ title, description, children, className = "" }: { title: string; description?: string; children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-border bg-neutral-900/40 p-4 sm:p-5 ${className}`}>
    <div className="mb-4"><h2 className="text-base font-semibold text-neutral-100">{title}</h2>{description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}</div>
    {children}
  </section>;
}

function Metric({ title, value, comparison, positive }: { title: string; value: string; comparison?: string; positive?: boolean }) {
  return <div className="rounded-xl border border-border bg-neutral-900/40 p-4">
    <p className="text-sm text-muted">{title}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-neutral-100">{value}</p>
    {comparison ? <p className={`mt-2 text-xs ${positive === undefined ? "text-muted" : positive ? "text-emerald-300" : "text-rose-300"}`}>{comparison}</p> : null}
  </div>;
}

function Coverage({ icon: Icon, children, attention = false }: { icon: typeof Database; children: ReactNode; attention?: boolean }) {
  return <p className={"flex items-start gap-2 rounded-lg border px-3 py-2 text-xs " + (attention ? "border-amber-500/30 bg-amber-500/5 text-amber-200" : "border-border bg-neutral-900/30 text-muted")}>
    <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />{children}
  </p>;
}

type IncomeExpensePoint = { label: string; income: number | null; expense: number | null };

function IncomeExpenseChart({ data, currency, hideAmounts }: { data: IncomeExpensePoint[]; currency: string; hideAmounts: boolean }) {
  const money = (value: number) => formatCurrencyAmount(value, currency, 2, hideAmounts);
  if (!data.some((point) => point.income !== null || point.expense !== null)) {
    return <p className="text-sm text-muted">No transactions recorded in this period.</p>;
  }
  return <div>
    <div className="mb-3 flex items-center gap-4 text-xs text-neutral-300">
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-400" />Income</span>
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-400" />Expenses</span>
    </div>
    <div className="h-56 w-full" role="img" aria-label="Income and expenses over time">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#2b2b30" />
          <XAxis dataKey="label" stroke="#9ca3af" tick={{ fontSize: 11 }} />
          <YAxis stroke="#9ca3af" tick={{ fontSize: 11 }} width={65}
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

  return <div className="space-y-5">
    <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Insights period">
      {(["monthly", "annual", "projection"] as View[]).map((item) => <button key={item} type="button" role="tab" aria-selected={view === item} onClick={() => setView(item)} className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${view === item ? "bg-accent/15 text-accent" : "text-muted hover:text-neutral-100"}`}>{item}</button>)}
    </div>
    {rateError ? <p role="status" className="text-xs text-amber-300">Exchange rates are unavailable. Some amounts in other currencies may be omitted.</p> : null}

    {view === "monthly" ? <div className="space-y-5">
      <Coverage icon={monthComparisonAvailable ? CircleCheck : Database} attention={!monthComparisonAvailable}>
        {expenses ? String(expenses.filter(({ data }) => data.localDate >= monthStart && data.localDate <= monthEnd).length) + " entries this month" : "Loading transactions"} · {firstRecord ? "First record: " + format(new Date(firstRecord + "T12:00:00"), "MMM d, yyyy") : "No recorded history yet"} · {monthComparisonAvailable ? "Prior month records available" : "No prior month entries to compare"}
      </Coverage>
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Select Insights month" className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-neutral-900/40 px-3 py-2 text-sm text-neutral-100 focus-within:ring-2 focus-within:ring-accent">
          <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
          <MonthPicker id="insights-month" value={month} maxMonth={today.slice(0, 7)} ariaLabel="Select Insights month" onChange={handleMonthChange} />
        </div>
        <span className="text-sm text-muted">vs. {format(new Date(`${compareStart}T12:00:00`), "MMM d")} – {format(new Date(`${compareEnd}T12:00:00`), "MMM d, yyyy")} ({elapsedDays} days)</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Income" value={income ? money(income.total) : "Loading…"} comparison={income && expenses ? "Recorded income" : undefined} />
        <Metric title="Expenses" value={expense ? money(expense.total) : "Loading…"} comparison={spendPercent === null ? "No comparable spending last month" : `${spendDelta > 0 ? "+" : "−"}${money(Math.abs(spendDelta))} (${spendPercent > 0 ? "+" : ""}${spendPercent}%) vs. same period last month`} positive={spendDelta <= 0} />
        <Metric title="Net cash flow" value={income && expense ? money(income.total - expense.total) : "Loading…"} comparison="Income minus recorded expenses" positive={income && expense ? income.total >= expense.total : undefined} />
        <Metric title="Budget remaining" value={convertedBudget === null || !expense ? "No budget set" : money(convertedBudget - expense.total)} comparison={activeBudget ? "For the active budget period" : "Set a budget for this month"} positive={convertedBudget !== null && expense ? convertedBudget >= expense.total : undefined} />
      </div>
      <Panel title="Income vs expenses" description="Cumulative totals through each day of this month">
        <IncomeExpenseChart data={monthlyTrend} currency={currency} hideAmounts={hideAmounts} />
      </Panel>
      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <Panel title="Spending Breakdown" description={money(expense?.total ?? 0) + " total · " + format(new Date(monthStart + "T12:00:00"), "MMM d") + " – " + format(new Date(monthEnd + "T12:00:00"), "MMM d")}>
          <div role="group" aria-label="Spending Breakdown view" className="mb-4 inline-flex rounded-lg border border-border p-1">
            <button type="button" aria-pressed={breakdownView === "bars"} onClick={() => setBreakdownView("bars")}
              className={"inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition " + (breakdownView === "bars" ? "bg-neutral-700 text-neutral-100" : "text-muted hover:text-neutral-100")}>
              <List aria-hidden="true" className="h-3.5 w-3.5" />Bars
            </button>
            <button type="button" aria-pressed={breakdownView === "pie"} onClick={() => setBreakdownView("pie")}
              className={"inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition " + (breakdownView === "pie" ? "bg-neutral-700 text-neutral-100" : "text-muted hover:text-neutral-100")}>
              <PieChartIcon aria-hidden="true" className="h-3.5 w-3.5" />Pie
            </button>
          </div>
          {categoryTotals.length === 0 ? <p className="text-sm text-muted">No expenses recorded for this month.</p>
            : breakdownView === "bars" ? <div className="space-y-3">
                {categoryTotals.map(([category, amount]) => <Link key={category} href={linkToTransactions(monthStart, monthEnd, displayCategory(category))}
                  className="grid grid-cols-[minmax(90px,0.8fr)_minmax(70px,1fr)_auto] items-center gap-3 rounded-md text-sm hover:text-accent">
                  <span className="truncate text-neutral-200">{displayCategory(category)}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-neutral-800"><span className="block h-full rounded-full bg-accent" style={{ width: String(Math.max(2, amount / Math.max(expense?.total ?? 1, 1) * 100)) + "%" }} /></span>
                  <span className="text-right tabular-nums text-neutral-100">{money(amount)} <span className="text-xs text-muted">{expense?.total ? Math.round(amount / expense.total * 100) + "%" : ""}</span></span>
                </Link>)}
              </div>
            : <div>
                <div className="h-56 w-full" role="img" aria-label="Spending share by category">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryTotals.map(([category, amount]) => ({ name: displayCategory(category), value: amount }))}
                        dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} stroke="#111113" strokeWidth={2} isAnimationActive={false}>
                        {categoryTotals.map(([category]) => <Cell key={category} fill={breakdownColor(category)} />)}
                      </Pie>
                      <Tooltip formatter={(value: number, name: string) => [money(value), name]}
                        contentStyle={TOOLTIP_CONTENT_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 divide-y divide-border">
                  {categoryTotals.map(([category, amount], index) => <Link key={category} href={linkToTransactions(monthStart, monthEnd, displayCategory(category))}
                    className="flex items-center justify-between gap-3 py-2 text-sm hover:text-accent">
                    <span className="flex min-w-0 items-center gap-2 text-neutral-200">
                      <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: breakdownColor(category) }} />
                      <span className="truncate">{displayCategory(category)}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-neutral-100">{money(amount)} <span className="text-xs text-muted">{expense?.total ? Math.round(amount / expense.total * 100) + "%" : ""}</span></span>
                  </Link>)}
                </div>
              </div>}
        </Panel>
        <div className="space-y-4">
          <Panel title="Spending by week" description="Recorded expenses in each seven day period">
            <div className="flex h-36 items-end gap-3">{weeklyTotals.map((week) => <div key={week.label} className="flex h-full flex-1 flex-col justify-end text-center"><Link href={linkToTransactions(monthStart, monthEnd)} title={`${week.label}: ${money(week.amount)}`} className="mx-auto w-full max-w-14 rounded-t bg-accent/80 hover:bg-accent" style={{ height: `${Math.max(3, week.amount / maximumWeek * 100)}%` }} /><span className="mt-2 text-[11px] text-muted">{week.label}</span><span className="text-[10px] text-muted">{money(week.amount)}</span></div>)}</div>
          </Panel>
          <Panel title="Key changes" description="Largest category changes vs. the same dates last month">
            {monthComparisonAvailable && keyChanges.length ? <div className="divide-y divide-border">{keyChanges.map((item) => <Link key={item.category} href={linkToTransactions(monthStart, monthEnd, displayCategory(item.category))} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="flex items-center gap-2 text-neutral-200">{item.delta > 0 ? <TrendingUp className="h-4 w-4 text-rose-300" /> : <TrendingDown className="h-4 w-4 text-emerald-300" />}{displayCategory(item.category)}</span><span className="text-neutral-100">{item.delta > 0 ? "+" : "−"}{money(Math.abs(item.delta))} <span className="text-muted">{item.previous > 0 ? `(${item.delta > 0 ? "+" : ""}${Math.round(item.delta / item.previous * 100)}%)` : "(New)"}</span></span></Link>)}</div> : <p className="text-sm text-muted">Not enough category history to compare yet.</p>}
          </Panel>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Recent transactions" description="Latest entries in this month">
          {recentTransactions.length ? <div className="divide-y divide-border">{recentTransactions.map((row) => <Link key={row.id} href={linkToTransactions(row.data.localDate, row.data.localDate)} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-accent"><span><span className="block text-neutral-100">{row.data.note || displayCategory(row.data.category)}</span><span className="text-xs text-muted">{format(new Date(`${row.data.localDate}T12:00:00`), "MMM d")} · {isTransfer(row.data) ? transferRoute(row.data) : row.data.kind}</span></span><span className="tabular-nums text-neutral-100">{isTransfer(row.data) ? "" : row.data.kind === "income" ? "+" : "−"}{formatCurrencyAmount(row.data.amountMinor / 100, row.data.currency || currency, 2, hideAmounts)}</span></Link>)}</div> : <p className="text-sm text-muted">No transactions recorded this month.</p>}
          <Link href={linkToTransactionsForMonth(month)} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-accent">View all transactions <ChevronRight className="h-4 w-4" /></Link>
        </Panel>
        <Panel title="Upcoming fees" description={`Recurring commitments: ${money(monthlyFeeTotal)}/month`}>
          {upcomingFees.length ? <div className="divide-y divide-border">{upcomingFees.slice(0, 5).map((fee) => <div key={fee.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span><span className="block text-neutral-100">{fee.data.name}</span><span className="text-xs text-muted">{fee.data.kind === "pay_later" ? "One time" : `Recurring · ${fee.data.cadence ?? "monthly"}`} {fee.data.nextDueDate ? `· due ${format(new Date(`${fee.data.nextDueDate}T12:00:00`), "MMM d")}` : ""}</span></span><span className="tabular-nums text-neutral-100">{formatCurrencyAmount(fee.data.amountMinor / 100, fee.data.currency || currency, 2, hideAmounts)}</span></div>)}</div> : <p className="text-sm text-muted">No upcoming fees recorded.</p>}
        </Panel>
      </div>
      {(income?.missing || expense?.missing || priorExpense?.missing) ? <p className="text-xs text-muted">Some transactions were excluded because their exchange rates are unavailable. Totals use current exchange rates.</p> : null}
    </div> : null}

    {view === "annual" ? <div className="space-y-5">
      <Coverage icon={annualComparisonAvailable ? CircleCheck : Database} attention={!annualComparisonAvailable}>
        {annualMonths.filter((item) => item.hasRecords).length} months with records in {year} · {annualComparisonAvailable ? "Prior year records available" : "No prior year entries to compare"}
      </Coverage>
      <div className="flex flex-wrap items-center gap-3"><label className="rounded-lg border border-border bg-neutral-900/40 px-3 py-2 text-sm text-neutral-100">Year <select value={year} onChange={(event) => setYear(event.target.value)} className="ml-2 bg-transparent">{Array.from({ length: 8 }, (_, index) => String(Number(today.slice(0, 4)) - index)).map((item) => <option key={item}>{item}</option>)}</select></label><span className="text-sm text-muted">{year === today.slice(0, 4) ? "Year to date" : "Full year"} · comparison with same period last year</span></div>
      <div className="grid gap-3 sm:grid-cols-3"><Metric title="Income" value={yearIncome ? money(yearIncome.total) : "Loading…"} /><Metric title="Expenses" value={yearExpense ? money(yearExpense.total) : "Loading…"} /><Metric title="Net cash flow" value={yearIncome && yearExpense ? money(yearIncome.total - yearExpense.total) : "Loading…"} positive={yearIncome && yearExpense ? yearIncome.total >= yearExpense.total : undefined} /></div>
      <Panel title="Income vs expenses" description="Recorded totals by month; months without entries are left blank">
        <IncomeExpenseChart data={annualTrend} currency={currency} hideAmounts={hideAmounts} />
      </Panel>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Monthly cash flow" description="Income less expenses in each month"><div className="space-y-2">{annualMonths.map((item, index) => <div key={item.label} className="grid grid-cols-[32px_1fr_auto] items-center gap-3 text-xs"><span className="text-muted">{item.label}</span><div className="h-3 overflow-hidden rounded bg-neutral-800"><div className={`h-full rounded ${item.net >= 0 ? "bg-emerald-400/80" : "bg-rose-400/80"}`} style={{ width: `${item.future || !item.hasRecords || item.net === 0 ? 0 : Math.max(2, Math.abs(item.net) / maximumAnnual * 100)}%` }} /></div><Link href={linkToTransactions(`${year}-${String(index + 1).padStart(2, "0")}-01`, item.future ? today : endOfMonth(`${year}-${String(index + 1).padStart(2, "0")}`))} className="w-24 text-right tabular-nums text-neutral-200">{item.future || !item.hasRecords ? "—" : money(item.net)}</Link></div>)}</div></Panel>
        <Panel title="Top spending categories" description={`${year} expenses, highest first`}>{annualCategories.length ? <div className="divide-y divide-border">{annualCategories.map(([category, amount]) => <Link key={category} href={linkToTransactions(yearStart, yearEnd, displayCategory(category))} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="text-neutral-200">{displayCategory(category)}</span><span className="tabular-nums text-neutral-100">{money(amount)} <span className="text-muted">{yearExpense?.total ? `${Math.round(amount / yearExpense.total * 100)}%` : ""}</span></span></Link>)}</div> : <p className="text-sm text-muted">No expenses recorded in this period.</p>}</Panel>
      </div>
      <Panel title="Biggest category changes" description="Compared with the same dates last year">
        {annualComparisonAvailable && annualChanges.length ? <div className="divide-y divide-border">{annualChanges.map((item) => <Link key={item.category} href={linkToTransactions(yearStart, yearEnd, displayCategory(item.category))} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="text-neutral-200">{displayCategory(item.category)}</span><span className="text-neutral-100">{item.delta > 0 ? "+" : "−"}{money(Math.abs(item.delta))} <span className="text-muted">{item.previous > 0 ? "(" + (item.delta > 0 ? "+" : "") + Math.round(item.delta / item.previous * 100) + "%)" : "(New)"}</span></span></Link>)}</div> : <p className="text-sm text-muted">Not enough history to compare yet.</p>}
      </Panel>
      <Panel title="Recurring commitments" description="Expected monthly recurring fees, separate from recorded spending"><p className="text-2xl font-semibold text-neutral-100">{money(monthlyFeeTotal)}<span className="ml-1 text-sm font-normal text-muted">per month</span></p><p className="mt-2 text-sm text-muted">About {money(monthlyFeeTotal * 12)} across 12 months if the active fees continue.</p></Panel>
      {(yearIncome?.missing || yearExpense?.missing) ? <p className="text-xs text-muted">Some transactions were excluded because their exchange rates are unavailable. Totals use current exchange rates.</p> : null}
    </div> : null}

    {view === "projection" ? <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-neutral-100">Your financial outlook</h2>
        <p className="mt-1 text-sm text-muted">Accounts, debts, and investments today, with an editable monthly cash flow assumption.</p>
      </div>
      <Coverage icon={completedMonthsWithRecords === 3 ? CircleCheck : CircleAlert} attention={completedMonthsWithRecords < 3}>
        {completedMonthsWithRecords === 3
          ? "All three completed months have transactions. The suggested monthly change comes from their average net cash flow."
          : String(completedMonthsWithRecords) + " of the last 3 completed months have transactions. Enter a monthly change to explore a projection."}
      </Coverage>
      <div className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
        <Panel title="Projection assumptions" description="Change these figures to explore your financial path">
          <div className="space-y-4">
            <div>
              <p className="text-sm text-neutral-200">Current financial position</p>
              <p className="mt-1 text-2xl font-semibold text-neutral-100">{startBalance === null ? "Unavailable" : money(startBalance)}</p>
              <p className="mt-1 text-xs text-muted">Includes {accounts?.length ?? 0} accounts and {holdings?.length ?? 0} investments. Negative balances reduce this total.</p>
            </div>
            <label className="block text-sm text-neutral-200">Monthly net cash flow ({currency})
              <input type="number" step="100" placeholder="Enter an expected monthly change" value={contribution}
                onChange={(event) => { setContributionEdited(true); setContribution(event.target.value); }}
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-neutral-100" />
              <span className="mt-1 block text-xs text-muted">Income minus spending. A negative value projects a decline.</span>
            </label>
            <label className="block text-sm text-neutral-200">Financial target ({currency}) <span className="text-muted">· optional</span>
              <input type="number" min="0" step="100" placeholder="Set a target" value={target}
                onChange={(event) => setTarget(event.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3 text-neutral-100" />
            </label>
            <p className="flex items-start gap-2 text-xs text-muted"><CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />Upcoming fees are listed in Monthly Insights. Review them when setting the monthly net cash flow amount.</p>
          </div>
        </Panel>
        <Panel title="Projected total financial position" description="Current position plus the same monthly net change over 12 months">
          {startBalance === null ? <p className="text-sm text-muted">A complete total needs account balances, portfolio values, and exchange rates. {financialPosition?.missing ? String(financialPosition.missing) + " value(s) are unavailable." : ""}</p>
            : <>
              <div className="h-64 w-full" role="img" aria-label="Projected financial position for the next twelve months">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#2b2b30" />
                    <XAxis dataKey="month" stroke="#9ca3af" tickFormatter={(value) => value === 0 ? "Now" : value + " mo"} tick={{ fontSize: 11 }} />
                    <YAxis stroke="#9ca3af" tick={{ fontSize: 11 }} width={65}
                      tickFormatter={(value) => hideAmounts ? "•••" : new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value)} />
                    <Tooltip formatter={(value: number, name: string) => [money(value), name === "base" ? "Expected" : name === "lower" ? "Lower pace" : "Higher pace"]}
                      labelFormatter={(value) => value === 0 ? "Today" : "Month " + value}
                      contentStyle={TOOLTIP_CONTENT_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} />
                    {targetAmount > 0 ? <ReferenceLine y={targetAmount} stroke="#94a3b8" strokeDasharray="4 4" /> : null}
                    {hasContribution ? <Line type="linear" dataKey="lower" stroke="#64748b" strokeWidth={1.5} dot={false} isAnimationActive={false} /> : null}
                    {hasContribution ? <Line type="linear" dataKey="upper" stroke="#64748b" strokeWidth={1.5} dot={false} isAnimationActive={false} /> : null}
                    <Line type="linear" dataKey="base" stroke={hasContribution ? "#67d5d8" : "#64748b"} strokeDasharray={hasContribution ? undefined : "4 4"} strokeWidth={hasContribution ? 2.5 : 1.5} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {hasContribution ? <p className="mt-2 text-xs text-muted">Blue: expected · Grey: 80% and 120% of the monthly change{targetAmount > 0 ? " · Dashed: target" : ""}</p>
                : <p className="mt-2 text-sm text-muted">Dashed line: current position only. Enter expected monthly net cash flow to draw the projection.</p>}
              {hasContribution ? <div className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-4">
                {[3, 6, 12].map((months) => <div key={months}>
                  <p className="text-xs text-muted">{months} months</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-neutral-100">{money(projected(months, 1))}</p>
                </div>)}
              </div> : null}
              {hasContribution && targetAmount > 0 ? <p className="mt-4 text-sm text-neutral-200">
                {monthsToGoal === 0 ? "Your current position meets this target."
                  : monthsToGoal === null ? "This monthly path does not reach the target."
                  : "At this pace, the target is reached in about " + monthsToGoal + " months."}
              </p> : null}
            </>}
        </Panel>
      </div>
      <p className="text-xs text-muted">Planning estimate using today&apos;s balances and market values. It assumes a steady monthly net cash flow and no investment growth, market loss, interest, inflation, or unlogged activity. Rates and prices can change.</p>
    </div> : null}
  </div>;
}
