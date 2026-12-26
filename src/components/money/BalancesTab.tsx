"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { addDoc, deleteDoc, onSnapshot, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { Edit2, Plus, Wallet, X } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";

import { accountPath, accountsPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, AccountCardBrand, AccountType } from "@/lib/db/types";
import CompassLoader from "@/components/ui/CompassLoader";
import Skeleton from "@/components/ui/Skeleton";
import BankAccountCard, { guessAccountCardBrand } from "@/components/money/BankAccountCard";
import type { AccountTransferAction } from "@/components/money/AccountTransferActions";
import CashWalletAccount from "@/components/money/CashWalletAccount";
import type { TransactionRowData } from "@/components/money/TransactionRow";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FINANCE_HERO_BACKGROUND_STYLE,
  FINANCE_HERO_CARD_CLASS,
} from "@/components/money/financeHeroStyles";
import { displayCategory } from "@/lib/money/categories";
import { formatCurrencyAmount, getCurrencySymbol } from "@/lib/money/currency";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";
import { involvesAccount, isTransfer, type TransferSelection } from "@/lib/money/transfers";

export interface AccountRow {
  id: string;
  data: AccountBalanceDoc;
}

interface AccountCardOriginRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const ACCOUNT_CARD_OPEN_MS = 420;
const ACCOUNT_CARD_CLOSE_MS = 300;
const ACCOUNT_CARD_OPEN_EASING = "cubic-bezier(0.76, 0, 0.24, 1)";
const ACCOUNT_CARD_CLOSE_EASING = "cubic-bezier(0.55, 0.055, 0.675, 0.19)";
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function transactionTimestamp(row: TransactionRowData): number {
  const date = row.data.date as { toMillis?: () => number } | undefined;
  return typeof date?.toMillis === "function" ? date.toMillis() : 0;
}

function formatTransactionDate(localDate: string): string {
  const date = parseISO(localDate);
  return isValid(date) ? format(date, "MMM d, yyyy") : localDate;
}

function AccountTransactionRow({
  row,
  accountId,
  fallbackCurrency,
  hideAmounts,
}: {
  row: TransactionRowData;
  accountId: string;
  fallbackCurrency: string;
  hideAmounts: boolean;
}) {
  const { data } = row;
  const isTransferRow = isTransfer(data);
  // For a transfer, show this account's side: its direction, amount, and currency.
  const isIncoming = isTransferRow ? data.toAccountId === accountId : data.kind === "income";
  const transferDeltaMinor = isIncoming ? data.toAccountBalanceDeltaMinor : data.accountBalanceDeltaMinor;
  const transferCurrency = isIncoming ? data.toAccountBalanceCurrency : data.accountBalanceCurrency;
  const amountMinor = isTransferRow ? Math.abs(transferDeltaMinor ?? data.amountMinor) : data.amountMinor;
  const amountCurrency = (isTransferRow ? transferCurrency : null) || data.currency || fallbackCurrency;
  const otherAccount = !isTransferRow
    ? null
    : isIncoming
      ? `From ${data.accountName || "unknown account"}`
      : `To ${data.toAccountName || "unknown account"}`;
  const category = displayCategory(row.data.category);
  const title = row.data.note?.trim() || category;
  const details = [row.data.note?.trim() ? category : null, otherAccount, formatTransactionDate(row.data.localDate)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex min-h-[76px] items-center justify-between gap-4 border-b border-white/10 py-4 last:border-b-0">
      <div className="min-w-0">
        <p className="truncate text-base font-semibold text-neutral-100" title={title}>
          {title}
        </p>
        <p className={`mt-1 text-sm text-neutral-400 ${isTransferRow ? "break-words" : "truncate"}`}>{details}</p>
      </div>
      <span className="shrink-0 text-right text-base font-medium tabular-nums text-neutral-100">
        {isIncoming ? "+" : "−"}
        {formatCurrencyAmount(
          amountMinor / 100,
          amountCurrency,
          2,
          hideAmounts,
        )}
      </span>
    </div>
  );
}

