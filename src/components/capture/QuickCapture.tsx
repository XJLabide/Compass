"use client";

import { useEffect, useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import {
  addDoc,
  doc,
  increment,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { CheckSquare, Droplet, Scale, Smile, Wallet } from "lucide-react";

import StartDayPrompt from "@/components/day/StartDayPrompt";
import { InlineError } from "@/components/ui/Card";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { SelectField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { accountsPath, dailyPath, expensesPath, todosPath } from "@/lib/db/paths";
import type {
  AccountBalanceDoc,
  DailyDoc,
  ExpenseDoc,
  LocalDate,
  Profile,
  TodoDoc,
} from "@/lib/db/types";
import { convertMinorAmount, stageAccountBalanceChange } from "@/lib/money/accountBalanceLedger";
import { listExpenseCategories } from "@/lib/money/categories";
import { ensureDefaultCashWallet } from "@/lib/money/defaultCashWallet";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";
import { longDate } from "@/lib/today/dates";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useQuickCapture } from "@/lib/ui/quickCapture";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import { lbToKg } from "@/lib/workout/units";

type Kind = "weight" | "mood" | "water" | "expense" | "todo";

const KINDS: { kind: Kind; label: string; title: string; Icon: ComponentType<{ className?: string }> }[] =
  [
    { kind: "todo", label: "Todo", title: "Add a todo", Icon: CheckSquare },
    { kind: "expense", label: "Expense", title: "Log an expense", Icon: Wallet },
    { kind: "water", label: "Water", title: "Log water", Icon: Droplet },
    { kind: "weight", label: "Weight", title: "Log your weight", Icon: Scale },
    { kind: "mood", label: "Mood", title: "Log your mood", Icon: Smile },
  ];
const MOODS = [
  { value: 1, face: "😞", label: "Bad" },
  { value: 2, face: "😕", label: "Meh" },
  { value: 3, face: "😐", label: "Okay" },
  { value: 4, face: "🙂", label: "Good" },
  { value: 5, face: "😄", label: "Great" },
];
const ML_PER_FL_OZ = 29.5735;
const FAILED = "Couldn't save that. Try again.";
const NUMBER = { type: "number", inputMode: "decimal", min: 0, className: "tabular-nums" } as const;

interface FormProps {
  uid: string;
  /** The day in progress. */
  today: LocalDate;
  onDone: () => void;
}

/**
 * Logs one thing without leaving the page. Opened by the + in the phone's tab
 * bar, and by "Quick capture" in the sidebar on wide screens.
 */
export default function QuickCapture() {
  const { uid, profile, effectiveProfile } = useUserData();
  const { activeDate: today, hasActiveDay, isCarriedOver } = useActiveDay();
  const { open, setOpen } = useQuickCapture();
  const [kind, setKind] = useState<Kind | null>(null);

  // Each opening starts on the choices, not where it was left.
  useEffect(() => {
    if (open) setKind(null);
  }, [open]);

  if (!uid) return null;

  const close = () => setOpen(false);
  const form = { uid, today, onDone: close };
  const isImperial = effectiveProfile?.unitSystem !== "metric";
  const day = `${isCarriedOver ? "Still logging" : "Logging"} ${longDate(today)}.`;

  return (
    <PageDialog
      open={open}
      onOpenChange={setOpen}
      title={KINDS.find((item) => item.kind === kind)?.title ?? "Quick capture"}
      description={hasActiveDay ? (kind === "todo" ? "It goes in your list." : day) : "Log one thing."}
    >
      {!hasActiveDay ? (
        <PageDialogBody>
          <StartDayPrompt action="use quick capture" onNavigate={close} />
        </PageDialogBody>
      ) : kind === "weight" ? (
        <WeightForm {...form} isImperial={isImperial} />
      ) : kind === "mood" ? (
        <MoodForm {...form} />
      ) : kind === "water" ? (
        <WaterForm {...form} isImperial={isImperial} />
      ) : kind === "expense" ? (
        <ExpenseForm {...form} currency={effectiveProfile?.currency ?? "USD"} profile={profile} />
      ) : kind === "todo" ? (
        <TodoForm {...form} />
      ) : (
        <PageDialogBody>
          <KindGrid onPick={setKind} />
        </PageDialogBody>
      )}
    </PageDialog>
  );
}

function KindGrid({ onPick }: { onPick: (kind: Kind) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
      {KINDS.map(({ kind, label, Icon }) => (
        <button
          key={kind}
          type="button"
          onClick={() => onPick(kind)}
          className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl bg-[#2a2a2e] text-sm font-semibold text-white transition-colors hover:bg-[#343438] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          <Icon aria-hidden="true" className="h-5 w-5 text-accent" />
          {label}
        </button>
      ))}
    </div>
  );
}

/** Fields that scroll, over a save button that stays in view. */
function CaptureForm({
  action,
  canSave,
  saving,
  error,
  onSave,
  children,
}: {
  action: string;
  canSave: boolean;
  saving: boolean;
  error: string | null;
  onSave: () => void;
  children: ReactNode;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSave && !saving) onSave();
  };
  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <PageDialogBody>
        <div className="space-y-5 pt-1">{children}</div>
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="submit"
          disabled={!canSave || saving}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {saving ? "Saving..." : action}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}

function saveDaily(uid: string, date: LocalDate, fields: object): Promise<void> {
  return setDoc(
    dailyPath(uid, date),
    { localDate: date, ...fields, updatedAt: serverTimestamp() } as unknown as DailyDoc,
    { merge: true },
  );
}

function WeightForm({ uid, today, isImperial, onDone }: FormProps & { isImperial: boolean }) {
  const [value, setValue] = useState("");
  const { busy, error, run } = useGuardedAction(FAILED);
  const weight = parseFloat(value);
  const save = async () => {
    const kg = isImperial ? lbToKg(weight) : weight;
    const fields = { bodyweightKg: Math.round(kg * 1000) / 1000 };
    if (await run("save", () => saveDaily(uid, today, fields))) onDone();
  };
  return (
    <CaptureForm
      action="Save weight"
      canSave={weight > 0}
      saving={busy.has("save")}
      error={error}
      onSave={() => void save()}
    >
      <TextField
        id="capture-weight"
        label="Weight"
        unit={isImperial ? "lb" : "kg"}
        {...NUMBER}
        step={0.1}
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </CaptureForm>
  );
}

function MoodForm({ uid, today, onDone }: FormProps) {
  const { busy, error, run } = useGuardedAction(FAILED);
  const save = async (mood: number) => {
    if (await run("save", () => saveDaily(uid, today, { mood }))) onDone();
  };
  return (
    <PageDialogBody>
      <div className="grid grid-cols-5 gap-2 pt-1">
        {MOODS.map(({ value, face, label }) => (
          <button
            key={value}
            type="button"
            disabled={busy.has("save")}
            onClick={() => void save(value)}
            className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl bg-[#2a2a2e] text-sm font-medium text-white transition-colors hover:bg-[#343438] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-60"
          >
            <span aria-hidden="true" className="text-2xl">
              {face}
            </span>
            {label}
          </button>
        ))}
      </div>
      <InlineError>{error}</InlineError>
    </PageDialogBody>
  );
}

function WaterForm({ uid, today, isImperial, onDone }: FormProps & { isImperial: boolean }) {
  const [value, setValue] = useState("");
  const [soFarMl, setSoFarMl] = useState<number | null>(null);
  const { busy, error, run } = useGuardedAction(FAILED);
  const unit = isImperial ? "fl oz" : "ml";
  const amount = parseFloat(value);

  useEffect(
    () =>
      onSnapshot(
        dailyPath(uid, today),
        (snap) => setSoFarMl(snap.data()?.waterMl ?? 0),
        (cause) => console.error("Loading today's water failed", cause),
      ),
    [uid, today],
  );

  const save = async () => {
    const ml = Math.round(isImperial ? amount * ML_PER_FL_OZ : amount);
    // Added to the day's total, also when it is saved offline.
    if (await run("save", () => saveDaily(uid, today, { waterMl: increment(ml) }))) onDone();
  };
  return (
    <CaptureForm
      action="Add water"
      canSave={amount > 0}
      saving={busy.has("save")}
      error={error}
      onSave={() => void save()}
    >
      <TextField
        id="capture-water"
        label="Water to add"
        unit={unit}
        {...NUMBER}
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {(isImperial ? [8, 12, 16, 24] : [250, 500, 750, 1000]).map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => setValue(String(preset))}
            className={CARD_BUTTON_CLASS}
          >
            {preset.toLocaleString()} {unit}
          </button>
        ))}
      </div>
      {soFarMl ? (
        <p className="text-sm tabular-nums text-neutral-400">
          {Math.round(isImperial ? soFarMl / ML_PER_FL_OZ : soFarMl).toLocaleString()} {unit} so far
          today
        </p>
      ) : null}
    </CaptureForm>
  );
}

