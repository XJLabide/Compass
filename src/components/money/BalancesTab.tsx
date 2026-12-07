"use client";

import { useEffect, useState } from "react";
import { addDoc, deleteDoc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { Plus, Wallet } from "lucide-react";

import { accountPath, accountsPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, AccountCardBrand, AccountType } from "@/lib/db/types";
import CompassLoader from "@/components/ui/CompassLoader";
import BankAccountCard, { guessAccountCardBrand } from "@/components/money/BankAccountCard";
import {
  FINANCE_HERO_BACKGROUND_STYLE,
  FINANCE_HERO_CARD_CLASS,
} from "@/components/money/financeHeroStyles";
import { formatCurrencyAmount, getCurrencySymbol } from "@/lib/money/currency";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";

export interface AccountRow {
  id: string;
  data: AccountBalanceDoc;
}

export default function BalancesTab({
  uid,
  userCurrency = "PHP",
  hideAmounts = false,
}: {
  uid: string;
  userCurrency?: string;
  hideAmounts?: boolean;
}) {
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<AccountRow | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("checking");
  const [cardBrand, setCardBrand] = useState<AccountCardBrand | "">("");
  const [balance, setBalance] = useState("");
  const [saving, setSaving] = useState(false);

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
        setAccounts(rows);
      },
      (err) => {
        setAccountsError(err.message);
        setAccounts([]);
      },
    );
    return unsub;
  }, [uid, userCurrency]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !name || !cardBrand) return;
    setSaving(true);

    try {
      const num = parseFloat(balance);
      const balanceMinor = Number.isFinite(num) ? Math.round(num * 100) : 0;

      if (editAccount) {
        await setDoc(
          accountPath(uid, editAccount.id),
          {
            name: name.trim(),
            type,
            cardBrand,
            balanceMinor,
            currency: userCurrency,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } else {
        await addDoc(accountsPath(uid), {
          name: name.trim(),
          type,
          cardBrand,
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
    if (!uid) return;
    try {
      await deleteDoc(accountPath(uid, id));
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to delete account:", err);
    }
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
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {accounts.map((acc) => (
            <BankAccountCard
              key={acc.id}
              account={acc.data}
              userCurrency={userCurrency}
              hideAmounts={hideAmounts}
              onEdit={() => {
                setEditAccount(acc);
                setName(acc.data.name);
                setType(acc.data.type);
                setCardBrand(acc.data.cardBrand ?? guessAccountCardBrand(acc.data.name));
                setBalance((acc.data.balanceMinor / 100).toString());
                setModalOpen(true);
              }}
              onDelete={() => handleDelete(acc.id)}
            />
          ))}
        </div>
      )}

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
                    onChange={(e) => setType(e.target.value as AccountType)}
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
                  <label htmlFor="account-card-brand" className="text-xs font-medium text-muted">Card design</label>
                  <select
                    id="account-card-brand"
                    required
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value as AccountCardBrand | "")}
                    className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="" disabled>Select a card</option>
                    <option value="other">Other / generic card</option>
                    <option value="gotyme">GoTyme Visa debit</option>
                    <option value="bpi">BPI Debit Mastercard</option>
                    <option value="gcash">GCash Visa card</option>
                    <option value="unionbank">UnionBank Go Rewards Visa</option>
                  </select>
                  <p className="mt-1 text-[11px] text-muted">Choose the artwork shown for this account.</p>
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
