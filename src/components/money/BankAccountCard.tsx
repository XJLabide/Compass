"use client";

import { Wifi } from "lucide-react";
import type { CSSProperties } from "react";

import SpotlightCard from "@/components/SpotlightCard";
import AccountTransferActions, { type AccountTransferAction } from "@/components/money/AccountTransferActions";
import type { AccountBalanceDoc, AccountCardBrand, AccountType } from "@/lib/db/types";
import { formatCurrencyAmount } from "@/lib/money/currency";

type CardBrand = Exclude<AccountCardBrand, "other"> | "generic";
type CardNetwork = "VISA" | "MASTERCARD" | "DEBIT" | "MAYA" | "CASH" | "ACCOUNT";

interface AccountCardTheme {
  brand: CardBrand;
  label: string;
  network: CardNetwork;
  surface: string;
  accent: string;
}

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Checking",
  savings: "Savings",
  emergency: "Emergency",
  cash: "Cash",
  credit: "Credit / debt",
};

const CARD_THEMES: Record<CardBrand, Omit<AccountCardTheme, "brand">> = {
  gotyme: { label: "GoTyme", network: "VISA", surface: "#073940", accent: "#52d9d0" },
  bpi: { label: "BPI", network: "MASTERCARD", surface: "#aa1429", accent: "#f8d58b" },
  gcash: { label: "GCash", network: "VISA", surface: "#0756c7", accent: "#75e4ff" },
  unionbank: { label: "UnionBank", network: "VISA", surface: "#c86c1d", accent: "#ffd18a" },
  bdo: { label: "BDO", network: "DEBIT", surface: "#143d7a", accent: "#eef5ff" },
  maya: { label: "Maya", network: "MAYA", surface: "#10171d", accent: "#a7e23a" },
  maribank: { label: "MariBank", network: "DEBIT", surface: "#df7827", accent: "#ffd487" },
  wallet: { label: "Cash Wallet", network: "CASH", surface: "#164b37", accent: "#a1e4b8" },
  generic: { label: "Account", network: "ACCOUNT", surface: "#222a31", accent: "#78d9a8" },
};

export function guessAccountCardBrand(name: string): AccountCardBrand {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normalized.includes("gotyme")) return "gotyme";
  if (normalized.includes("gcash")) return "gcash";
  if (normalized.includes("unionbank")) return "unionbank";
  if (normalized.includes("bpi")) return "bpi";
  if (normalized.includes("bdo")) return "bdo";
  if (normalized.includes("maya")) return "maya";
  if (normalized.includes("maribank") || normalized.includes("seabank")) return "maribank";
  return "other";
}

function getAccountCardTheme(account: AccountBalanceDoc): AccountCardTheme {
  if (account.isDefaultCashWallet || account.type === "cash" || account.cardBrand === "wallet") {
    return { brand: "wallet", ...CARD_THEMES.wallet };
  }
  const brand = account.cardBrand ?? guessAccountCardBrand(account.name);
  if (brand === "other") {
    return {
      brand: "generic",
      ...CARD_THEMES.generic,
      label: account.name.trim() || CARD_THEMES.generic.label,
    };
  }
  return { brand, ...CARD_THEMES[brand] };
}

function getAccountCardLabel(name: string, theme: AccountCardTheme, accountType: string): string {
  if (theme.brand === "generic") return name;
  const label = name.replace(new RegExp(theme.label, "i"), "").replace(/^[\s\-:|]+/, "").trim();
  return label || accountType + " account";
}