export default function BalancesTab({
  uid,
  userCurrency = "PHP",
  hideAmounts = false,
  transactions,
  defaultCashSetupError,
  transactionsError,
  onRetryTransactions,
  onStartTransfer,
}: {
  uid: string;
  userCurrency?: string;
  hideAmounts?: boolean;
  transactions: TransactionRowData[] | null;
  defaultCashSetupError: string | null;
  transactionsError: string | null;
  onRetryTransactions: () => void;
  /** Opens the transfer form; a side left empty gets its default account. */
  onStartTransfer: (selection: TransferSelection) => void;
}) {
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);
  const [detailPhase, setDetailPhase] = useState<"idle" | "opening" | "open" | "closing">("idle");
  const [originRect, setOriginRect] = useState<AccountCardOriginRect | null>(null);
  const detailCardRef = useRef<HTMLDivElement>(null);
  const originTransformRef = useRef<string | null>(null);
  const cardAnimationRef = useRef<Animation | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<AccountRow | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("checking");
  const [cardBrand, setCardBrand] = useState<AccountCardBrand | "">("");
  const [balance, setBalance] = useState("");
  const [saving, setSaving] = useState(false);
  const [defaultError, setDefaultError] = useState<string | null>(null);

  // Subscribe to user accounts
  useEffect(() => {
    setAccounts(null);
    setAccountsError(null);
    if (!uid) return;
    const unsub = onSnapshot(
      accountsPath(uid),
      (snap) => {
        const rows = snap.docs.flatMap((d) => {
          const data = d.data();
          if (isLegacySeededAccount(data)) {
            void deleteDoc(d.ref);
            return [];
          }
          return [{ id: d.id, data }];
        });
        rows.sort(
          (left, right) =>
            Number(Boolean(right.data.isDefaultCashWallet)) -
            Number(Boolean(left.data.isDefaultCashWallet)),
        );
        setAccounts(rows);
      },
      (err) => {
        setAccountsError(err.message);
        setAccounts([]);
      },
    );
    return unsub;
  }, [uid]);

  useEffect(() => () => cardAnimationRef.current?.cancel(), []);

  const detailAccount = accounts?.find((account) => account.id === detailAccountId) ?? null;
  const detailTransactions = useMemo(() => {
    if (!transactions || !detailAccountId) return [];
    return transactions
      .filter((row) => involvesAccount(row.data, detailAccountId))
      .sort((left, right) => {
        const dateDifference = right.data.localDate.localeCompare(left.data.localDate);
        return dateDifference || transactionTimestamp(right) - transactionTimestamp(left);
      })
      .slice(0, 5);
  }, [detailAccountId, transactions]);

  useBrowserLayoutEffect(() => {
    if (!detailAccountId || detailPhase !== "opening" || !originRect) return;

    const detailCard = detailCardRef.current;
    if (!detailCard) {
      setDetailPhase("open");
      return;
    }

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      setDetailPhase("open");
      return;
    }

    const destination = detailCard.getBoundingClientRect();
    if (!destination.width || !destination.height) {
      setDetailPhase("open");
      return;
    }

    const translateX = originRect.left - destination.left;
    const translateY = originRect.top - destination.top;
    const scaleX = originRect.width / destination.width;
    const scaleY = originRect.height / destination.height;
    const initialTransform = `translate3d(${translateX}px, ${translateY}px, 0) scale(${scaleX}, ${scaleY})`;
    originTransformRef.current = initialTransform;
    detailCard.style.transformOrigin = "top left";
    detailCard.style.willChange = "transform";

    const animation = detailCard.animate(
      [
        { transform: initialTransform },
        { transform: "translate3d(0, 0, 0) scale(1, 1)" },
      ],
      {
        duration: ACCOUNT_CARD_OPEN_MS,
        easing: ACCOUNT_CARD_OPEN_EASING,
        fill: "both",
      },
    );
    cardAnimationRef.current = animation;
    void animation.finished
      .then(() => {
        if (cardAnimationRef.current !== animation) return;
        animation.cancel();
        cardAnimationRef.current = null;
        if (detailCardRef.current === detailCard) {
          detailCard.style.transformOrigin = "";
          detailCard.style.willChange = "";
        }
        setDetailPhase((current) => (current === "opening" ? "open" : current));
      })
      .catch(() => {});

    return () => {
      if (cardAnimationRef.current === animation) {
        animation.cancel();
        cardAnimationRef.current = null;
      }
    };
  }, [detailAccountId, detailPhase, originRect]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !name || (!cardBrand && type !== "cash")) return;
    setSaving(true);

    try {
      const num = parseFloat(balance);
      const balanceMinor = Number.isFinite(num) ? Math.round(num * 100) : 0;
      const savedType = editAccount?.data.isDefaultCashWallet ? "cash" : type;
      const savedCardBrand: AccountCardBrand = savedType === "cash" ? "wallet" : cardBrand || "other";

      if (editAccount) {
        await setDoc(
          accountPath(uid, editAccount.id),
          {
            name: name.trim(),
            type: savedType,
            cardBrand: savedCardBrand,
            balanceMinor,
            currency: userCurrency,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } else {
        await addDoc(accountsPath(uid), {
          name: name.trim(),
          type: savedType,
          cardBrand: savedCardBrand,
          balanceMinor,
          currency: userCurrency,
          updatedAt: serverTimestamp(),
        });
      }

      setModalOpen(false);
      setEditAccount(null);
      setCardBrand("other");
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to save account:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!uid || !accounts) return;
    if (accounts.find((account) => account.id === id)?.data.isDefaultCashWallet) return;
    try {
      await deleteDoc(accountPath(uid, id));
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to delete account:", err);
    }
  };

  const handleSetDefaultCashWallet = async (id: string) => {
    if (!uid || !accounts?.some((account) => account.id === id && account.data.type === "cash")) return;
    setDefaultError(null);
    try {
      const batch = writeBatch(accountsPath(uid).firestore);
      for (const account of accounts) {
        if (account.id === id || account.data.isDefaultCashWallet) {
          batch.set(
            accountPath(uid, account.id),
            { isDefaultCashWallet: account.id === id, updatedAt: serverTimestamp() },
            { merge: true },
          );
        }
      }
      await batch.commit();
    } catch (err) {
      setDefaultError(err instanceof Error ? err.message : "Could not set the default cash wallet.");
    }
  };

  const resetAccountDetails = () => {
    cardAnimationRef.current?.cancel();
    cardAnimationRef.current = null;
    if (detailCardRef.current) {
      detailCardRef.current.style.transformOrigin = "";
      detailCardRef.current.style.willChange = "";
    }
    setDetailAccountId(null);
    setDetailPhase("idle");
    setOriginRect(null);
    originTransformRef.current = null;
  };

  const handleEditAccount = (account: AccountRow) => {
    resetAccountDetails();
    setEditAccount(account);
    setName(account.data.name);
    setType(account.data.type);
    setCardBrand(
      account.data.cardBrand ??
        (account.data.type === "cash" ? "wallet" : guessAccountCardBrand(account.data.name)),
    );
    setBalance((account.data.balanceMinor / 100).toString());
    setModalOpen(true);
  };

  const transferActionsFor = (account: AccountRow): AccountTransferAction[] => {
    if (!accounts || accounts.length < 2) return [];
    const start = (selection: TransferSelection) => () => {
      resetAccountDetails();
      onStartTransfer(selection);
    };
    const { name } = account.data;
    if (account.data.type === "cash") {
      return [{ label: "Add cash", ariaLabel: `Add cash to ${name}`, onClick: start({ fromId: "", toId: account.id }) }];
    }
    return [
      { label: "Withdraw", ariaLabel: `Withdraw from ${name}`, onClick: start({ fromId: account.id, toId: "" }) },
      { label: "Transfer in", ariaLabel: `Transfer in to ${name}`, onClick: start({ fromId: "", toId: account.id }) },
    ];
  };

  const closeAccountDetails = () => {
    if (!detailAccountId || detailPhase === "closing") return;

    const detailCard = detailCardRef.current;
    const originTransform = originTransformRef.current;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!detailCard || !originTransform || prefersReducedMotion) {
      setDetailAccountId(null);
      setDetailPhase("idle");
      setOriginRect(null);
      originTransformRef.current = null;
      return;
    }

    const currentTransform = getComputedStyle(detailCard).transform;
    detailCard.style.willChange = "transform";
    detailCard.style.transformOrigin = "top left";
    cardAnimationRef.current?.cancel();
    const animation = detailCard.animate(
      [
        { transform: currentTransform === "none" ? "translate3d(0, 0, 0) scale(1, 1)" : currentTransform },
        { transform: originTransform },
      ],
      {
        duration: ACCOUNT_CARD_CLOSE_MS,
        easing: ACCOUNT_CARD_CLOSE_EASING,
        fill: "both",
      },
    );
    cardAnimationRef.current = animation;
    setDetailPhase("closing");

    void animation.finished
      .then(() => {
        if (cardAnimationRef.current !== animation) return;
        animation.cancel();
        cardAnimationRef.current = null;
        if (detailCardRef.current === detailCard) {
          detailCard.style.transformOrigin = "";
          detailCard.style.willChange = "";
        }
        originTransformRef.current = null;
        setDetailAccountId(null);
        setDetailPhase("idle");
        setOriginRect(null);
      })
      .catch(() => {});
  };

  if (!accounts) {
    return <CompassLoader mode="card" size="lg" label="Loading Accounts..." />;
  }

  const totalLiquid = accounts.reduce((acc, a) => acc + a.data.balanceMinor / 100, 0);

  return (
    <div className="space-y-6">
      {/* Liquid Cash Summary Card */}
      <div
        style={FINANCE_HERO_BACKGROUND_STYLE}
        className={FINANCE_HERO_CARD_CLASS + " flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between"}
      >
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-white">Total Liquid Cash &amp; Balances</h2>
          <p className="mt-2 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
            {formatCurrencyAmount(totalLiquid, userCurrency, 2, hideAmounts)}
          </p>
          <p className="mt-2 text-sm text-[#c0d8cd]">
            {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditAccount(null);
            setName("");
            setType("checking");
            setCardBrand("");
            setBalance("");
            setModalOpen(true);
          }}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#78d9a8] px-5 text-sm font-semibold text-[#0b3328] transition-colors hover:bg-[#64c892] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          Add account
        </button>
      </div>

      {/* Account Cards Grid */}
      {defaultCashSetupError ? (
        <p role="alert" className="mb-4 text-sm text-red-300">{defaultCashSetupError}</p>
      ) : null}
      {accountsError ? (
        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          Could not load accounts: {accountsError}
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/70 bg-neutral-900/25 px-5 py-9 text-center">
          <Wallet aria-hidden="true" className="mx-auto h-6 w-6 text-accent" />
          <h3 className="mt-3 text-sm font-semibold text-neutral-100">No accounts yet</h3>
          <p className="mt-1 text-sm text-muted">Add bank, wallet, or cash balances to build your overview.</p>
        </div>
      ) : (
        <div>
          {accounts.filter((account) => account.data.type === "cash").length > 1 &&
          !accounts.some((account) => account.data.isDefaultCashWallet) ? (
            <p className="mb-4 text-sm text-neutral-300">Choose a default cash wallet for new transactions.</p>
          ) : null}
          {defaultError ? <p role="alert" className="mb-4 text-sm text-red-300">{defaultError}</p> : null}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {accounts.map((acc) => {
            const onEdit = () => handleEditAccount(acc);
            const onSelect = (clickedCard: DOMRect) => {
              originTransformRef.current = null;
              setOriginRect({
                top: clickedCard.top,
                left: clickedCard.left,
                width: clickedCard.width,
                height: clickedCard.height,
              });
              setDetailPhase("opening");
              setDetailAccountId(acc.id);
            };
            const onDelete = () => handleDelete(acc.id);

            return acc.data.type === "cash" ? (
              <CashWalletAccount
                key={acc.id}
                account={acc.data}
                userCurrency={userCurrency}
                hideAmounts={hideAmounts}
                onEdit={onEdit}
                onDelete={onDelete}
                onSetDefault={() => void handleSetDefaultCashWallet(acc.id)}
                onSelect={onSelect}
                transferActions={transferActionsFor(acc)}
                isHidden={detailAccountId === acc.id}
              />
            ) : (
              <BankAccountCard
                key={acc.id}
                account={acc.data}
                userCurrency={userCurrency}
                hideAmounts={hideAmounts}
                onEdit={onEdit}
                onDelete={onDelete}
                onSelect={onSelect}
                transferActions={transferActionsFor(acc)}
                isHidden={detailAccountId === acc.id}
              />
            );
          })}
          </div>
        </div>
      )}

      <Dialog
        open={Boolean(detailAccount)}
        onOpenChange={(open) => {
          if (!open) closeAccountDetails();
        }}
      >
        <DialogContent
          hideCloseButton
          overlayClassName="!bg-black !backdrop-blur-none"
          className="!animate-none !fixed !inset-0 !left-0 !top-0 !z-[100] !h-[100dvh] !w-full !max-w-none !translate-x-0 !translate-y-0 !gap-0 !overflow-y-auto !rounded-none !border-0 !bg-black !p-0 !shadow-none"
        >
          {detailAccount ? (
            <div className="mx-auto w-full max-w-xl px-5 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-8">
              <header className="mb-8 flex min-h-12 items-center gap-3">
                <DialogClose className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#19191d] text-neutral-100 transition hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                  <X aria-hidden="true" className="h-6 w-6" />
                  <span className="sr-only">Close account details</span>
                </DialogClose>
                <div className="min-w-0 flex-1">
                  <DialogTitle className="truncate text-base font-semibold text-neutral-100">
                    {detailAccount.data.name}
                  </DialogTitle>
                  <DialogDescription className="mt-1 truncate text-xs text-neutral-400">
                    {detailAccount.data.type === "cash" ? "Cash wallet" : `${detailAccount.data.type} account`}
                  </DialogDescription>
                </div>
                <button
                  type="button"
                  onClick={() => handleEditAccount(detailAccount)}
                  className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-neutral-900 px-4 text-sm font-medium text-neutral-200 transition hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Edit2 aria-hidden="true" className="h-4 w-4" />
                  Edit balance
                </button>
              </header>

              <main className="mx-auto max-w-[520px] space-y-8">
                {detailAccount.data.type === "cash" ? (
                  <div ref={detailCardRef}>
                    <CashWalletAccount
                    account={detailAccount.data}
                    userCurrency={userCurrency}
                    hideAmounts={hideAmounts}
                    onEdit={() => handleEditAccount(detailAccount)}
                    onDelete={() => handleDelete(detailAccount.id)}
                    onSelect={() => undefined}
                    isDetail
                    />
                  </div>
                ) : (
                  <div ref={detailCardRef}>
                    <BankAccountCard
                    account={detailAccount.data}
                    userCurrency={userCurrency}
                    hideAmounts={hideAmounts}
                    onEdit={() => handleEditAccount(detailAccount)}
                    onDelete={() => handleDelete(detailAccount.id)}
                    onSelect={() => undefined}
                    isDetail
                    />
                  </div>
                )}

                {transferActionsFor(detailAccount).length > 0 ? (
                  <div className="flex flex-wrap gap-3">
                    {transferActionsFor(detailAccount).map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        onClick={action.onClick}
                        aria-label={action.ariaLabel}
                        className="inline-flex h-11 min-w-32 flex-1 items-center justify-center rounded-full bg-neutral-900 px-4 text-sm font-medium text-neutral-200 transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                ) : null}

                <section aria-labelledby="account-transactions-title" className="space-y-3">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 id="account-transactions-title" className="text-xl font-semibold tracking-tight text-white">
                        Latest Transactions
                      </h2>
                      <p className="mt-1 text-xs text-neutral-400">Across all dates</p>
                    </div>
                    <Link
                      href={`/money/transactions?accountId=${encodeURIComponent(detailAccount.id)}&accountName=${encodeURIComponent(detailAccount.data.name)}`}
                      onClick={() => setDetailAccountId(null)}
                      className="text-xs font-semibold text-[#a1e4b8] transition hover:text-white"
                    >
                      View all
                    </Link>
                  </div>

                  {transactionsError ? (
                    <div className="flex flex-col gap-3 rounded-3xl bg-[#19191d] p-5 sm:flex-row sm:items-center sm:justify-between">
                      <p role="alert" className="text-sm text-rose-300">
                        Could not load transactions: {transactionsError}
                      </p>
                      <button
                        type="button"
                        onClick={onRetryTransactions}
                        className="shrink-0 self-start text-sm font-semibold text-neutral-200 underline underline-offset-4 hover:text-white sm:self-auto"
                      >
                        Retry
                      </button>
                    </div>
                  ) : transactions === null ? (
                    <div className="rounded-3xl bg-[#19191d] p-5" aria-label="Loading account transactions">
                      <Skeleton className="h-16 w-full" />
                      <Skeleton className="mt-4 h-16 w-full" />
                      <Skeleton className="mt-4 h-16 w-full" />
                    </div>
                  ) : detailTransactions.length === 0 ? (
                    <div className="rounded-3xl bg-[#19191d] px-5 py-6 text-sm text-neutral-300">
                      <p>No transactions linked to {detailAccount.data.name} yet.</p>
                      <p className="mt-1 text-xs text-neutral-400">
                        Older entries without an account assignment can’t be matched to a card or cash wallet.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-3xl bg-[#19191d] px-5 sm:px-6">
                      {detailTransactions.map((row) => (
                        <AccountTransactionRow
                          key={row.id}
                          row={row}
                          accountId={detailAccount.id}
                          fallbackCurrency={userCurrency}
                          hideAmounts={hideAmounts}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </main>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Account Modal */}
      {modalOpen && (
        <div className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="ui-centered-panel w-full max-w-md rounded-lg border border-border bg-neutral-900 p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-semibold text-neutral-100">
              {editAccount ? "Update Account Balance" : "Add Account"}
            </h3>

            <form onSubmit={handleSaveAccount} className="space-y-4">
                <div>
                  <label htmlFor="account-name" className="text-xs font-medium text-muted">Account Name</label>
                <input
                    id="account-name"
                  type="text"
                  required
                  placeholder="Account name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="account-type" className="text-xs font-medium text-muted">Account Type</label>
                  <select
                    id="account-type"
                    value={type}
                    disabled={Boolean(editAccount?.data.isDefaultCashWallet)}
                    onChange={(e) => {
                      const nextType = e.target.value as AccountType;
                      setType(nextType);
                      if (nextType === "cash") setCardBrand("wallet");
                      else if (cardBrand === "wallet") setCardBrand("");
                    }}
                    className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="checking">Checking</option>
                    <option value="savings">Savings</option>
                    <option value="emergency">Emergency Fund</option>
                    <option value="cash">Physical Cash</option>
                    <option value="credit">Credit / Debt</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="account-card-brand" className="text-xs font-medium text-muted">{type === "cash" ? "Cash view" : "Card design"}</label>
                  <select
                    id="account-card-brand"
                    required={type !== "cash"}
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value as AccountCardBrand | "")}
                    disabled={type === "cash" || Boolean(editAccount?.data.isDefaultCashWallet)}
                    className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="" disabled>Select a card</option>
                    {type === "cash" ? <option value="wallet">Physical cash wallet</option> : null}
                    <option value="other">Other / generic card</option>
                    <option value="gotyme">GoTyme Visa debit</option>
                    <option value="bpi">BPI Debit Mastercard</option>
                    <option value="gcash">GCash Visa card</option>
                    <option value="unionbank">UnionBank Classic Visa</option>
                    <option value="bdo">BDO debit card</option>
                    <option value="maya">Maya physical card</option>
                    <option value="maribank">MariBank debit card</option>
                  </select>
                  <p className="mt-1 text-[11px] text-muted">{type === "cash" ? "Cash accounts use the wallet view." : "Choose the artwork shown for this account."}</p>
                </div>

                <div>
                  <label htmlFor="account-balance" className="text-xs font-medium text-muted">Balance ({getCurrencySymbol(userCurrency)})</label>
                  <input
                    id="account-balance"
                    type="number"
                    step="any"
                    required
                    placeholder="0.00"
                    value={balance}
                    onChange={(e) => setBalance(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-neutral-300 hover:bg-neutral-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:opacity-90"
                >
                  {saving ? "Saving..." : editAccount ? "Update Balance" : "Add Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