function ExpenseForm({
  uid,
  today,
  currency,
  profile,
  onDone,
}: FormProps & { currency: string; profile: Profile | null }) {
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("food");
  const [accounts, setAccounts] = useState<{ id: string; data: AccountBalanceDoc }[] | null>(null);
  const [accountsFailed, setAccountsFailed] = useState(false);
  const [accountId, setAccountId] = useState("");
  const { busy, error, run } = useGuardedAction(FAILED);
  const value = parseFloat(amount);
  const account = accounts?.find(({ id }) => id === accountId);

  useEffect(() => {
    let active = true;
    ensureDefaultCashWallet(uid, currency)
      .then((id) => {
        if (active && id) setAccountId((current) => current || id);
      })
      .catch((cause) => console.error("Preparing the cash wallet failed", cause));
    const unsubscribe = onSnapshot(
      accountsPath(uid),
      (snapshot) => {
        const rows = snapshot.docs
          .map((entry) => ({ id: entry.id, data: entry.data() }))
          .filter(({ data }) => !isLegacySeededAccount(data))
          .sort(
            (a, b) =>
              Number(Boolean(b.data.isDefaultCashWallet)) -
              Number(Boolean(a.data.isDefaultCashWallet)),
          );
        setAccounts(rows);
        setAccountsFailed(false);
        const cash = rows.find(({ data }) => data.isDefaultCashWallet);
        if (cash) setAccountId((current) => current || cash.id);
      },
      (cause) => {
        console.error("Loading the accounts failed", cause);
        setAccountsFailed(true);
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid, currency]);

  const save = async () => {
    if (!account || !accounts) return;
    const store = async () => {
      const amountMinor = Math.round(value * 100);
      const accountCurrency = account.data.currency || currency;
      const accountMinor = await convertMinorAmount(amountMinor, currency, accountCurrency);
      const expense = {
        amountMinor,
        currency,
        kind: "expense",
        category,
        localDate: today,
        accountId: account.id,
        accountName: account.data.name,
        accountBalanceDeltaMinor: -accountMinor,
        accountBalanceCurrency: accountCurrency,
        date: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } as unknown as ExpenseDoc;
      const expenses = expensesPath(uid);
      const batch = writeBatch(expenses.firestore);
      stageAccountBalanceChange(
        batch,
        uid,
        null,
        expense,
        new Set(accounts.map(({ id }) => id)),
        expenses.firestore,
      );
      batch.set(doc(expenses), expense);
      await batch.commit();
    };
    if (await run("save", store)) onDone();
  };

  return (
    <CaptureForm
      action="Save expense"
      canSave={value > 0 && account !== undefined && !accountsFailed}
      saving={busy.has("save")}
      error={accountsFailed ? "Couldn't load your accounts. Close this and try again." : error}
      onSave={() => void save()}
    >
      <TextField
        id="capture-amount"
        label="Amount"
        unit={currency}
        {...NUMBER}
        step={0.01}
        autoFocus
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      <ChoiceGroup
        label="Category"
        options={listExpenseCategories(profile)}
        value={category}
        onChange={setCategory}
      />
      <SelectField
        id="capture-account"
        label="Paid from"
        value={accountId}
        disabled={!accounts?.length}
        onChange={(event) => setAccountId(event.target.value)}
      >
        <option value="" disabled>
          {!accounts
            ? "Loading accounts..."
            : accounts.length === 0
              ? "Add an account in Finances first"
              : "Choose an account"}
        </option>
        {accounts?.map(({ id, data }) => (
          <option key={id} value={id}>
            {data.name}
            {data.isDefaultCashWallet ? ", default" : ""}
          </option>
        ))}
      </SelectField>
    </CaptureForm>
  );
}

function TodoForm({ uid, onDone }: FormProps) {
  const [title, setTitle] = useState("");
  const { busy, error, run } = useGuardedAction(FAILED);
  const save = async () => {
    const todo = {
      title: title.trim(),
      done: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } as unknown as TodoDoc;
    if (await run("save", () => addDoc(todosPath(uid), todo))) onDone();
  };
  return (
    <CaptureForm
      action="Add todo"
      canSave={title.trim() !== ""}
      saving={busy.has("save")}
      error={error}
      onSave={() => void save()}
    >
      <TextField
        id="capture-todo"
        label="Todo"
        placeholder="What needs doing?"
        maxLength={500}
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
    </CaptureForm>
  );
}
