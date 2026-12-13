"use client";

import {
  addDoc,
  deleteField,
  deleteDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { CalendarClock, Pencil, Plus, Power, Trash2, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";

import {
  recurringFeePath,
  recurringFeesPath,
} from "@/lib/db/paths";
import type {
  Profile,
  RecurringFeeCadence,
  RecurringFeeDoc,
} from "@/lib/db/types";
import {
  displayCategory,
  listExpenseCategories,
} from "@/lib/money/categories";

type RecurringRow = { id: string; data: RecurringFeeDoc };

export interface RecurringSummary {
  monthlyCommitted: number;
  activeCount: number;
  dueSoonCount: number;
}

interface Props {
  uid: string;
  profile: Profile | null;
  currency: string;
  today: string;
  variant?: "manage" | "overview";
  framed?: boolean;
  onSummaryChange?: (summary: RecurringSummary) => void;
}

import { formatMinorMoney } from "@/lib/money/currency";

function formatMoney(minor: number, currency: string): string {
  return formatMinorMoney(minor, currency || "PHP");
}

function daysUntil(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return Number.POSITIVE_INFINITY;
  return Math.round((to - from) / 86_400_000);
}

function clampBillingDay(value: number): number {
  return Math.min(31, Math.max(1, Math.round(value)));
}

function nextMonthlyDue(today: string, billingDay: number): string {
  const day = clampBillingDay(billingDay);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const current = new Date(Date.UTC(year, month - 1, day));
  if (current.toISOString().slice(0, 10) >= today) {
    return current.toISOString().slice(0, 10);
  }
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

function getNextDue(fee: RecurringFeeDoc, today: string): string | null {
  if (fee.kind === "pay_later") return fee.nextDueDate ?? null;
  if (fee.nextDueDate) return fee.nextDueDate;
  if (fee.cadence === "monthly") {
    return nextMonthlyDue(today, fee.billingDay ?? 1);
  }
  if (fee.cadence === "yearly" && fee.billingMonthDay) {
    const year = Number(today.slice(0, 4));
    const candidate = `${year}-${fee.billingMonthDay}`;
    return candidate >= today ? candidate : `${year + 1}-${fee.billingMonthDay}`;
  }
  return null;
}

function monthlyEquivalent(fee: RecurringFeeDoc): number {
  if (!fee.active || fee.kind === "pay_later") return 0;
  if (fee.cadence === "weekly") return Math.round((fee.amountMinor * 52) / 12);
  if (fee.cadence === "yearly") return Math.round(fee.amountMinor / 12);
  return fee.amountMinor;
}

export default function RecurringFeesSection({
  uid,
  profile,
  currency,
  today,
  variant = "manage",
  framed = true,
  onSummaryChange,
}: Props) {
  const [rows, setRows] = useState<RecurringRow[] | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("subscriptions");
  const [feeKind, setFeeKind] = useState<"recurring" | "pay_later">("recurring");
  const [dueDate, setDueDate] = useState(today);
  const [cadence, setCadence] = useState<RecurringFeeCadence>("monthly");
  const [billingDay, setBillingDay] = useState("1");
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const canManage = variant === "manage";

  const categoryOptions = useMemo(
    () => listExpenseCategories(profile),
    [profile],
  );

  useEffect(() => {
    setRows(null);
    setLoadError(null);
    const q = query(recurringFeesPath(uid), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRows(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
        setLoadError(null);
        setError(null);
      },
      (err) => {
        setLoadError(err.message);
      },
    );
    return () => unsub();
  }, [uid]);

  const summary = useMemo<RecurringSummary>(() => {
    let monthlyCommitted = 0;
    let activeCount = 0;
    let dueSoonCount = 0;
    for (const row of rows ?? []) {
      if (!row.data.active) continue;
      activeCount += 1;
      monthlyCommitted += monthlyEquivalent(row.data);
      const due = getNextDue(row.data, today);
      if (due) {
        const days = daysUntil(today, due);
        if (days >= 0 && days <= 10) dueSoonCount += 1;
      }
    }
    return { monthlyCommitted, activeCount, dueSoonCount };
  }, [rows, today]);

  useEffect(() => {
    onSummaryChange?.(summary);
  }, [onSummaryChange, summary]);

  const activeRows = useMemo(
    () =>
      [...(rows ?? [])].sort((a, b) => {
        if (a.data.active !== b.data.active) return a.data.active ? -1 : 1;
        const aDue = getNextDue(a.data, today) ?? "9999-99-99";
        const bDue = getNextDue(b.data, today) ?? "9999-99-99";
        return aDue.localeCompare(bDue);
      }),
    [rows, today],
  );
  const editingCurrency = editingId
    ? rows?.find((row) => row.id === editingId)?.data.currency || currency
    : currency;

  const resetForm = useCallback(() => {
    setEditingId(null);
    setName("");
    setAmount("");
    setCategory("subscriptions");
    setFeeKind("recurring");
    setDueDate(today);
    setCadence("monthly");
    setBillingDay("1");
    setError(null);
    setFormOpen(false);
  }, [today]);

  const startEdit = useCallback((row: RecurringRow) => {
    setEditingId(row.id);
    setName(row.data.name);
    setAmount(String(row.data.amountMinor / 100));
    setCategory(row.data.category || "other");
    setFeeKind(row.data.kind === "pay_later" ? "pay_later" : "recurring");
    setDueDate(row.data.nextDueDate ?? today);
    setCadence(row.data.cadence ?? "monthly");
    setBillingDay(String(row.data.billingDay ?? 1));
    setError(null);
    setFormOpen(true);
    window.requestAnimationFrame(() => document.getElementById("recurring-fee-form")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [today]);

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (saving) return;
      const value = parseFloat(amount);
      const title = name.trim();
      if (!title || !Number.isFinite(value) || value <= 0 || (feeKind === "pay_later" && !dueDate)) return;
      setSaving(true);
      setError(null);
      try {
        const existing = editingId ? rows?.find((row) => row.id === editingId)?.data : null;
        if (editingId && !existing) throw new Error("This fee could not be found. Refresh and try again.");
        const scheduleChanged = existing && feeKind === "recurring" && (
          existing.kind === "pay_later" ||
          existing.cadence !== cadence ||
          (existing.billingDay ?? 1) !== clampBillingDay(Number(billingDay) || 1)
        );
        const fields = {
          name: title,
          kind: feeKind,
          amountMinor: Math.round(value * 100),
          currency: existing?.currency || currency,
          category: feeKind === "pay_later" ? "other" : category,
          cadence: feeKind === "recurring" ? cadence : deleteField(),
          billingDay: feeKind === "recurring" ? clampBillingDay(Number(billingDay) || 1) : deleteField(),
          billingMonthDay: feeKind === "recurring" && !scheduleChanged && existing?.billingMonthDay
            ? existing.billingMonthDay
            : deleteField(),
          nextDueDate: feeKind === "pay_later"
            ? dueDate
            : !scheduleChanged && existing?.nextDueDate
              ? existing.nextDueDate
              : deleteField(),
          updatedAt: serverTimestamp(),
        };
        if (editingId) {
          await updateDoc(recurringFeePath(uid, editingId), fields);
        } else {
          await addDoc(recurringFeesPath(uid), {
            name: title,
            kind: feeKind,
            amountMinor: fields.amountMinor,
            currency,
            category: fields.category,
            ...(feeKind === "recurring"
              ? { cadence, billingDay: fields.billingDay }
              : { nextDueDate: dueDate }),
            active: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          } as unknown as RecurringFeeDoc);
        }
        resetForm();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save fee");
      } finally {
        setSaving(false);
      }
    },
    [amount, billingDay, cadence, category, currency, dueDate, editingId, feeKind, name, resetForm, rows, saving, uid],
  );

  const toggleActive = useCallback(
    async (row: RecurringRow) => {
      try {
        await updateDoc(recurringFeePath(uid, row.id), {
          active: !row.data.active,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update fee");
      }
    },
    [uid],
  );

  const remove = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(recurringFeePath(uid, id));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete fee");
      }
    },
    [uid],
  );

  const shellClass = framed
    ? "rounded-xl border border-border bg-neutral-900/40 p-4"
    : "space-y-0";

  return (
    <section className={shellClass}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-neutral-100">
            Upcoming Fees
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {summary.activeCount} active · {formatMoney(summary.monthlyCommitted, currency)} recurring monthly
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {summary.dueSoonCount > 0 ? (
            <span className="shrink-0 rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[11px] font-medium text-amber-300">
              {summary.dueSoonCount} due soon
            </span>
          ) : null}
          {canManage ? (
            <button
              type="button"
              onClick={() => formOpen ? resetForm() : setFormOpen(true)}
              aria-expanded={formOpen}
              aria-controls="recurring-fee-form"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-xs font-semibold text-neutral-200 transition-colors hover:border-neutral-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {formOpen ? (
                <X aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Plus aria-hidden="true" className="h-4 w-4" />
              )}
              {formOpen ? "Close form" : "Add fee"}
            </button>
          ) : null}
        </div>
      </div>

      {canManage ? (
        <form
          id="recurring-fee-form"
          hidden={!formOpen}
          onSubmit={handleSubmit}
          className="mt-4 space-y-4 border-t border-border/60 pt-4"
        >
          {editingId ? <h3 className="text-sm font-semibold text-neutral-100">Edit fee</h3> : null}
          <div>
            <label htmlFor="fee-kind" className="text-xs font-medium text-neutral-300">Fee type</label>
            <select
              id="fee-kind"
              value={feeKind}
              onChange={(e) => setFeeKind(e.target.value as "recurring" | "pay_later")}
              className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
            >
              <option value="recurring">Recurring</option>
              <option value="pay_later">Credit / Pay Later</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1.4fr_0.8fr]">
            <div>
              <label htmlFor="recurring-fee-name" className="text-xs font-medium text-neutral-300">
                Name
              </label>
              <input
                id="recurring-fee-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Spotify"
                maxLength={200}
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="recurring-fee-amount" className="text-xs font-medium text-neutral-300">
                Amount ({editingCurrency})
              </label>
              <input
                id="recurring-fee-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>
          </div>
          {feeKind === "pay_later" ? (
            <div>
              <label htmlFor="pay-later-due-date" className="text-xs font-medium text-neutral-300">Payment due date</label>
              <input
                id="pay-later-due-date"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
              />
              <p className="mt-1 text-xs text-muted">A reminder only. Adding it does not log an expense or repayment.</p>
            </div>
          ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="recurring-fee-category" className="text-xs font-medium text-neutral-300">
                Category
              </label>
              <select
                id="recurring-fee-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
              >
                {categoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
                {category && !categoryOptions.some((option) => option.id === category) ? (
                  <option value={category}>{displayCategory(category)} (existing)</option>
                ) : null}
              </select>
            </div>
            <div>
              <label htmlFor="recurring-fee-cadence" className="text-xs font-medium text-neutral-300">
                Cadence
              </label>
              <select
                id="recurring-fee-cadence"
                value={cadence}
                onChange={(e) =>
                  setCadence(e.target.value as RecurringFeeCadence)
                }
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label htmlFor="recurring-fee-billing-day" className="text-xs font-medium text-neutral-300">
                Billing day
              </label>
              <input
                id="recurring-fee-billing-day"
                type="number"
                min="1"
                max="31"
                value={billingDay}
                onChange={(e) => setBillingDay(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
              />
            </div>
          </div>
          )}
          <div className="flex flex-col-reverse gap-2 border-t border-border/60 pt-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={resetForm}
              className="h-10 w-full rounded-md border border-border px-4 text-sm font-medium text-neutral-200 transition-colors hover:border-neutral-600 sm:w-auto"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim() || !amount}
              className="h-10 w-full rounded-md bg-accent px-4 text-sm font-semibold text-accent-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {saving ? "Saving…" : editingId ? "Save changes" : "Add fee"}
            </button>
          </div>
        </form>
      ) : null}

      {error ? (
        <div className="mt-3 rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-300">
          {error}
        </div>
      ) : null}

      <ul className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border">
        {loadError ? (
          <li role="alert" className="px-3 py-3 text-sm text-red-300">
            Could not load upcoming fees: {loadError}
          </li>
        ) : rows === null ? (
          <li className="px-3 py-3 text-sm text-muted">Loading fees…</li>
        ) : activeRows.length === 0 ? (
          <li className="px-3 py-4 text-sm text-muted">
            No upcoming fees yet. Add a recurring fee or a Credit / Pay Later payment.
          </li>
        ) : (
          activeRows.map((row) => {
            const due = getNextDue(row.data, today);
            const dueIn = due ? daysUntil(today, due) : null;
            return (
              <li
                key={row.id}
                className="px-3 py-3 sm:flex sm:items-center sm:gap-3"
              >
                <div className="flex min-w-0 items-start gap-3 sm:flex-1 sm:items-center">
                <CalendarClock
                  aria-hidden
                  className={
                    row.data.active
                      ? "mt-0.5 h-4 w-4 shrink-0 text-accent sm:mt-0"
                      : "mt-0.5 h-4 w-4 shrink-0 text-muted sm:mt-0"
                  }
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="min-w-0 break-words text-sm font-medium text-neutral-100">
                      {row.data.name}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted">
                      {row.data.kind === "pay_later" ? "Credit / Pay Later" : "Recurring"}
                    </span>
                    {!row.data.active ? (
                      <span className="text-[11px] text-muted">{row.data.kind === "pay_later" ? "dismissed" : "paused"}</span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {row.data.kind === "pay_later" ? "Payment" : `${displayCategory(row.data.category)} · ${row.data.cadence}`}
                    {due && row.data.active
                      ? ` · ${dueIn === 0 ? "due today" : dueIn !== null && dueIn < 0 ? `${Math.abs(dueIn)}d overdue` : `due in ${dueIn}d`}`
                      : ""}
                  </div>
                </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:mt-0 sm:shrink-0 sm:flex-nowrap sm:gap-3">
                <div className="shrink-0 text-left sm:text-right">
                  <div className="text-sm font-semibold tabular-nums text-neutral-100">
                    {formatMoney(row.data.amountMinor, row.data.currency)}
                  </div>
                  {row.data.kind !== "pay_later" && row.data.cadence !== "monthly" ? (
                    <div className="text-[11px] text-muted">
                      {formatMoney(monthlyEquivalent(row.data), currency)}/mo
                    </div>
                  ) : null}
                </div>
                {canManage ? (
                  <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:ml-0">
                    <button
                      type="button"
                      onClick={() => startEdit(row)}
                      aria-label={`Edit ${row.data.name} fee`}
                      className="flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-neutral-800 hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8 sm:w-8"
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(row)}
                      aria-label={row.data.kind === "pay_later" ? (row.data.active ? "Dismiss payment reminder" : "Reopen payment reminder") : (row.data.active ? "Pause fee" : "Resume fee")}
                      className="flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-neutral-800 hover:text-neutral-100 sm:h-8 sm:w-8"
                    >
                      <Power className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(row.id)}
                      aria-label="Delete recurring fee"
                      className="flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-red-500/10 hover:text-red-300 sm:h-8 sm:w-8"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : null}
                </div>
              </li>
            );
          })
        )}
      </ul>
    </section>
  );
}
