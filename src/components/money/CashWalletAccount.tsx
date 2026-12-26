"use client";

import { Wallet } from "lucide-react";

import AccountTransferActions, { type AccountTransferAction } from "@/components/money/AccountTransferActions";
import type { AccountBalanceDoc } from "@/lib/db/types";
import { formatCurrencyAmount } from "@/lib/money/currency";

export default function CashWalletAccount({
  account,
  userCurrency,
  hideAmounts,
  onEdit,
  onDelete,
  onSetDefault,
  onSelect,
  transferActions = [],
  isDetail = false,
  isHidden = false,
}: {
  account: AccountBalanceDoc;
  userCurrency: string;
  hideAmounts: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onSetDefault?: () => void;
  onSelect: (originRect: DOMRect) => void;
  transferActions?: AccountTransferAction[];
  isDetail?: boolean;
  isHidden?: boolean;
}) {
  const isDefaultWallet = Boolean(account.isDefaultCashWallet);

  const cardFace = (
      <div className={`relative isolate aspect-[1.62] overflow-hidden rounded-[20px] bg-[linear-gradient(145deg,#245b3f_0%,#17452f_55%,#103522_100%)] shadow-[0_18px_30px_-18px_rgba(0,0,0,0.82)] ${isDetail ? "" : "transition-transform duration-300 ease-out group-hover:-translate-y-1 motion-reduce:transform-none motion-reduce:transition-none"}`}>
        <svg
          aria-hidden="true"
          viewBox="0 0 360 210"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <g transform="rotate(-7 266 62)" opacity="0.9">
            <rect x="203" y="10" width="111" height="78" rx="8" fill="#b6df9c" />
            <rect x="211" y="18" width="95" height="62" rx="4" fill="none" stroke="#397450" strokeWidth="2" />
            <circle cx="258" cy="49" r="17" fill="none" stroke="#397450" strokeWidth="2" />
            <path d="M225 33h17M225 66h17M274 33h17M274 66h17" stroke="#397450" strokeWidth="2" strokeLinecap="round" />
          </g>
          <g transform="rotate(5 285 67)" opacity="0.82">
            <rect x="228" y="18" width="111" height="78" rx="8" fill="#d0e9ab" />
            <rect x="236" y="26" width="95" height="62" rx="4" fill="none" stroke="#50825a" strokeWidth="2" />
            <circle cx="283" cy="57" r="17" fill="none" stroke="#50825a" strokeWidth="2" />
          </g>
          <path
            d="M174 70h155a18 18 0 0 1 18 18v82a18 18 0 0 1-18 18H192a18 18 0 0 1-18-18V70Z"
            fill="#1d6948"
            stroke="#9ad7ad"
            strokeOpacity="0.64"
            strokeWidth="2"
          />
          <path
            d="M176 103h169v67a18 18 0 0 1-18 18H194a18 18 0 0 1-18-18v-67Z"
            fill="#18563d"
          />
          <path d="M181 108h159" stroke="#9ad7ad" strokeOpacity="0.65" strokeWidth="2" />
          <path d="M187 174h133" stroke="#b5e6c4" strokeOpacity="0.56" strokeWidth="2" strokeDasharray="3 6" strokeLinecap="round" />
          <rect x="285" y="111" width="60" height="40" rx="14" fill="#2b8059" stroke="#a7dfb7" strokeWidth="2" />
          <circle cx="315" cy="131" r="5" fill="#d0f1d8" />
        </svg>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[76%] bg-gradient-to-r from-[#17452f] via-[#17452f]/95 to-transparent" />

        <div className="relative z-10 flex h-full flex-col justify-between p-4 text-white sm:p-5">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-[#b8edc9]">
                <Wallet aria-hidden="true" className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{account.name}</p>
                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-[#c3e6cf]/75">
                  Physical cash
                </p>
              </div>
            </div>
            {isDefaultWallet ? (
              <span className="shrink-0 rounded-full border border-[#a8dfbb]/35 bg-[#0b2c20]/35 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-[#d1f0dc]">
                Default
              </span>
            ) : null}
          </div>

          <div className="max-w-[72%]">
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#c3e6cf]/75">
              Cash in wallet
            </p>
            <p className="mt-1 truncate text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">
              {formatCurrencyAmount(account.balanceMinor / 100, account.currency || userCurrency, 2, hideAmounts)}
            </p>
          </div>
        </div>
      </div>
  );

  return (
    <article className={`group min-w-0 rounded-[20px] ${isHidden ? "invisible" : ""}`}>
      {isDetail ? cardFace : (
        <button
          type="button"
          onClick={(event) => onSelect(event.currentTarget.getBoundingClientRect())}
          aria-label={`Open ${account.name} account details`}
          className="block w-full rounded-[20px] bg-transparent p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950"
        >
          {cardFace}
        </button>
      )}

      {!isDetail ? (
        <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
          <AccountTransferActions actions={transferActions} />
          <div className="ml-auto flex flex-wrap justify-end gap-1.5">
            {!isDefaultWallet && onSetDefault ? (
              <button
                type="button"
                onClick={onSetDefault}
                className="inline-flex h-11 items-center justify-center rounded-lg px-2 text-xs font-medium text-neutral-200 transition-colors hover:bg-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                aria-label={"Set " + account.name + " as default cash wallet"}
              >
                Set as default
              </button>
            ) : null}
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex h-11 items-center justify-center rounded-lg px-2 text-xs font-medium text-muted transition-colors hover:bg-neutral-900 hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title="Edit cash balance"
              aria-label={"Edit " + account.name + " balance"}
            >
              Edit
            </button>
            {!isDefaultWallet ? (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex h-11 items-center justify-center rounded-lg px-2 text-xs font-medium text-muted transition-colors hover:bg-neutral-900 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                title="Delete cash account"
                aria-label={"Delete " + account.name + " account"}
              >
                Delete
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}
