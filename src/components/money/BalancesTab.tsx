"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { addDoc, deleteDoc, onSnapshot, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { Pencil, Plus, X } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";

import { accountPath, accountsPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, AccountCardBrand, AccountType } from "@/lib/db/types";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, CardSkeleton, InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { SelectField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import Skeleton from "@/components/ui/Skeleton";
import BankAccountCard, { guessAccountCardBrand } from "@/components/money/BankAccountCard";
import type { AccountTransferAction } from "@/components/money/AccountActions";
import AmountBlock, { BlockNote } from "@/components/money/AmountBlock";
import CashWalletAccount from "@/components/money/CashWalletAccount";
import type { TransactionRowData } from "@/components/money/TransactionRow";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { GREEN_PRIMARY_BUTTON_CLASS } from "@/components/money/financeHeroStyles";
import { displayCategory } from "@/lib/money/categories";
import { countLabel } from "@/lib/fitness/format";
import { formatCurrencyAmount } from "@/lib/money/currency";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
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
    <li className="flex items-center justify-between gap-3 py-3 text-sm">
      <div className="min-w-0">
        <p className="line-clamp-2 break-words text-neutral-100">{title}</p>
        <p className="break-words text-neutral-400">{details}</p>
      </div>
      <span
        className={`shrink-0 tabular-nums ${isIncoming ? "text-emerald-300" : "text-neutral-100"}`}
      >
        {isIncoming ? "+" : "−"}
        {formatCurrencyAmount(amountMinor / 100, amountCurrency, 2, hideAmounts)}
      </span>
    </li>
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
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AccountRow | null>(null);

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
    setSaveError(null);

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
      console.error("Failed to save account:", err);
      setSaveError("Couldn't save that account. Try again.");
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
      console.error("Failed to delete account:", err);
      setDefaultError("Couldn't delete that account. Try again.");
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
      console.error("Failed to set the default wallet:", err);
      setDefaultError("Couldn't change the default wallet. Try again.");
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
    setSaveError(null);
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
    return (
      <div role="status">
        <span className="sr-only">Loading accounts</span>
        <CardSkeleton />
      </div>
    );
  }

  const totalLiquid = accounts.reduce((acc, a) => acc + a.data.balanceMinor / 100, 0);

  const addAccount = () => {
    setEditAccount(null);
    setName("");
    setType("checking");
    setCardBrand("");
    setBalance("");
    setSaveError(null);
    setModalOpen(true);
  };
  const addButton = (
    <button type="button" onClick={addAccount} className={`${GREEN_PRIMARY_BUTTON_CLASS} mt-5`}>
      <Plus aria-hidden="true" className="h-4 w-4" />
      Add account
    </button>
  );

  return (
    <div className="space-y-3">
      {accountsError ? (
        <InlineError>Couldn&apos;t load your accounts. Reload the page to try again.</InlineError>
      ) : accounts.length === 0 ? (
        <Block labelledBy="accounts-heading" tone="green">
          <h2 id="accounts-heading" className={BLOCK_STATEMENT_CLASS}>
            Add where your money is
          </h2>
          <BlockNote>Banks, e-wallets, cash and cards, each with its balance.</BlockNote>
          {addButton}
        </Block>
      ) : (
        <AmountBlock
          id="accounts"
          title="In your accounts"
          amount={formatCurrencyAmount(totalLiquid, userCurrency, 2, hideAmounts)}
          isNegative={totalLiquid < 0}
        >
          <BlockNote>{countLabel(accounts.length, "account")}</BlockNote>
          {addButton}
        </AmountBlock>
      )}
      <InlineError>{defaultCashSetupError}</InlineError>
      <InlineError>{defaultError}</InlineError>

      {accounts.length > 0 ? (
        <div className="pt-3">
          {accounts.filter((account) => account.data.type === "cash").length > 1 &&
          !accounts.some((account) => account.data.isDefaultCashWallet) ? (
            <p className="mb-4 text-sm text-neutral-300">
              Choose a default cash wallet for new entries, from the menu of a cash account.
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-x-3 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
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
            const onDelete = () => setDeleting(acc);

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
      ) : null}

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
              <header className="mb-6 flex min-h-11 items-center gap-3">
                <DialogClose
                  aria-label="Close account details"
                  className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <X aria-hidden="true" className="h-5 w-5" />
                </DialogClose>
                <div className="min-w-0 flex-1">
                  <DialogTitle className="line-clamp-2 break-words text-base font-semibold leading-tight tracking-normal text-white">
                    {detailAccount.data.name}
                  </DialogTitle>
                  <DialogDescription className="text-sm text-neutral-400 first-letter:uppercase">
                    {detailAccount.data.type === "cash"
                      ? "Cash wallet"
                      : `${detailAccount.data.type} account`}
                  </DialogDescription>
                </div>
                <button
                  type="button"
                  onClick={() => handleEditAccount(detailAccount)}
                  className={CARD_BUTTON_CLASS}
                >
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                  Edit
                </button>
              </header>

              <div className="mx-auto max-w-[520px] space-y-6">
                {detailAccount.data.type === "cash" ? (
                  <div ref={detailCardRef}>
                    <CashWalletAccount
                    account={detailAccount.data}
                    userCurrency={userCurrency}
                    hideAmounts={hideAmounts}
                    onEdit={() => handleEditAccount(detailAccount)}
                    onDelete={() => setDeleting(detailAccount)}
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
                    onDelete={() => setDeleting(detailAccount)}
                    onSelect={() => undefined}
                    isDetail
                    />
                  </div>
                )}

                {transferActionsFor(detailAccount).length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {transferActionsFor(detailAccount).map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        onClick={action.onClick}
                        aria-label={action.ariaLabel}
                        className={`${CARD_BUTTON_CLASS} flex-1`}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                ) : null}

                <Card
                  id="account-transactions"
                  title="Latest transactions"
                  action={
                    <Link
                      href={`/money/transactions?dateScope=all&accountId=${encodeURIComponent(detailAccount.id)}&accountName=${encodeURIComponent(detailAccount.data.name)}`}
                      onClick={() => setDetailAccountId(null)}
                      className={CARD_LINK_CLASS}
                    >
                      View all
                    </Link>
                  }
                >
                  {transactionsError ? (
                    <>
                      <InlineError>Couldn&apos;t load its transactions.</InlineError>
                      <button
                        type="button"
                        onClick={onRetryTransactions}
                        className={`${CARD_BUTTON_CLASS} mt-3`}
                      >
                        Try again
                      </button>
                    </>
                  ) : transactions === null ? (
                    <Skeleton className="h-32 w-full" />
                  ) : detailTransactions.length === 0 ? (
                    <p className="text-sm text-neutral-400">
                      Nothing logged with this account yet. Older entries without an account
                      don&apos;t show here.
                    </p>
                  ) : (
                    <ul className="divide-y divide-white/10">
                      {detailTransactions.map((row) => (
                        <AccountTransactionRow
                          key={row.id}
                          row={row}
                          accountId={detailAccount.id}
                          fallbackCurrency={userCurrency}
                          hideAmounts={hideAmounts}
                        />
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <PageDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editAccount ? "Edit account" : "Add account"}
        description={
          editAccount
            ? "Set the balance to what it really is. No entry is logged."
            : "Start with the balance it has today."
        }
      >
        <form onSubmit={handleSaveAccount} className="flex min-h-0 flex-1 flex-col">
          <PageDialogBody>
            <div className="space-y-4 pt-1">
              <TextField
                id="account-name"
                label="Name"
                required
                placeholder="e.g. BPI savings"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <TextField
                id="account-balance"
                label="Balance"
                unit={userCurrency}
                type="number"
                // A decimal pad has no minus, which a debt needs.
                inputMode={type === "credit" ? "text" : "decimal"}
                step="any"
                required
                placeholder="0.00"
                className="tabular-nums"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
              />
              {type === "credit" ? (
                <p className="-mt-2 text-sm text-neutral-400">
                  Use a minus for what you owe, such as -5000.
                </p>
              ) : null}
              <SelectField
                id="account-type"
                label="Type"
                value={type}
                disabled={Boolean(editAccount?.data.isDefaultCashWallet)}
                onChange={(e) => {
                  const nextType = e.target.value as AccountType;
                  setType(nextType);
                  if (nextType === "cash") setCardBrand("wallet");
                  else if (cardBrand === "wallet") setCardBrand("");
                }}
              >
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
                <option value="emergency">Emergency fund</option>
                <option value="cash">Physical cash</option>
                <option value="credit">Credit or debt</option>
              </SelectField>
              {type === "cash" ? null : (
                <SelectField
                  id="account-card-brand"
                  label="Card design"
                  required
                  value={cardBrand}
                  onChange={(e) => setCardBrand(e.target.value as AccountCardBrand | "")}
                >
                  <option value="" disabled>
                    Choose a card
                  </option>
                  <option value="other">Other or plain card</option>
                  <option value="gotyme">GoTyme Visa debit</option>
                  <option value="bpi">BPI Debit Mastercard</option>
                  <option value="gcash">GCash Visa card</option>
                  <option value="unionbank">UnionBank Classic Visa</option>
                  <option value="bdo">BDO debit card</option>
                  <option value="maya">Maya physical card</option>
                  <option value="maribank">MariBank debit card</option>
                </SelectField>
              )}
            </div>
          </PageDialogBody>
          <PageDialogFooter>
            <button type="submit" disabled={saving} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
              {saving ? "Saving..." : editAccount ? "Save account" : "Add account"}
            </button>
            <InlineError>{saveError}</InlineError>
          </PageDialogFooter>
        </form>
      </PageDialog>

      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Delete "${deleting?.data.name ?? ""}"?`}
        description="Its balance leaves your totals. Transactions logged with it stay in your history. This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleting) void handleDelete(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