function BankCardArtwork({ theme }: { theme: AccountCardTheme }) {
  if (theme.brand === "wallet") {
    return (
      <svg aria-hidden="true" viewBox="0 0 240 160" className="pointer-events-none absolute inset-0 h-full w-full">
        <rect x="63" y="24" width="110" height="48" rx="8" fill="#7ccf98" opacity="0.95" />
        <circle cx="119" cy="48" r="13" fill="#2b855d" opacity="0.65" />
        <path d="M38 61c0-10 8-18 18-18h126c10 0 18 8 18 18v56c0 11-8 19-18 19H56c-10 0-18-8-18-19V61Z" fill="#1c684b" stroke="#a1e4b8" strokeWidth="3" />
        <path d="M38 74h162v43c0 11-8 19-18 19H56c-10 0-18-8-18-19V74Z" fill="#14583f" />
        <path d="M151 76h50v34c0 7-6 13-13 13h-37c-7 0-13-6-13-13V89c0-7 6-13 13-13Z" fill="#2b8059" stroke="#a1e4b8" strokeWidth="2" />
        <circle cx="177" cy="96" r="4" fill="#c3f1ce" />
        <path d="M64 104h68" stroke="#a1e4b8" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
      </svg>
    );
  }

  if (theme.brand === "gotyme") {
    const stripeWidths = ["100%", "88%", "76%", "64%", "52%"];
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -right-9 top-[24%] flex w-[142%] -rotate-[56deg] flex-col gap-2 opacity-35">
          {stripeWidths.map((width) => (
            <span key={width} className="h-1 rounded-full" style={{ width, backgroundColor: theme.accent }} />
          ))}
        </div>
      </div>
    );
  }

  if (theme.brand === "bpi") {
    return (
      <svg aria-hidden="true" viewBox="0 0 240 160" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full opacity-20">
        <g fill="none" stroke={theme.accent} strokeWidth="1.25">
          <path d="M52-10C110 12 52 38 110 60s0 48 58 70 0 44 58 66" />
          <path d="M82-10C140 12 82 38 140 60s0 48 58 70 0 44 58 66" />
          <path d="M112-10C170 12 112 38 170 60s0 48 58 70 0 44 58 66" />
          <path d="M142-10C200 12 142 38 200 60s0 48 58 70 0 44 58 66" />
          <path d="M220-10C162 12 220 38 162 60s0 48-58 70 0 44-58 66" />
          <path d="M190-10C132 12 190 38 132 60s0 48-58 70 0 44-58 66" />
          <path d="M160-10C102 12 160 38 102 60s0 48-58 70 0 44-58 66" />
        </g>
      </svg>
    );
  }

  if (theme.brand === "gcash") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="absolute -right-10 -top-5 h-36 w-36 rounded-full border-[14px] opacity-20" style={{ borderColor: theme.accent }} />
        <span className="absolute -bottom-6 -left-8 h-28 w-28 rounded-full border-[12px] opacity-15" style={{ borderColor: theme.accent }} />
      </div>
    );
  }

  if (theme.brand === "unionbank") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="absolute -right-7 -top-7 h-28 w-20 rotate-[24deg] rounded-xl bg-[#ffcb84]/20" />
        <span className="absolute -bottom-10 -left-8 h-32 w-24 rotate-[24deg] rounded-xl bg-black/10" />
        <span className="absolute left-[-25%] top-[42%] h-1.5 w-[150%] rotate-[-40deg] bg-[#ffe0ad]/35" />
      </div>
    );
  }

  if (theme.brand === "bdo") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="absolute -right-8 -top-8 h-32 w-32 rounded-full border-[17px] border-white/10" />
        <span className="absolute bottom-5 right-[-25%] h-1 w-[145%] rotate-[-42deg] bg-[#eb3746]/75" />
        <span className="absolute bottom-1 right-[-18%] h-1 w-[135%] rotate-[-42deg] bg-white/55" />
      </div>
    );
  }

  if (theme.brand === "maya") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="absolute -right-12 -top-8 h-40 w-40 rounded-full border-[16px] opacity-20" style={{ borderColor: theme.accent }} />
        <span className="absolute -bottom-12 -left-7 h-32 w-24 rotate-[28deg] rounded-2xl opacity-20" style={{ backgroundColor: theme.accent }} />
      </div>
    );
  }

  if (theme.brand === "maribank") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="absolute -right-9 -top-9 h-36 w-28 rotate-[27deg] rounded-full border-[18px] border-[#ffd487]/25" />
        <span className="absolute -bottom-10 -left-8 h-36 w-28 rotate-[27deg] rounded-full border-[18px] border-black/10" />
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full border-[16px] border-white/5">
      <span className="absolute inset-4 rounded-full border border-white/10" />
    </div>
  );
}

function CardChip() {
  return (
    <svg aria-hidden="true" viewBox="0 0 44 32" className="h-8 w-11 shrink-0">
      <rect x="1" y="1" width="42" height="30" rx="6" fill="#d8c38f" />
      <g fill="none" stroke="#736448" strokeWidth="1">
        <path d="M15 1v30M29 1v30M1 10h14M1 22h14M29 10h14M29 22h14" />
        <path d="M15 10h14v12H15z" />
      </g>
    </svg>
  );
}

