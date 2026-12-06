"use client";

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { onSnapshot } from "firebase/firestore";
import {
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Layers,
  List,
  PieChart,
  RefreshCw,
  Scale,
  TrendingUp,
  Wallet,
} from "lucide-react";

import SpotlightCard from "@/components/SpotlightCard";
import CompassLoader from "@/components/ui/CompassLoader";
import { accountsPath, portfolioPath } from "@/lib/db/paths";
import type { AccountBalanceDoc, PortfolioHoldingDoc } from "@/lib/db/types";
import { formatCurrencyAmount } from "@/lib/money/currency";
import {
  isLegacySeededAccount,
  isLegacySeededPortfolioHolding,
} from "@/lib/money/legacyFinanceSeeds";

type AccountRow = { id: string; data: AccountBalanceDoc };
type HoldingRow = { id: string; data: PortfolioHoldingDoc };

type MarketQuote = {
  price: number;
  currency?: string;
  isFallback?: boolean;
};

type MarketDataResponse = {
  quotes?: Record<string, MarketQuote>;
  usdRates?: Record<string, number>;
};

type PositionValue = {
  amount: number;
  currency: string;
  estimated: boolean;
};

interface NetWorthSummary {
  accountAssets: number | null;
  debts: number | null;
  investments: number | null;
  assets: number | null;
  netWorth: number | null;
  savedValuations: number;
  unpricedPositions: number;
  missingExchangeRates: number;
  hasData: boolean;
}

const SPOTLIGHT_CARD_STYLE = {
  "--spotlight-card-surface": "#111113",
  "--spotlight-card-border": "rgba(42, 42, 49, 0.92)",
  "--spotlight-card-shadow": "none",
} as CSSProperties;

function FinanceCard({
  children,
  className = "",
  contentClassName = "",
  ambient = false,
}: {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  ambient?: boolean;
}) {
  return (
    <SpotlightCard
      theme="dark"
      spotlightColor="#00ff4e"
      intensity={0.15}
      spotlightSize={240}
      softness={0.55}
      shape="circle"
      borderGlow={0.4}
      proximity={0}
      smoothing={0.3}
      grain={0}
      ambient={ambient}
      flare={false}
      className={"!rounded-xl !p-0 !shadow-none " + className}
      style={SPOTLIGHT_CARD_STYLE}
    >
      <div className={"relative z-[2] h-full " + contentClassName}>{children}</div>
    </SpotlightCard>
  );
}

function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function convertToReportingCurrency(
  amount: number,
  sourceCurrency: string,
  reportingCurrency: string,
  usdRates: Record<string, number>,
): number | null {
  const source = sourceCurrency.trim().toUpperCase();
  const target = reportingCurrency.trim().toUpperCase();
  if (!source || !target || !Number.isFinite(amount)) return null;
  if (source === target) return amount;

  const sourcePerUsd = source === "USD" ? 1 : usdRates[source];
  const targetPerUsd = target === "USD" ? 1 : usdRates[target];
  if (
    !Number.isFinite(sourcePerUsd) ||
    !Number.isFinite(targetPerUsd) ||
    sourcePerUsd <= 0 ||
    targetPerUsd <= 0
  ) {
    return null;
  }

  return roundMoney((amount / sourcePerUsd) * targetPerUsd);
}

function getSavedUsdValue(holding: HoldingRow): number | null {
  const values = [holding.data.usdAmount, holding.data.totalAmount];
  const validValues = values.filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value) && value >= 0,
  );
  return validValues.find((value) => value > 0) ?? validValues[0] ?? null;
}

function getPositionValue(
  holding: HoldingRow,
  quote: MarketQuote | undefined,
): PositionValue | null {
  const { data } = holding;
  const savedUsdValue = getSavedUsdValue(holding);

  if (data.category === "cash") {
    return savedUsdValue === null
      ? null
      : { amount: savedUsdValue, currency: "USD", estimated: false };
  }

  if (data.category === "other") {
    return savedUsdValue === null
      ? null
      : { amount: savedUsdValue, currency: "USD", estimated: true };
  }

  const shares = data.shares ?? 0;
  if (
    quote?.isFallback === false &&
    Number.isFinite(quote.price) &&
    quote.price > 0 &&
    Number.isFinite(shares) &&
    shares > 0
  ) {
    return {
      amount: shares * quote.price,
      currency: quote.currency || "USD",
      estimated: false,
    };
  }

  return savedUsdValue !== null && savedUsdValue > 0
    ? { amount: savedUsdValue, currency: "USD", estimated: true }
    : null;
}

