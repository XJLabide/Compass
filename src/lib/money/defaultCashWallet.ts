"use client";

import { getDocs, increment, serverTimestamp, setDoc, writeBatch, type Firestore } from "firebase/firestore";

import { accountPath, accountsPath } from "@/lib/db/paths";
import { isLegacySeededAccount } from "@/lib/money/legacyFinanceSeeds";

export const DEFAULT_CASH_WALLET_ID = "default-cash-wallet";

const pendingEnsures = new Map<string, Promise<string | null>>();

export function ensureDefaultCashWallet(
  uid: string,
  currency: string,
  db?: Firestore,
): Promise<string | null> {
  const existing = pendingEnsures.get(uid);
  if (existing) return existing;

  const pending = createOrPromoteCashWallet(uid, currency, db);
  pendingEnsures.set(uid, pending);
  pending
    .finally(() => {
      if (pendingEnsures.get(uid) === pending) pendingEnsures.delete(uid);
    })
    .catch(() => {});
  return pending;
}

async function createOrPromoteCashWallet(
  uid: string,
  currency: string,
  db?: Firestore,
): Promise<string | null> {
  const snapshot = await getDocs(accountsPath(uid, db));
  const accounts = snapshot.docs.flatMap((account) => {
    const data = account.data();
    return isLegacySeededAccount(data) ? [] : [{ id: account.id, data }];
  });
  const existingDefault = accounts.find(
    (account) => account.data.type === "cash" && account.data.isDefaultCashWallet,
  ) ?? accounts.find((account) => account.id === DEFAULT_CASH_WALLET_ID);
  if (existingDefault) {
    const needsPromotion =
      !existingDefault.data.isDefaultCashWallet ||
      existingDefault.data.type !== "cash" ||
      existingDefault.data.cardBrand !== "wallet";
    const otherDefaults = accounts.filter(
      (account) => account.id !== existingDefault.id && account.data.isDefaultCashWallet,
    );
    if (needsPromotion || otherDefaults.length) {
      const batch = writeBatch(accountsPath(uid, db).firestore);
      if (needsPromotion) batch.set(
        accountPath(uid, existingDefault.id, db),
        {
          type: "cash",
          cardBrand: "wallet",
          isDefaultCashWallet: true,
          currency: existingDefault.data.currency || currency,
          ...(typeof existingDefault.data.balanceMinor === "number" ? {} : { balanceMinor: increment(0) }),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      for (const account of otherDefaults) {
        batch.set(accountPath(uid, account.id, db), { isDefaultCashWallet: false }, { merge: true });
      }
      await batch.commit();
    }
    return existingDefault.id;
  }

  const cashAccounts = accounts.filter((account) => account.data.type === "cash");
  if (cashAccounts.length > 1) return null;
  const existingCash = cashAccounts[0];
  if (existingCash) {
    await setDoc(
      accountPath(uid, existingCash.id, db),
      {
        cardBrand: "wallet",
        isDefaultCashWallet: true,
        currency: existingCash.data.currency || currency,
        ...(typeof existingCash.data.balanceMinor === "number" ? {} : { balanceMinor: increment(0) }),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    return existingCash.id;
  }

  await setDoc(
    accountPath(uid, DEFAULT_CASH_WALLET_ID, db),
    {
      name: "Cash Wallet",
      type: "cash",
      cardBrand: "wallet",
      isDefaultCashWallet: true,
      balanceMinor: increment(0),
      currency,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return DEFAULT_CASH_WALLET_ID;
}