function CardNetworkMark({ network }: { network: CardNetwork }) {
  if (network === "MASTERCARD") {
    return (
      <span aria-label="Mastercard" className="relative flex h-6 w-10 items-center justify-center">
        <span aria-hidden="true" className="absolute left-1 h-5 w-5 rounded-full bg-[#eb001b]" />
        <span aria-hidden="true" className="absolute right-1 h-5 w-5 rounded-full bg-[#f79e1b] mix-blend-screen" />
        <span className="sr-only">Mastercard</span>
      </span>
    );
  }

  return (
    <span className="text-sm font-black italic tracking-tight text-white">
      {network}
    </span>
  );
}

export default function BankAccountCard({
  account,
  userCurrency,
  hideAmounts,
  onEdit,
  onDelete,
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
  onSelect: (originRect: DOMRect) => void;
  transferActions?: AccountTransferAction[];
  isDetail?: boolean;
  isHidden?: boolean;
}) {
  const theme = getAccountCardTheme(account);
  const accountType = ACCOUNT_TYPE_LABELS[account.type];
  const displayAccountName = getAccountCardLabel(account.name, theme, accountType);
  const balance = account.balanceMinor / 100;

  const cardFace = (
      <SpotlightCard
        theme="dark"
        spotlightColor={theme.accent}
        intensity={0.12}
        spotlightSize={240}
        softness={0.58}
        shape="circle"
        borderGlow={0.24}
        proximity={0}
        smoothing={0.26}
        grain={0}
        ambient={false}
        flare={false}
        className={isDetail ? "!rounded-2xl !p-0" : "!rounded-2xl !p-0 transition-transform duration-300 ease-out [transform:perspective(1100px)_rotateX(2deg)_rotateY(-3deg)] group-hover:[transform:perspective(1100px)_rotateX(0deg)_rotateY(0deg)_translateY(-4px)] motion-reduce:transform-none motion-reduce:transition-none"}
        style={
          {
            "--spotlight-card-surface": theme.surface,
            "--spotlight-card-border": "rgba(255,255,255,0.18)",
            "--spotlight-card-shadow": "0 18px 30px -18px rgba(0,0,0,0.82)",
          } as CSSProperties
        }
      >
        <BankCardArtwork theme={theme} />
        <div className="relative z-[2] flex aspect-[1.62] flex-col justify-between p-4 text-white sm:p-5">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/70">
                {theme.label}
              </p>
              <h3 className="mt-1 truncate text-base font-semibold tracking-tight">
                {displayAccountName}
              </h3>
            </div>
            <span className="shrink-0 rounded-full border border-white/20 bg-black/10 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-white/80">
              {accountType}
            </span>
          </div>

          <div className="flex items-center justify-between">
            {theme.brand === "wallet" ? (
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#a1e4b8]">
                Cash at hand
              </span>
            ) : (
              <>
                <CardChip />
                <Wifi aria-hidden="true" className="h-5 w-5 rotate-90 text-white/80" />
              </>
            )}
          </div>

          <div className="flex min-w-0 items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/65">
                Account balance
              </p>
              <p className="mt-1 truncate text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">
                {formatCurrencyAmount(balance, userCurrency, 2, hideAmounts)}
              </p>
            </div>
            <CardNetworkMark network={theme.network} />
          </div>
        </div>
      </SpotlightCard>
  );

  return (
    <article className={`group min-w-0 rounded-2xl ${isHidden ? "invisible" : ""}`}>
      {isDetail ? cardFace : (
        <button
          type="button"
          onClick={(event) => onSelect(event.currentTarget.getBoundingClientRect())}
          aria-label={`Open ${account.name} account details`}
          className="block w-full rounded-2xl bg-transparent p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950"
        >
          {cardFace}
        </button>
      )}

      {!isDetail ? (
        <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
          <AccountTransferActions actions={transferActions} />
          <div className="ml-auto flex gap-1.5">
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex h-11 items-center justify-center rounded-lg px-2 text-xs font-medium text-muted transition-colors hover:bg-neutral-900 hover:text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title="Edit account balance"
              aria-label={"Edit " + account.name + " balance"}
            >
              Edit
            </button>
            {account.isDefaultCashWallet ? (
              <span className="inline-flex h-11 items-center rounded-lg px-2 text-xs font-medium text-[#a1e4b8]">
                Default wallet
              </span>
            ) : (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex h-11 items-center justify-center rounded-lg px-2 text-xs font-medium text-muted transition-colors hover:bg-neutral-900 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                title="Delete account"
                aria-label={"Delete " + account.name + " account"}
              >
                Delete
              </button>
            )}
          </div>
        </div>
      ) : null}
    </article>
  );
}
