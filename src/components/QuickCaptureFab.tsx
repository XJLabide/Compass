"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  addDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import {
  CheckSquare,
  Droplet,
  Plus,
  Scale,
  Smile,
  Wallet,
  X,
} from "lucide-react";
import { usePathname } from "next/navigation";

import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { useBodyScrollLock } from "@/lib/ui/useBodyScrollLock";
import {
  accountsPath,
  dailyPath,
  expensesPath,
  todosPath,
} from "@/lib/db/paths";
import type {
  AccountBalanceDoc,
  DailyDoc,
  ExpenseDoc,
  Profile,
  TodoDoc,
} from "@/lib/db/types";
import { lbToKg } from "@/lib/workout/units";
import { listExpenseCategories } from "@/lib/money/categories";
import {
  convertMinorAmount,
  stageAccountBalanceChange,
} from "@/lib/money/accountBalanceLedger";
import { ensureDefaultCashWallet } from "@/lib/money/defaultCashWallet";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";

/**
 * Quick-capture floating action button. Available app-wide; opens a small
 * sheet that lets the user log one of: weight, mood, water, expense, todo
 * without leaving the current page.
 *
 * Positioning:
 *   - Mobile: bottom-right, just above the bottom tab bar and iOS home inset
 *   - Desktop (md+): bottom-right of the viewport, larger inset
 */
type CaptureKind = "weight" | "mood" | "water" | "expense" | "todo" | null;

const MOOD_LABELS: Record<number, string> = {
  1: "😞 Bad",
  2: "😕 Meh",
  3: "😐 Okay",
  4: "🙂 Good",
  5: "😄 Great",
};

type ExpenseAccountRow = { id: string; data: AccountBalanceDoc };

export default function QuickCaptureFab() {
  const pathname = usePathname();
  const { uid, profile, effectiveProfile } = useUserData();
  const {
    activeDate: today,
    hasActiveDay,
    isCarriedOver,
    startDay,
    saving: daySaving,
    error: dayError,
  } = useActiveDay();

  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CaptureKind>(null);

  const close = useCallback(() => {
    setOpen(false);
    setKind(null);
  }, []);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  useBodyScrollLock(open);

  // These pages have their own bottom actions that the button would cover.
  if (!uid || pathname === "/money" || pathname === "/check-in") return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Quick capture"
        className="ui-pressable fixed bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] right-3 z-30 flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-panel text-accent shadow-md shadow-black/30 hover:border-accent/50 hover:bg-neutral-900 active:bg-neutral-800 md:bottom-6 md:right-6"
      >
        <Plus className="h-5 w-5" />
      </button>

      {open ? (
        <div
          className="ui-modal-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center"
          onClick={close}
        >
          <div
            className="ui-bottom-sheet w-full max-w-md rounded-t-lg border border-border bg-panel p-3 pb-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] shadow-lg md:rounded-lg md:p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-2">
              <div>
                <span className="text-sm font-semibold text-neutral-200">
                  {kind ? `Log ${kind}` : "Quick capture"}
                </span>
                <p className="text-[11px] text-muted">
                  {hasActiveDay
                    ? isCarriedOver
                      ? `Still logging ${today}`
                      : `Logging ${today}`
                    : "Start your day before logging"}
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="ui-icon-pressable rounded-md p-1.5 text-muted hover:bg-neutral-800 hover:text-neutral-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3">
              {!hasActiveDay ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted">
                    Start your day first so quick captures attach to the right date.
                  </p>
                  {dayError ? <ErrMsg msg={dayError} /> : null}
                  <button
                    type="button"
                    onClick={() => void startDay()}
                    disabled={daySaving}
                    className="ui-pressable h-11 w-full rounded-md bg-accent text-sm font-semibold text-neutral-900 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {daySaving ? "Starting..." : "Start My Day"}
                  </button>
                </div>
              ) : kind === null ? (
                <KindGrid onPick={setKind} />
              ) : kind === "weight" ? (
                <WeightForm
                  uid={uid}
                  today={today}
                  unitImperial={effectiveProfile?.unitSystem !== "metric"}
                  onDone={close}
                />
              ) : kind === "mood" ? (
                <MoodForm uid={uid} today={today} onDone={close} />
              ) : kind === "water" ? (
                <WaterForm uid={uid} today={today} onDone={close} />
              ) : kind === "expense" ? (
                <ExpenseForm
                  uid={uid}
                  today={today}
                  currency={effectiveProfile?.currency ?? "USD"}
                  profile={profile}
                  onDone={close}
                />
              ) : kind === "todo" ? (
                <TodoForm uid={uid} onDone={close} />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function KindGrid({ onPick }: { onPick: (k: CaptureKind) => void }) {
  const items: {
    kind: NonNullable<CaptureKind>;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    color: string;
  }[] = [
    { kind: "weight", label: "Weight", Icon: Scale, color: "text-cyan-300" },
    { kind: "mood", label: "Mood", Icon: Smile, color: "text-amber-300" },
    { kind: "water", label: "Water", Icon: Droplet, color: "text-sky-300" },
    { kind: "expense", label: "Expense", Icon: Wallet, color: "text-red-300" },
    { kind: "todo", label: "Todo", Icon: CheckSquare, color: "text-emerald-300" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map(({ kind, label, Icon, color }) => (
        <button
          key={kind}
          type="button"
          onClick={() => onPick(kind)}
          className="ui-pressable flex flex-col items-center gap-1.5 rounded-lg border border-border bg-neutral-900/60 px-3 py-4 text-xs font-medium text-neutral-100 hover:bg-neutral-800/60"
        >
          <Icon className={`h-5 w-5 ${color}`} />
          {label}
        </button>
      ))}
    </div>
  );
}

function WeightForm({
  uid,
  today,
  unitImperial,
  onDone,
}: {
  uid: string;
  today: string;
  unitImperial: boolean;
  onDone: () => void;
}) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = parseFloat(value);
    if (!Number.isFinite(v) || v <= 0) return;
    setSaving(true);
    try {
      const kg = unitImperial ? lbToKg(v) : v;
      await setDoc(
        dailyPath(uid, today),
        {
          localDate: today,
          bodyweightKg: Math.round(kg * 1000) / 1000,
          updatedAt: serverTimestamp(),
        } as unknown as DailyDoc,
        { merge: true },
      );
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save");
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <NumberField
        label={`Weight (${unitImperial ? "lb" : "kg"})`}
        value={value}
        onChange={setValue}
        step={unitImperial ? 0.5 : 0.1}
        autoFocus
      />
      {err ? <ErrMsg msg={err} /> : null}
      <SubmitBtn label={saving ? "Saving…" : "Save weight"} disabled={saving || !value} />
    </form>
  );
}

function MoodForm({
  uid,
  today,
  onDone,
}: {
  uid: string;
  today: string;
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pick = async (mood: number) => {
    setSaving(true);
    try {
      await setDoc(
        dailyPath(uid, today),
        {
          localDate: today,
          mood,
          updatedAt: serverTimestamp(),
        } as unknown as DailyDoc,
        { merge: true },
      );
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save");
      setSaving(false);
    }
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => pick(n)}
            disabled={saving}
            className="ui-pressable flex h-16 flex-col items-center justify-center rounded-lg border border-border bg-neutral-900/60 text-xs font-medium text-neutral-100 hover:bg-neutral-800/60 disabled:opacity-50"
          >
            <span className="text-lg">{MOOD_LABELS[n].split(" ")[0]}</span>
            <span className="text-[10px] text-muted">
              {MOOD_LABELS[n].split(" ")[1]}
            </span>
          </button>
        ))}
      </div>
      {err ? <ErrMsg msg={err} /> : null}
    </div>
  );
}

