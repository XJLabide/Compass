"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { onSnapshot } from "firebase/firestore";
import { format, getDaysInMonth } from "date-fns";
import { CalendarDays, ChevronRight, CircleHelp, TrendingDown, TrendingUp } from "lucide-react";

import { accountsPath, budgetsPath, expensesPath, recurringFeesPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, BudgetDoc, ExpenseDoc, RecurringFeeDoc } from "@/lib/db/types";
import { displayCategory } from "@/lib/money/categories";
import { formatCurrencyAmount } from "@/lib/money/currency";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";

type Row<T> = { id: string; data: T };
type View = "monthly" | "annual" | "projection";
type RatesResponse = { usdRates?: Record<string, number> };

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

export default function InsightsTab({ uid, today, currency, hideAmounts }: { uid: string; today: string; currency: string; hideAmounts: boolean }) {
  const expenses = useFinanceRows<ExpenseDoc>(uid, expensesPath);
  const budgets = useFinanceRows<BudgetDoc>(uid, budgetsPath);
  const recurring = useFinanceRows<RecurringFeeDoc>(uid, recurringFeesPath);
  const rawAccounts = useFinanceRows<AccountBalanceDoc>(uid, accountsPath);
  const accounts = useMemo(() => rawAccounts?.filter((account) => !isLegacySeededAccount(account.data)) ?? null, [rawAccounts]);
  const [view, setView] = useState<View>("monthly");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(today.slice(0, 4));
  const [rates, setRates] = useState<Record<string, number>>({ USD: 1 });
  const [rateError, setRateError] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [target, setTarget] = useState("100000");
  const [contribution, setContribution] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/finance/quote", { cache: "no-store" }).then((response) => response.json() as Promise<RatesResponse>).then((data) => {
      if (active && data.usdRates) setRates({ USD: 1, ...data.usdRates });
    }).catch(() => { if (active) setRateError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (selectedAccount || !accounts?.length) return;
    setSelectedAccount(accounts.find((account) => account.data.type === "savings" || account.data.type === "emergency")?.id ?? accounts[0].id);
  }, [accounts, selectedAccount]);

  const money = (value: number) => formatCurrencyAmount(value, currency, 2, hideAmounts);
  const monthStart = startOfMonth(month);
  const monthEnd = month === today.slice(0, 7) ? today : endOfMonth(month);
  const elapsedDays = Number(monthEnd.slice(8, 10));
  const compareMonth = previousMonth(month);
  const compareStart = startOfMonth(compareMonth);
  const compareEnd = `${compareMonth}-${String(Math.min(elapsedDays, getDaysInMonth(new Date(`${compareMonth}-01T12:00:00`)))).padStart(2, "0")}`;
  const income = expenses ? sumRows(expenses, monthStart, monthEnd, "income", currency, rates) : null;
  const expense = expenses ? sumRows(expenses, monthStart, monthEnd, "expense", currency, rates) : null;
  const priorExpense = expenses ? sumRows(expenses, compareStart, compareEnd, "expense", currency, rates) : null;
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
    if (!end) return { label: format(new Date(Number(year), index, 1), "MMM"), net: 0, future: true };
    const monthlyIncome = sumRows(expenses ?? [], startOfMonth(key), end, "income", currency, rates).total;
    const monthlyExpense = sumRows(expenses ?? [], startOfMonth(key), end, "expense", currency, rates).total;
    return { label: format(new Date(Number(year), index, 1), "MMM"), net: monthlyIncome - monthlyExpense, future: false };
  }), [year, today, expenses, currency, rates]);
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

  const recentTransactions = [...(expenses ?? [])]
    .filter(({ data }) => data.localDate >= monthStart && data.localDate <= monthEnd)
    .sort((a, b) => b.data.localDate.localeCompare(a.data.localDate))
    .slice(0, 4);
  const upcomingFees = (recurring ?? []).filter(({ data }) => data.active && (!data.nextDueDate || data.nextDueDate >= today));
  const monthlyFeeTotal = upcomingFees.reduce((total, { data }) => {
    if (data.kind === "pay_later") return total;
    const amount = currentRateConvert(data.amountMinor / 100, data.currency || currency, currency, rates) ?? 0;
    return total + (data.cadence === "weekly" ? amount * 52 / 12 : data.cadence === "yearly" ? amount / 12 : amount);
  }, 0);
  const projectionAccount = accounts?.find((account) => account.id === selectedAccount);
  const startBalance = projectionAccount
    ? currentRateConvert(projectionAccount.data.balanceMinor / 100, projectionAccount.data.currency || currency, currency, rates)
    : null;
  const completedMonths = [previousMonth(today.slice(0, 7)), previousMonth(previousMonth(today.slice(0, 7))), previousMonth(previousMonth(previousMonth(today.slice(0, 7))))];
  const averageNet = expenses ? completedMonths.reduce((total, key) => {
    const inc = sumRows(expenses, startOfMonth(key), endOfMonth(key), "income", currency, rates).total;
    const out = sumRows(expenses, startOfMonth(key), endOfMonth(key), "expense", currency, rates).total;
    return total + inc - out;
  }, 0) / 3 : 0;
  useEffect(() => {
    if (contribution === "" && expenses) setContribution(String(Math.max(0, Math.round(averageNet))));
  }, [contribution, expenses, averageNet]);

  const monthlyContribution = Number(contribution) || 0;
  const targetAmount = Number(target) || 0;
  const projected = (months: number, factor: number) => (startBalance ?? 0) + monthlyContribution * factor * months;
  const monthsToGoal = startBalance !== null && monthlyContribution > 0 && targetAmount > startBalance
    ? Math.ceil((targetAmount - startBalance) / monthlyContribution)
    : startBalance !== null && targetAmount <= startBalance ? 0 : null;
  const spendDelta = expense && priorExpense ? expense.total - priorExpense.total : 0;
  const spendPercent = priorExpense && priorExpense.total > 0 ? Math.round((spendDelta / priorExpense.total) * 100) : null;
  const maximumWeek = Math.max(...weeklyTotals.map((week) => week.amount), 1);
  const maximumAnnual = Math.max(...annualMonths.map((item) => Math.abs(item.net)), 1);
  const linkToTransactions = (start: string, end: string, search?: string) => {
    const params = new URLSearchParams({ startDate: start, endDate: end });
    if (search) params.set("search", search);
    return `/money/transactions?${params.toString()}`;
  };

  return <div className="space-y-5">
    <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Insights period">
      {(["monthly", "annual", "projection"] as View[]).map((item) => <button key={item} type="button" role="tab" aria-selected={view === item} onClick={() => setView(item)} className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${view === item ? "bg-accent/15 text-accent" : "text-muted hover:text-neutral-100"}`}>{item}</button>)}
    </div>
    {rateError ? <p role="status" className="text-xs text-amber-300">Exchange rates are unavailable. Some amounts in other currencies may be omitted.</p> : null}

    {view === "monthly" ? <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 rounded-lg border border-border bg-neutral-900/40 px-3 py-2 text-sm text-neutral-100"><CalendarDays className="h-4 w-4 text-muted" /><span className="sr-only">Select month</span><input aria-label="Select month" type="month" value={month} max={today.slice(0, 7)} onChange={(event) => setMonth(event.target.value)} className="bg-transparent focus:outline-none" /></label>
        <span className="text-sm text-muted">vs. {format(new Date(`${compareStart}T12:00:00`), "MMM d")} – {format(new Date(`${compareEnd}T12:00:00`), "MMM d, yyyy")} ({elapsedDays} days)</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Income" value={income ? money(income.total) : "Loading…"} comparison={income && expenses ? "Recorded income" : undefined} />
        <Metric title="Expenses" value={expense ? money(expense.total) : "Loading…"} comparison={spendPercent === null ? "No comparable spending last month" : `${spendDelta > 0 ? "+" : "−"}${money(Math.abs(spendDelta))} (${spendPercent > 0 ? "+" : ""}${spendPercent}%) vs. same period last month`} positive={spendDelta <= 0} />
        <Metric title="Net cash flow" value={income && expense ? money(income.total - expense.total) : "Loading…"} comparison="Income minus recorded expenses" positive={income && expense ? income.total >= expense.total : undefined} />
        <Metric title="Budget remaining" value={convertedBudget === null || !expense ? "No budget set" : money(convertedBudget - expense.total)} comparison={activeBudget ? "For the active budget period" : "Set a budget for this month"} positive={convertedBudget !== null && expense ? convertedBudget >= expense.total : undefined} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <Panel title="Spending by category" description={`${money(expense?.total ?? 0)} total · ${format(new Date(`${monthStart}T12:00:00`), "MMM d")} – ${format(new Date(`${monthEnd}T12:00:00`), "MMM d")}`}>
          {categoryTotals.length ? <div className="space-y-3">{categoryTotals.map(([category, amount]) => <Link key={category} href={linkToTransactions(monthStart, monthEnd, displayCategory(category))} className="grid grid-cols-[minmax(90px,0.8fr)_minmax(70px,1fr)_auto] items-center gap-3 rounded-md text-sm hover:text-accent"><span className="truncate text-neutral-200">{displayCategory(category)}</span><span className="h-2 overflow-hidden rounded-full bg-neutral-800"><span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(2, amount / Math.max(expense?.total ?? 1, 1) * 100)}%` }} /></span><span className="text-right tabular-nums text-neutral-100">{money(amount)} <span className="text-xs text-muted">{expense?.total ? `${Math.round(amount / expense.total * 100)}%` : ""}</span></span></Link>)}</div> : <p className="text-sm text-muted">No expenses recorded for this month.</p>}
        </Panel>
        <div className="space-y-4">
          <Panel title="Spending by week" description="Recorded expenses in each seven day period">
            <div className="flex h-36 items-end gap-3">{weeklyTotals.map((week) => <div key={week.label} className="flex h-full flex-1 flex-col justify-end text-center"><Link href={linkToTransactions(monthStart, monthEnd)} title={`${week.label}: ${money(week.amount)}`} className="mx-auto w-full max-w-14 rounded-t bg-accent/80 hover:bg-accent" style={{ height: `${Math.max(3, week.amount / maximumWeek * 100)}%` }} /><span className="mt-2 text-[11px] text-muted">{week.label}</span><span className="text-[10px] text-muted">{money(week.amount)}</span></div>)}</div>
          </Panel>
          <Panel title="Key changes" description="Largest category changes vs. the same dates last month">
            {keyChanges.length ? <div className="divide-y divide-border">{keyChanges.map((item) => <Link key={item.category} href={linkToTransactions(monthStart, monthEnd, displayCategory(item.category))} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="flex items-center gap-2 text-neutral-200">{item.delta > 0 ? <TrendingUp className="h-4 w-4 text-rose-300" /> : <TrendingDown className="h-4 w-4 text-emerald-300" />}{displayCategory(item.category)}</span><span className="text-neutral-100">{item.delta > 0 ? "+" : "−"}{money(Math.abs(item.delta))} <span className="text-muted">{item.previous > 0 ? `(${item.delta > 0 ? "+" : ""}${Math.round(item.delta / item.previous * 100)}%)` : "(New)"}</span></span></Link>)}</div> : <p className="text-sm text-muted">Not enough category history to compare yet.</p>}
          </Panel>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Recent transactions" description="Latest entries in this month">
          {recentTransactions.length ? <div className="divide-y divide-border">{recentTransactions.map((row) => <Link key={row.id} href={linkToTransactions(row.data.localDate, row.data.localDate)} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-accent"><span><span className="block text-neutral-100">{row.data.note || displayCategory(row.data.category)}</span><span className="text-xs text-muted">{format(new Date(`${row.data.localDate}T12:00:00`), "MMM d")} · {row.data.kind}</span></span><span className="tabular-nums text-neutral-100">{row.data.kind === "income" ? "+" : "−"}{formatCurrencyAmount(row.data.amountMinor / 100, row.data.currency || currency, 2, hideAmounts)}</span></Link>)}</div> : <p className="text-sm text-muted">No transactions recorded this month.</p>}
          <Link href="/money/transactions" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-accent">View all transactions <ChevronRight className="h-4 w-4" /></Link>
        </Panel>
        <Panel title="Upcoming fees" description={`Recurring commitments: ${money(monthlyFeeTotal)}/month`}>
          {upcomingFees.length ? <div className="divide-y divide-border">{upcomingFees.slice(0, 5).map((fee) => <div key={fee.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span><span className="block text-neutral-100">{fee.data.name}</span><span className="text-xs text-muted">{fee.data.kind === "pay_later" ? "One time" : `Recurring · ${fee.data.cadence ?? "monthly"}`} {fee.data.nextDueDate ? `· due ${format(new Date(`${fee.data.nextDueDate}T12:00:00`), "MMM d")}` : ""}</span></span><span className="tabular-nums text-neutral-100">{formatCurrencyAmount(fee.data.amountMinor / 100, fee.data.currency || currency, 2, hideAmounts)}</span></div>)}</div> : <p className="text-sm text-muted">No upcoming fees recorded.</p>}
        </Panel>
      </div>
      {(income?.missing || expense?.missing || priorExpense?.missing) ? <p className="text-xs text-muted">Some transactions were excluded because their exchange rates are unavailable. Totals use current exchange rates.</p> : null}
    </div> : null}

    {view === "annual" ? <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3"><label className="rounded-lg border border-border bg-neutral-900/40 px-3 py-2 text-sm text-neutral-100">Year <select value={year} onChange={(event) => setYear(event.target.value)} className="ml-2 bg-transparent">{Array.from({ length: 8 }, (_, index) => String(Number(today.slice(0, 4)) - index)).map((item) => <option key={item}>{item}</option>)}</select></label><span className="text-sm text-muted">{year === today.slice(0, 4) ? "Year to date" : "Full year"} · comparison with same period last year</span></div>
      <div className="grid gap-3 sm:grid-cols-3"><Metric title="Income" value={yearIncome ? money(yearIncome.total) : "Loading…"} /><Metric title="Expenses" value={yearExpense ? money(yearExpense.total) : "Loading…"} /><Metric title="Net cash flow" value={yearIncome && yearExpense ? money(yearIncome.total - yearExpense.total) : "Loading…"} positive={yearIncome && yearExpense ? yearIncome.total >= yearExpense.total : undefined} /></div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Monthly cash flow" description="Income less expenses in each month"><div className="space-y-2">{annualMonths.map((item, index) => <div key={item.label} className="grid grid-cols-[32px_1fr_auto] items-center gap-3 text-xs"><span className="text-muted">{item.label}</span><div className="h-3 overflow-hidden rounded bg-neutral-800"><div className={`h-full rounded ${item.net >= 0 ? "bg-emerald-400/80" : "bg-rose-400/80"}`} style={{ width: `${item.future ? 0 : Math.max(2, Math.abs(item.net) / maximumAnnual * 100)}%` }} /></div><Link href={linkToTransactions(`${year}-${String(index + 1).padStart(2, "0")}-01`, item.future ? today : endOfMonth(`${year}-${String(index + 1).padStart(2, "0")}`))} className="w-24 text-right tabular-nums text-neutral-200">{item.future ? "—" : money(item.net)}</Link></div>)}</div></Panel>
        <Panel title="Top spending categories" description={`${year} expenses, highest first`}>{annualCategories.length ? <div className="divide-y divide-border">{annualCategories.map(([category, amount]) => <Link key={category} href={linkToTransactions(yearStart, yearEnd, displayCategory(category))} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="text-neutral-200">{displayCategory(category)}</span><span className="tabular-nums text-neutral-100">{money(amount)} <span className="text-muted">{yearExpense?.total ? `${Math.round(amount / yearExpense.total * 100)}%` : ""}</span></span></Link>)}</div> : <p className="text-sm text-muted">No expenses recorded in this period.</p>}</Panel>
      </div>
      <Panel title="Biggest category changes" description="Compared with the same dates last year">
        {annualChanges.length ? <div className="divide-y divide-border">{annualChanges.map((item) => <Link key={item.category} href={linkToTransactions(yearStart, yearEnd, displayCategory(item.category))} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="text-neutral-200">{displayCategory(item.category)}</span><span className="text-neutral-100">{item.delta > 0 ? "+" : "−"}{money(Math.abs(item.delta))} <span className="text-muted">{item.previous > 0 ? "(" + (item.delta > 0 ? "+" : "") + Math.round(item.delta / item.previous * 100) + "%)" : "(New)"}</span></span></Link>)}</div> : <p className="text-sm text-muted">Not enough history to compare yet.</p>}
      </Panel>
      <Panel title="Recurring commitments" description="Expected monthly recurring fees, separate from recorded spending"><p className="text-2xl font-semibold text-neutral-100">{money(monthlyFeeTotal)}<span className="ml-1 text-sm font-normal text-muted">per month</span></p><p className="mt-2 text-sm text-muted">About {money(monthlyFeeTotal * 12)} across 12 months if the active fees continue.</p></Panel>
      {(yearIncome?.missing || yearExpense?.missing) ? <p className="text-xs text-muted">Some transactions were excluded because their exchange rates are unavailable. Totals use current exchange rates.</p> : null}
    </div> : null}

    {view === "projection" ? <div className="space-y-5">
      <div className="max-w-2xl"><h2 className="text-xl font-semibold text-neutral-100">A steady pace, projected forward</h2><p className="mt-1 text-sm text-muted">Change the monthly contribution to explore a range. This estimate does not include investment returns.</p></div>
      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <Panel title="Your assumptions" description="Based on current account balances and recent cash flow">
          <div className="space-y-4">
            <label className="block text-sm text-neutral-200">Savings account<select value={selectedAccount} onChange={(event) => setSelectedAccount(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3">{accounts?.filter((account) => account.data.type === "savings" || account.data.type === "emergency").map((account) => <option key={account.id} value={account.id}>{account.data.name} · {account.data.currency}</option>)}{accounts?.some((account) => account.id === selectedAccount) && !accounts.some((account) => account.id === selectedAccount && (account.data.type === "savings" || account.data.type === "emergency")) ? <option value={selectedAccount}>{projectionAccount?.data.name}</option> : null}</select></label>
            <label className="block text-sm text-neutral-200">Savings target ({currency})<input type="number" min="0" step="100" value={target} onChange={(event) => setTarget(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3" /></label>
            <label className="block text-sm text-neutral-200">Monthly contribution ({currency})<input type="number" step="100" value={contribution} onChange={(event) => setContribution(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-800 px-3" /><span className="mt-1 block text-xs text-muted">Starts from your average net cash flow across the last three completed months.</span></label>
            <p className="flex items-start gap-2 text-xs text-muted"><CircleHelp className="mt-0.5 h-4 w-4 shrink-0" />Upcoming fees are shown in Monthly Insights and are not automatically deducted from this editable contribution.</p>
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Projected savings balance" description={projectionAccount ? `Starting balance: ${money(startBalance ?? 0)} · ${projectionAccount.data.name}` : "Add a savings account to see a projection"}>
            {[3, 6, 12].map((months) => <div key={months} className="grid grid-cols-[55px_1fr_auto] items-center gap-3 border-b border-border py-3 last:border-0"><span className="text-sm text-muted">{months} months</span><div className="h-2 overflow-hidden rounded bg-neutral-800"><div className="h-full rounded bg-accent" style={{ width: `${Math.min(100, Math.max(0, projected(months, 1) / Math.max(targetAmount, startBalance ?? 1, 1) * 100))}%` }} /></div><span className="text-right text-sm font-semibold tabular-nums text-neutral-100">{startBalance === null ? "—" : money(projected(months, 1))}</span></div>)}
            {startBalance !== null ? <p className="mt-3 text-sm text-neutral-200">{monthsToGoal === null ? "At this contribution, the target is not reached in the projection." : monthsToGoal === 0 ? "You have reached this target." : `Estimated to reach target in about ${monthsToGoal} months.`}</p> : null}
          </Panel>
          <Panel title="Contribution range" description="A simple range around your monthly assumption"><div className="grid grid-cols-3 gap-3">{[0.8, 1, 1.2].map((factor) => <div key={factor} className="rounded-lg bg-neutral-800/70 p-3"><p className="text-xs text-muted">{Math.round(factor * 100)}% pace</p><p className="mt-1 text-lg font-semibold text-neutral-100">{startBalance === null ? "—" : money(projected(12, factor))}</p><p className="mt-1 text-xs text-muted">in 12 months</p></div>)}</div></Panel>
        </div>
      </div>
      <p className="text-xs text-muted">Planning estimate only. It assumes the chosen contribution stays constant, with no interest, investment returns, inflation, or unlogged spending. Actual savings growth is not inferred from cash flow.</p>
      {rateError ? <p className="text-xs text-muted">Account balances use current exchange rates when converted to {currency}.</p> : null}
    </div> : null}
  </div>;
}