function formatCheckedTime(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default function NetWorthTab({
  uid,
  userCurrency,
  hideAmounts,
  onOpenAccounts,
  onOpenInvestments,
}: {
  uid: string;
  userCurrency: string;
  hideAmounts: boolean;
  onOpenAccounts: () => void;
  onOpenInvestments: () => void;
}) {
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [holdings, setHoldings] = useState<HoldingRow[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [holdingsError, setHoldingsError] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>({});
  const [usdRates, setUsdRates] = useState<Record<string, number>>({ USD: 1 });
  const [marketDataError, setMarketDataError] = useState<string | null>(null);
  const [marketDataLoaded, setMarketDataLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);

  useEffect(() => {
    setAccounts(null);
    setAccountsError(null);
    const unsubscribe = onSnapshot(
      accountsPath(uid),
      (snapshot) => {
        const rows = snapshot.docs.flatMap((doc) => {
          const data = doc.data();
          return isLegacySeededAccount(data) ? [] : [{ id: doc.id, data }];
        });
        setAccounts(rows);
        setAccountsError(null);
      },
      (error) => {
        setAccounts([]);
        setAccountsError(error.message);
      },
    );
    return unsubscribe;
  }, [uid]);

  useEffect(() => {
    setHoldings(null);
    setHoldingsError(null);
    const unsubscribe = onSnapshot(
      portfolioPath(uid),
      (snapshot) => {
        const rows = snapshot.docs.flatMap((doc) => {
          const data = doc.data();
          return isLegacySeededPortfolioHolding(data)
            ? []
            : [{ id: doc.id, data }];
        });
        setHoldings(rows);
        setHoldingsError(null);
      },
      (error) => {
        setHoldings([]);
        setHoldingsError(error.message);
      },
    );
    return unsubscribe;
  }, [uid]);

  const quoteSymbols = useMemo(() => {
    if (!holdings) return [];
    return Array.from(
      new Set(
        holdings
          .filter(
            ({ data }) =>
              data.category !== "cash" &&
              data.category !== "other" &&
              (data.shares ?? 0) > 0,
          )
          .map(({ data }) => data.ticker.trim().toUpperCase())
          .filter(Boolean),
      ),
    );
  }, [holdings]);
  const quoteSymbolKey = quoteSymbols.join(",");
  const needsMarketData = useMemo(() => {
    if (!accounts || !holdings) return false;
    const hasCrossCurrencyAccount = accounts.some(
      ({ data }) =>
        (data.currency || userCurrency).toUpperCase() !== userCurrency.toUpperCase(),
    );
    const hasUsdHoldings =
      userCurrency.toUpperCase() !== "USD" &&
      holdings.some((holding) => getSavedUsdValue(holding) !== null);
    return quoteSymbolKey.length > 0 || hasCrossCurrencyAccount || hasUsdHoldings;
  }, [accounts, holdings, quoteSymbolKey, userCurrency]);

  useEffect(() => {
    if (!accounts || !holdings) return;

    if (!needsMarketData) {
      setMarketDataLoaded(true);
      setRefreshing(false);
      setMarketDataError(null);
      setLastCheckedAt(null);
      return;
    }

    const controller = new AbortController();
    setRefreshing(true);
    setMarketDataError(null);

    const query = quoteSymbolKey
      ? "?symbols=" + encodeURIComponent(quoteSymbolKey)
      : "";

    void fetch("/api/finance/quote" + query, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Market data request failed.");
        return (await response.json()) as MarketDataResponse;
      })
      .then((data) => {
        setQuotes(data.quotes ?? {});
        setUsdRates({ USD: 1, ...(data.usdRates ?? {}) });
        setLastCheckedAt(new Date());
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setMarketDataError(
          error instanceof Error ? error.message : "Could not refresh market data.",
        );
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        setMarketDataLoaded(true);
        setRefreshing(false);
      });

    return () => controller.abort();
  }, [accounts, holdings, needsMarketData, quoteSymbolKey, refreshKey]);

  const summary = useMemo<NetWorthSummary | null>(() => {
    if (!accounts || !holdings || !marketDataLoaded) return null;

    let accountAssets = 0;
    let debts = 0;
    let accountRateMisses = 0;
    for (const account of accounts) {
      const converted = convertToReportingCurrency(
        account.data.balanceMinor / 100,
        account.data.currency || userCurrency,
        userCurrency,
        usdRates,
      );
      if (converted === null) {
        accountRateMisses += 1;
      } else if (converted < 0) {
        debts += Math.abs(converted);
      } else {
        accountAssets += converted;
      }
    }

    let investments = 0;
    let savedValuations = 0;
    let unpricedPositions = 0;
    let investmentRateMisses = 0;
    for (const holding of holdings) {
      const quote = quotes[holding.data.ticker.trim().toUpperCase()];
      const position = getPositionValue(holding, quote);
      if (!position) {
        unpricedPositions += 1;
        continue;
      }
      const converted = convertToReportingCurrency(
        position.amount,
        position.currency,
        userCurrency,
        usdRates,
      );
      if (converted === null) {
        investmentRateMisses += 1;
        continue;
      }
      investments += converted;
      if (position.estimated) savedValuations += 1;
    }

    const accountsComplete = !accountsError && accountRateMisses === 0;
    const investmentsComplete =
      !holdingsError && unpricedPositions === 0 && investmentRateMisses === 0;
    const accountAssetsTotal = accountsComplete ? roundMoney(accountAssets) : null;
    const debtTotal = accountsComplete ? roundMoney(debts) : null;
    const investmentTotal = investmentsComplete ? roundMoney(investments) : null;
    const assetsTotal =
      accountAssetsTotal !== null && investmentTotal !== null
        ? roundMoney(accountAssetsTotal + investmentTotal)
        : null;

    return {
      accountAssets: accountAssetsTotal,
      debts: debtTotal,
      investments: investmentTotal,
      assets: assetsTotal,
      netWorth:
        assetsTotal !== null && debtTotal !== null
          ? roundMoney(assetsTotal - debtTotal)
          : null,
      savedValuations,
      unpricedPositions,
      missingExchangeRates: accountRateMisses + investmentRateMisses,
      hasData: accounts.length > 0 || holdings.length > 0,
    };
  }, [
    accounts,
    accountsError,
    holdings,
    holdingsError,
    marketDataLoaded,
    quotes,
    usdRates,
    userCurrency,
  ]);

  if (!summary) {
    return <CompassLoader mode="card" size="lg" label="Calculating net worth..." />;
  }

  const formatAmount = (amount: number | null, negative = false) =>
    amount === null
      ? "—"
      : formatCurrencyAmount(
          negative ? -amount : amount,
          userCurrency,
          2,
          hideAmounts,
        );
  const missingNotes = [
    summary.unpricedPositions > 0
      ? summary.unpricedPositions +
        " investment position" +
        (summary.unpricedPositions === 1 ? " needs" : "s need") +
        " a price"
      : null,
    summary.missingExchangeRates > 0
      ? "exchange rates are missing for " +
        summary.missingExchangeRates +
        " amount" +
        (summary.missingExchangeRates === 1 ? "" : "s")
      : null,
  ].filter((note): note is string => note !== null);
  const checkedTime = lastCheckedAt ? formatCheckedTime(lastCheckedAt) : null;
  const grossBalance =
    summary.assets !== null && summary.debts !== null
      ? summary.assets + summary.debts
      : 0;
  const canShowBalanceMix =
    summary.assets !== null && summary.debts !== null && grossBalance > 0;
  const assetsShare = canShowBalanceMix
    ? (summary.assets! / grossBalance) * 100
    : 0;
  const debtsShare = canShowBalanceMix
    ? (summary.debts! / grossBalance) * 100
    : 0;
  const allocationAvailable =
    summary.accountAssets !== null &&
    summary.investments !== null &&
    summary.assets !== null;
  const balanceImageLabel =
    "Balance sheet: assets " +
    formatAmount(summary.assets) +
    ", debts " +
    formatAmount(summary.debts, true);
  const allocationTotal =
    summary.accountAssets !== null && summary.investments !== null
      ? summary.accountAssets + summary.investments
      : null;
  const accountAllocationShare =
    allocationTotal !== null && allocationTotal > 0
      ? (summary.accountAssets ?? 0) / allocationTotal
      : 0;
  const investmentAllocationShare =
    allocationTotal !== null && allocationTotal > 0
      ? (summary.investments ?? 0) / allocationTotal
      : 0;
  const accountAllocationPercent =
    allocationTotal !== null && allocationTotal > 0
      ? (accountAllocationShare * 100).toFixed(1) + "%"
      : "—";
  const investmentAllocationPercent =
    allocationTotal !== null && allocationTotal > 0
      ? (investmentAllocationShare * 100).toFixed(1) + "%"
      : "—";
  const donutCircumference = 2 * Math.PI * 52;
  const accountArcLength = donutCircumference * accountAllocationShare;
  const investmentArcLength = donutCircumference * investmentAllocationShare;

  return (
    <div className="space-y-4">
      {accountsError || holdingsError ? (
        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          Could not load all balances. Net worth is unavailable until the data reconnects.
        </div>
      ) : null}

      <FinanceCard ambient contentClassName="grid gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-center">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <Scale aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-neutral-100">Net worth</h2>
                <p className="mt-1 text-sm text-muted">Account assets and investments, less debts.</p>
              </div>
            </div>
            {needsMarketData ? (
              <button
                type="button"
                onClick={() => setRefreshKey((key) => key + 1)}
                disabled={refreshing}
                aria-label="Refresh net worth prices and exchange rates"
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium text-neutral-200 transition-colors hover:border-neutral-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw aria-hidden="true" className={"h-4 w-4 " + (refreshing ? "animate-spin" : "")} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            ) : null}
          </div>
          <p className={"mt-5 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl " + (summary.netWorth !== null && summary.netWorth < 0 ? "text-rose-300" : "text-neutral-100")}>
            {formatAmount(summary.netWorth)}
          </p>
          <p className="mt-2 text-sm text-muted">Reporting in {userCurrency}</p>
          {checkedTime ? (
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted">
              <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 text-emerald-300" />
              Market data checked {checkedTime}
            </p>
          ) : null}
        </div>

        <div className="min-w-0 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold text-neutral-100">Assets vs debt</h3>
            <span className="text-xs text-muted">{userCurrency}</span>
          </div>
          {canShowBalanceMix ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-4">
                <div className="min-w-0">
                  <p className="text-xs text-muted">Assets</p>
                  <p className="mt-1 truncate text-base font-semibold tabular-nums text-emerald-300">
                    {formatAmount(summary.assets)}
                  </p>
                </div>
                <div className="min-w-0 text-right">
                  <p className="text-xs text-muted">Debts</p>
                  <p className="mt-1 truncate text-base font-semibold tabular-nums text-rose-300">
                    {formatAmount(summary.debts, true)}
                  </p>
                </div>
              </div>
              <div
                role="img"
                aria-label={balanceImageLabel}
                className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-neutral-800"
              >
                <div
                  aria-hidden="true"
                  className="h-full bg-emerald-400"
                  style={{ width: assetsShare + "%" }}
                />
                <div
                  aria-hidden="true"
                  className="h-full bg-rose-400"
                  style={{ width: debtsShare + "%" }}
                />
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted">
                <span>Assets {assetsShare.toFixed(0)}%</span>
                <span>Debt {debtsShare.toFixed(0)}%</span>
              </div>
            </>
          ) : (
            <p className="mt-4 text-sm text-muted">
              {summary.netWorth === null
                ? "Balance mix is unavailable while prices or exchange rates are missing."
                : "Add accounts or investments to see your current balance mix."}
            </p>
          )}
        </div>
      </FinanceCard>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.65fr)]">
        <FinanceCard contentClassName="h-full p-4 sm:p-5">
          <div className="flex items-start gap-2.5">
            <PieChart aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-neutral-100">Asset allocation</h3>
              <p className="mt-1 text-sm text-muted">Share of total assets by category.</p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-[128px_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[144px_minmax(0,1fr)] sm:gap-4">
            <svg
              role="img"
              aria-label={"Asset allocation for " + formatAmount(summary.assets)}
              viewBox="0 0 144 144"
              className="h-32 w-32 shrink-0 text-neutral-100 sm:h-36 sm:w-36"
            >
              <circle cx="72" cy="72" r="52" fill="none" stroke="#27272a" strokeWidth="16" />
              {allocationTotal !== null && allocationTotal > 0 ? (
                <>
                  <circle
                    cx="72"
                    cy="72"
                    r="52"
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="16"
                    strokeDasharray={accountArcLength + " " + (donutCircumference - accountArcLength)}
                    transform="rotate(-90 72 72)"
                  />
                  <circle
                    cx="72"
                    cy="72"
                    r="52"
                    fill="none"
                    stroke="#78d9a8"
                    strokeWidth="16"
                    strokeDasharray={investmentArcLength + " " + (donutCircumference - investmentArcLength)}
                    strokeDashoffset={-accountArcLength}
                    transform="rotate(-90 72 72)"
                  />
                </>
              ) : null}
              <text x="72" y="67" textAnchor="middle" className="fill-neutral-100 text-[11px] font-semibold">
                {formatAmount(summary.assets)}
              </text>
              <text x="72" y="88" textAnchor="middle" className="fill-muted text-[11px]">
                Total assets
              </text>
            </svg>

            <div className="min-w-0 divide-y divide-border">
              <div className="py-2 first:pt-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm bg-cyan-400" />
                  <span className="min-w-0 flex-1 truncate text-sm text-neutral-200">Account assets</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{accountAllocationPercent}</span>
                </div>
                <p className="mt-1 pl-[18px] text-sm font-semibold tabular-nums text-neutral-100">
                  {formatAmount(summary.accountAssets)}
                </p>
              </div>
              <div className="py-2 last:pb-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm bg-[#78d9a8]" />
                  <span className="min-w-0 flex-1 truncate text-sm text-neutral-200">Investments</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{investmentAllocationPercent}</span>
                </div>
                <p className="mt-1 pl-[18px] text-sm font-semibold tabular-nums text-neutral-100">
                  {formatAmount(summary.investments)}
                </p>
              </div>
            </div>
          </div>
          {!allocationAvailable ? (
            <p role="status" className="mt-4 text-sm text-muted">
              Allocation is incomplete while values or exchange rates are missing.
            </p>
          ) : null}
        </FinanceCard>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 min-[480px]:grid-cols-3">
            <FinanceCard contentClassName="p-3 sm:p-4">
              <div className="flex items-center gap-2 text-xs text-muted">
                <Layers aria-hidden="true" className="h-4 w-4 shrink-0 text-cyan-300" />
                <span>Assets</span>
              </div>
              <p className="mt-2 truncate text-sm font-semibold tabular-nums text-neutral-100">
                {formatAmount(summary.assets)}
              </p>
            </FinanceCard>
            <FinanceCard contentClassName="p-3 sm:p-4">
              <div className="flex items-center gap-2 text-xs text-muted">
                <TrendingUp aria-hidden="true" className="h-4 w-4 shrink-0 text-[#78d9a8]" />
                <span>Investments</span>
              </div>
              <p className="mt-2 truncate text-sm font-semibold tabular-nums text-neutral-100">
                {formatAmount(summary.investments)}
              </p>
            </FinanceCard>
            <FinanceCard className="col-span-2 min-[480px]:col-span-1" contentClassName="p-3 sm:p-4">
              <div className="flex items-center gap-2 text-xs text-muted">
                <CreditCard aria-hidden="true" className="h-4 w-4 shrink-0 text-rose-300" />
                <span>Debt</span>
              </div>
              <p className="mt-2 truncate text-sm font-semibold tabular-nums text-neutral-100">
                {formatAmount(summary.debts, true)}
              </p>
            </FinanceCard>
          </div>

          <FinanceCard contentClassName="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <List aria-hidden="true" className="h-4 w-4 text-accent" />
                <h3 className="text-base font-semibold text-neutral-100">Breakdown</h3>
              </div>
              <span className="inline-flex shrink-0 items-center gap-2 rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs text-neutral-200">
                <span>Total assets</span>
                <span className="font-semibold tabular-nums">{formatAmount(summary.assets)}</span>
              </span>
            </div>

            <div className="mt-3 divide-y divide-border">
              <button
                type="button"
                onClick={onOpenAccounts}
                aria-label="View account assets"
                className="grid min-h-12 w-full grid-cols-[18px_minmax(0,1fr)_auto_16px] items-center gap-3 py-3 text-left text-sm transition-colors hover:bg-neutral-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
              >
                <Wallet aria-hidden="true" className="h-4 w-4 text-muted" />
                <span className="text-neutral-200">Account assets</span>
                <span className="text-right font-medium tabular-nums text-neutral-100">{formatAmount(summary.accountAssets)}</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4 text-muted" />
              </button>
              <button
                type="button"
                onClick={onOpenInvestments}
                aria-label="View investments"
                className="grid min-h-12 w-full grid-cols-[18px_minmax(0,1fr)_auto_16px] items-center gap-3 py-3 text-left text-sm transition-colors hover:bg-neutral-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
              >
                <TrendingUp aria-hidden="true" className="h-4 w-4 text-muted" />
                <span className="text-neutral-200">Investments</span>
                <span className="text-right font-medium tabular-nums text-neutral-100">{formatAmount(summary.investments)}</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4 text-muted" />
              </button>
              <button
                type="button"
                onClick={onOpenAccounts}
                aria-label="View credit and debt accounts"
                className="grid min-h-12 w-full grid-cols-[18px_minmax(0,1fr)_auto_16px] items-center gap-3 py-3 text-left text-sm transition-colors hover:bg-neutral-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
              >
                <CreditCard aria-hidden="true" className="h-4 w-4 text-muted" />
                <span className="text-neutral-200">Credit and debt</span>
                <span className="text-right font-medium tabular-nums text-neutral-100">{formatAmount(summary.debts, true)}</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4 text-muted" />
              </button>
            </div>

            <div className="mt-2 grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-accent/30 bg-accent/10 px-3 py-2.5">
              <Layers aria-hidden="true" className="h-4 w-4 text-accent" />
              <span className="text-sm font-semibold text-neutral-100">Total assets</span>
              <span className="text-right text-sm font-semibold tabular-nums text-neutral-100">{formatAmount(summary.assets)}</span>
            </div>

            {!summary.hasData ? (
              <p className="mt-3 text-sm text-muted">
                Add an account or investment to start building your balance sheet.
              </p>
            ) : null}
          </FinanceCard>
        </div>
      </div>

      {accountsError || holdingsError ? (
        <p role="alert" className="text-sm text-rose-300">
          Could not load all balances. The net-worth total is incomplete.
        </p>
      ) : null}
      {summary.savedValuations > 0 ? (
        <p role="status" className="text-sm text-amber-300">
          Using saved values for {summary.savedValuations} investment {summary.savedValuations === 1 ? "position" : "positions"} without a live quote.
        </p>
      ) : null}
      {missingNotes.length > 0 ? (
        <p role="status" className="text-sm text-amber-300">
          Net worth is incomplete: {missingNotes.join("; ")}.
        </p>
      ) : null}
      {marketDataError ? (
        <p role="status" className="text-sm text-muted">
          Market prices or exchange rates could not refresh. Saved values are used where available.
        </p>
      ) : null}
      <p className="text-xs text-muted">
        Brokerage cash should be recorded in Accounts or Investments, not both.
      </p>
    </div>
  );
}