function WaterForm({
  uid,
  today,
  onDone,
}: {
  uid: string;
  today: string;
  onDone: () => void;
}) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = parseFloat(value);
    if (!Number.isFinite(v) || v <= 0) return;
    setSaving(true);
    try {
      await setDoc(
        dailyPath(uid, today),
        {
          localDate: today,
          waterMl: Math.round(v),
          updatedAt: serverTimestamp(),
        } as unknown as DailyDoc,
        { merge: true },
      );
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save");
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <NumberField
        label="Water (ml)"
        value={value}
        onChange={setValue}
        step={100}
        autoFocus
      />
      <div className="flex flex-wrap gap-1.5">
        {[250, 500, 750, 1000].map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => setValue(String(preset))}
            className="ui-pressable rounded-md border border-border bg-neutral-900 px-2 py-1 text-[10px] text-muted hover:text-neutral-200"
          >
            +{preset}ml
          </button>
        ))}
      </div>
      {err ? <ErrMsg msg={err} /> : null}
      <SubmitBtn label={saving ? "Saving…" : "Save water"} disabled={saving || !value} />
    </form>
  );
}

function ExpenseForm({
  uid,
  today,
  currency,
  profile,
  onDone,
}: {
  uid: string;
  today: string;
  currency: string;
  profile: Profile | null;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<string>("food");
  const [accounts, setAccounts] = useState<ExpenseAccountRow[] | null>(null);
  const [accountId, setAccountId] = useState("");
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const categoryOptions = listExpenseCategories(profile);

  useEffect(() => {
    setAccounts(null);
    setAccountsError(null);
    let active = true;
    void ensureDefaultCashWallet(uid, currency)
      .then((id) => {
        if (active && id) setAccountId((current) => current || id);
      })
      .catch(() => {});
    const unsubscribe = onSnapshot(
      accountsPath(uid),
      (snapshot) => {
        const rows = snapshot.docs.flatMap((account) => {
            const data = account.data();
            return isLegacySeededAccount(data)
              ? []
              : [{ id: account.id, data }];
          });
        rows.sort(
          (left, right) =>
            Number(Boolean(right.data.isDefaultCashWallet)) -
            Number(Boolean(left.data.isDefaultCashWallet)),
        );
        setAccounts(rows);
        const defaultCash = rows.find((account) => account.data.isDefaultCashWallet);
        if (defaultCash) setAccountId((current) => current || defaultCash.id);
        setAccountsError(null);
      },
      (error) => {
        setAccounts([]);
        setAccountsError(error.message);
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid, currency]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = parseFloat(amount);
    if (!Number.isFinite(v) || v <= 0) {
      setErr("Please enter a valid positive amount.");
      return;
    }
    if (!accounts || accountsError) {
      setErr("Accounts are still loading. Try again in a moment.");
      return;
    }
    const selectedAccount = accounts.find((account) => account.id === accountId);
    if (!selectedAccount) {
      setErr("Choose the account or cash balance for this expense.");
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const amountMinor = Math.round(v * 100);
      const accountCurrency = selectedAccount.data.currency || currency;
      const accountAmountMinor = await convertMinorAmount(
        amountMinor,
        currency,
        accountCurrency,
      );
      const payload = {
        amountMinor,
        currency,
        kind: "expense",
        category,
        localDate: today,
        accountId: selectedAccount.id,
        accountName: selectedAccount.data.name,
        accountBalanceDeltaMinor: -accountAmountMinor,
        accountBalanceCurrency: accountCurrency,
        date: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } as unknown as ExpenseDoc;
      const expenseCollection = expensesPath(uid);
      const batch = writeBatch(expenseCollection.firestore);
      stageAccountBalanceChange(
        batch,
        uid,
        null,
        payload,
        new Set(accounts.map((account) => account.id)),
        expenseCollection.firestore,
      );
      batch.set(doc(expenseCollection), payload);
      await batch.commit();
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save");
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="block text-[10px] uppercase tracking-wide text-muted">Paid from account / cash</span>
        <select
          required
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
          disabled={!accounts || accounts.length === 0 || Boolean(accountsError)}
          className="mt-1 h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="" disabled>
            {!accounts ? "Loading accounts..." : accounts.length === 0 ? "Add an account in Finances first" : "Choose an account"}
          </option>
          {accounts?.map((account) => (
            <option key={account.id} value={account.id}>
              {account.data.name}
              {account.data.isDefaultCashWallet ? " · Default" : ""}
              {" · " + (account.data.type === "cash" ? "Cash" : account.data.type)}
            </option>
          ))}
        </select>
        {accountsError ? <p role="alert" className="mt-1 text-xs text-rose-300">Could not load accounts.</p> : null}
      </label>
      <NumberField
        label={`Amount (${currency})`}
        value={amount}
        onChange={setAmount}
        step={1}
        autoFocus
      />
      <div>
        <span className="block text-[10px] uppercase tracking-wide text-muted">
          Category
        </span>
        <div className="mt-1 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {categoryOptions.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={
                category === c.id
                  ? "h-9 rounded-md bg-accent/20 text-xs font-medium text-accent"
                  : "ui-pressable h-9 rounded-md border border-border bg-neutral-900 text-xs text-muted hover:text-neutral-200"
              }
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      {err ? <ErrMsg msg={err} /> : null}
      <SubmitBtn
        label={saving ? "Saving…" : "Save expense"}
        disabled={saving || !amount || !accountId || !accounts?.length || Boolean(accountsError)}
      />
    </form>
  );
}

function TodoForm({
  uid,
  onDone,
}: {
  uid: string;
  onDone: () => void;
}) {
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    setSaving(true);
    try {
      await addDoc(todosPath(uid), {
        title: t,
        done: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } as unknown as TodoDoc);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save");
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="block text-[10px] uppercase tracking-wide text-muted">
          Task
        </span>
        <input
          ref={inputRef}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What needs doing?"
          className="mt-1 h-11 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 placeholder:text-muted focus:border-accent focus:outline-none"
        />
      </label>
      {err ? <ErrMsg msg={err} /> : null}
      <SubmitBtn label={saving ? "Adding…" : "Add todo"} disabled={saving || !title.trim()} />
    </form>
  );
}

// --- shared bits -----------------------------------------------------------

function NumberField({
  label,
  value,
  onChange,
  step,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  step: number;
  autoFocus?: boolean;
}) {
  return (
    <label className="block">
      <span className="block text-[10px] uppercase tracking-wide text-muted">
        {label}
      </span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoFocus={autoFocus}
        className="mt-1 h-11 w-full rounded-md border border-border bg-neutral-900 px-3 text-base text-neutral-100 tabular-nums focus:border-accent focus:outline-none"
      />
    </label>
  );
}

function SubmitBtn({ label, disabled }: { label: string; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="ui-pressable h-11 w-full rounded-md bg-accent text-sm font-semibold text-neutral-900 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {label}
    </button>
  );
}

function ErrMsg({ msg }: { msg: string }) {
  return (
    <div className="rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-300">
      {msg}
    </div>
  );
}
