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
import { Pause, Pencil, Play, Trash2 } from "lucide-react";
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
import { InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { SelectField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import RowMenu from "@/components/ui/RowMenu";
import {
  displayCategory,
  listExpenseCategories,
} from "@/lib/money/categories";
import { formatMinorMoney } from "@/lib/money/currency";
import { lateLabel, monthDay } from "@/lib/today/dates";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

type RecurringRow = { id: string; data: RecurringFeeDoc };

interface Props {
  uid: string;
  profile: Profile | null;
  currency: string;
  today: string;
  hideAmounts?: boolean;
  /** Off where the section already sits inside a card, as in Settings. */
  framed?: boolean;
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
  hideAmounts = false,
  framed = true,
}: Props) {
  const money = (minor: number, code: string) =>
    formatMinorMoney(minor, code || "PHP", hideAmounts);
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
  const [deleting, setDeleting] = useState<RecurringRow | null>(null);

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

  const summary = useMemo(() => {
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

  const summaryText = [
    `${summary.activeCount} active`,
    summary.monthlyCommitted > 0 ? `${money(summary.monthlyCommitted, currency)} a month` : null,
    summary.dueSoonCount > 0 ? `${summary.dueSoonCount} due soon` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      aria-labelledby="fees-heading"
      className={framed ? "min-w-0 rounded-2xl bg-[#18181a] p-4 sm:p-6" : undefined}
    >
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 id="fees-heading" className="text-base font-semibold text-white">
          Upcoming fees
        </h2>
        <button type="button" onClick={() => setFormOpen(true)} className={CARD_BUTTON_CLASS}>
          Add fee
        </button>
      </div>

      {formOpen ? null : <InlineError>{error}</InlineError>}

      {loadError ? (
        <InlineError>Couldn&apos;t load your fees. Reload the page to try again.</InlineError>
      ) : rows === null ? (
        <p className="mt-2 text-sm text-neutral-400">Loading fees...</p>
      ) : activeRows.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-400">
          Add rent, subscriptions or a pay later payment to see what is due next.
        </p>
      ) : (
        <>
          <p className="text-sm tabular-nums text-neutral-400">{summaryText}</p>
          <ul className="mt-2 divide-y divide-white/10">
            {activeRows.map((row) => {
              const { name, kind, active, cadence, amountMinor } = row.data;
              const isPayLater = kind === "pay_later";
              const due = getNextDue(row.data, today);
              const dueIn = due ? daysUntil(today, due) : null;
              const isLate = active && dueIn !== null && dueIn < 0;
              const status = !active
                ? isPayLater
                  ? "Dismissed"
                  : "Paused"
                : !due
                  ? null
                  : isLate
                    ? lateLabel(due, today)
                    : dueIn === 0
                      ? "Due today"
                      : `Due ${monthDay(due)}`;
              const details = [
                isPayLater ? "Pay later" : `${displayCategory(row.data.category)}, ${cadence}`,
                active && !isPayLater && cadence !== "monthly"
                  ? `${money(monthlyEquivalent(row.data), currency)} a month`
                  : null,
              ].filter(Boolean);
              return (
                <li key={row.id} className="flex items-center gap-1 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p
                      className={`line-clamp-2 break-words ${active ? "text-neutral-100" : "text-neutral-400"}`}
                    >
                      {name}
                    </p>
                    {status ? (
                      <p className={isLate ? "text-rose-300" : "text-neutral-400"}>{status}</p>
                    ) : null}
                    <p className="break-words tabular-nums text-neutral-400">
                      {details.join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 pl-2 tabular-nums text-neutral-100">
                    {money(amountMinor, row.data.currency)}
                  </span>
                  <div className="-mr-2">
                    <RowMenu
                      name={name}
                      actions={[
                        {
                          label: "Edit",
                          Icon: Pencil,
                          onSelect: () => startEdit(row),
                          opensDialog: true,
                        },
                        {
                          label: isPayLater
                            ? active
                              ? "Dismiss reminder"
                              : "Reopen reminder"
                            : active
                              ? "Pause"
                              : "Resume",
                          Icon: active ? Pause : Play,
                          onSelect: () => void toggleActive(row),
                        },
                        {
                          label: "Delete",
                          Icon: Trash2,
                          onSelect: () => setDeleting(row),
                          danger: true,
                          opensDialog: true,
                        },
                      ]}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <PageDialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) resetForm();
        }}
        title={editingId ? "Edit fee" : "Add fee"}
        description="A reminder only. It never logs an expense for you."
      >
        <form
          id="recurring-fee-form"
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <PageDialogBody>
            <div className="space-y-4 pt-1">
              <SelectField
                id="fee-kind"
                label="Fee type"
                value={feeKind}
                onChange={(e) => setFeeKind(e.target.value as "recurring" | "pay_later")}
              >
                <option value="recurring">Recurring</option>
                <option value="pay_later">Credit / Pay Later</option>
              </SelectField>
              <TextField
                id="recurring-fee-name"
                label="Name"
                required
                maxLength={200}
                placeholder="e.g. Spotify"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <TextField
                id="recurring-fee-amount"
                label="Amount"
                unit={editingCurrency}
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                className="tabular-nums"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              {feeKind === "pay_later" ? (
                <TextField
                  id="pay-later-due-date"
                  label="Payment due date"
                  type="date"
                  required
                  className="cashflow-date-input [color-scheme:dark]"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              ) : (
                <>
                  <SelectField
                    id="recurring-fee-category"
                    label="Category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {categoryOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                    {category && !categoryOptions.some((option) => option.id === category) ? (
                      <option value={category}>{displayCategory(category)} (existing)</option>
                    ) : null}
                  </SelectField>
                  <div className="grid grid-cols-2 gap-3">
                    <SelectField
                      id="recurring-fee-cadence"
                      label="How often"
                      value={cadence}
                      onChange={(e) => setCadence(e.target.value as RecurringFeeCadence)}
                    >
                      <option value="monthly">Monthly</option>
                      <option value="weekly">Weekly</option>
                      <option value="yearly">Yearly</option>
                    </SelectField>
                    <TextField
                      id="recurring-fee-billing-day"
                      label="Billing day"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="31"
                      className="tabular-nums"
                      value={billingDay}
                      onChange={(e) => setBillingDay(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          </PageDialogBody>
          <PageDialogFooter>
            <button
              type="submit"
              disabled={saving || !name.trim() || !amount}
              className={`${SUBMIT_BUTTON_CLASS} w-full`}
            >
              {saving ? "Saving..." : editingId ? "Save changes" : "Add fee"}
            </button>
            <InlineError>{error}</InlineError>
          </PageDialogFooter>
        </form>
      </PageDialog>

      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Delete "${deleting?.data.name ?? ""}"?`}
        description="You won't be reminded of it any more. Expenses you already logged stay."
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleting) void remove(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </section>
  );
}
