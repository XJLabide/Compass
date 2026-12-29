"use client";

import { useEffect, useMemo, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { ChevronRight } from "lucide-react";

import AmountBlock, { BlockNote } from "@/components/money/AmountBlock";
import {
  GREEN_PRIMARY_BUTTON_CLASS,
  GREEN_QUIET_BUTTON_CLASS,
} from "@/components/money/financeHeroStyles";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import { countLabel } from "@/lib/fitness/format";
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
};

const PART_CLASS =
  "-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";

interface NetWorthSummary {
  accountAssets: number | null;
  debts: number | null;
  investments: number | null;
  assets: number | null;
  netWorth: number | null;
  unpricedPositions: number;
  missingExchangeRates: number;
  hasData: boolean;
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
      : { amount: savedUsdValue, currency: "USD" };
  }

  if (data.category === "other") {
    return savedUsdValue === null
      ? null
      : { amount: savedUsdValue, currency: "USD" };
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
    };
  }

  return savedUsdValue !== null && savedUsdValue > 0
    ? { amount: savedUsdValue, currency: "USD" }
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
  isActive,
  userCurrency,
  hideAmounts,
  onOpenAccounts,
  onOpenInvestments,
}: {
  uid: string;
  isActive: boolean;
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
    if (!accounts || !holdings || !isActive) return;

    if (!needsMarketData) {
      setMarketDataLoaded(true);
      setMarketDataError(null);
      setLastCheckedAt(null);
      return;
    }

    const controller = new AbortController();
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
      });

    return () => controller.abort();
  }, [accounts, holdings, isActive, needsMarketData, quoteSymbolKey]);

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
    return (
      <div role="status">
        <span className="sr-only">Working out your net worth</span>
        <CardSkeleton />
      </div>
    );
  }

  const formatAmount = (amount: number | null, negative = false) =>
    amount === null
      ? "Unavailable"
      : formatCurrencyAmount(
          negative ? -amount : amount,
          userCurrency,
          2,
          hideAmounts,
        );
  const missingNotes = [
    summary.unpricedPositions > 0
      ? `${countLabel(summary.unpricedPositions, "investment")} without a price`
      : null,
    summary.missingExchangeRates > 0
      ? `${countLabel(summary.missingExchangeRates, "amount")} without an exchange rate`
      : null,
  ].filter(Boolean);
  const { accountAssets, investments, assets, debts, netWorth } = summary;
  const shareOf = (amount: number | null, total: number | null) =>
    amount !== null && total !== null && total > 0 ? amount / total : 0;
  // Assets and debts share one scale, so the bars compare.
  const largest = Math.max(assets ?? 0, debts ?? 0);

  // The cash wallet Compass adds for everyone is empty until it is used.
  const hasNothingYet = !summary.hasData || (assets === 0 && debts === 0);
  if (hasNothingYet && !accountsError && !holdingsError) {
    return (
      <Block labelledBy="net-worth-heading" tone="green">
        <h2 id="net-worth-heading" className={BLOCK_STATEMENT_CLASS}>
          Add an account or investment to see your net worth
        </h2>
        <BlockNote>It is everything you have, less what you owe.</BlockNote>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={onOpenAccounts} className={GREEN_PRIMARY_BUTTON_CLASS}>
            Open Accounts
          </button>
          <button type="button" onClick={onOpenInvestments} className={GREEN_QUIET_BUTTON_CLASS}>
            Open Investments
          </button>
        </div>
      </Block>
    );
  }

  const parts = [
    {
      label: "Accounts",
      ariaLabel: "View account assets",
      amount: accountAssets,
      onOpen: onOpenAccounts,
      barClass: "bg-cyan-400",
    },
    {
      label: "Investments",
      ariaLabel: "View investments",
      amount: investments,
      onOpen: onOpenInvestments,
      barClass: "bg-[#78d9a8]",
    },
  ];

  return (
    <div className="space-y-3">
      {accountsError || holdingsError ? (
        <InlineError>
          Couldn&apos;t load all your balances, so the total is not available. Reload the page to
          try again.
        </InlineError>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        <AmountBlock
          id="net-worth"
          title="Net worth"
          amount={formatAmount(netWorth)}
          isNegative={netWorth !== null && netWorth < 0}
        >
          <BlockNote>Everything you have, less what you owe, in {userCurrency}</BlockNote>
          {missingNotes.length > 0 ? (
            <p role="status" className="mt-2 text-sm text-amber-200">
              Can&apos;t be worked out yet: {missingNotes.join(" and ")}.
            </p>
          ) : null}
          {marketDataError ? (
            <p role="status" className="mt-2 text-sm text-amber-200">
              Prices and rates couldn&apos;t update. Saved values are used where there are any.
            </p>
          ) : lastCheckedAt ? (
            <BlockNote>Prices checked at {formatCheckedTime(lastCheckedAt)}</BlockNote>
          ) : null}
        </AmountBlock>

        <Card id="have-and-owe" title="Have and owe">
          <div className="mt-2 space-y-4">
            <MeterRow
              label="You have"
              value={formatAmount(assets)}
              share={shareOf(assets, largest)}
              barClass="bg-[#78d9a8]"
            />
            <MeterRow
              label="You owe"
              value={formatAmount(debts)}
              share={shareOf(debts, largest)}
              barClass="bg-rose-400"
            />
          </div>
        </Card>
      </div>

      <Card id="made-of" title="What it is made of">
        <ul className="divide-y divide-white/10">
          {parts.map(({ label, ariaLabel, amount, onOpen, barClass }) => {
            const share = shareOf(amount, assets);
            return (
              <li key={label}>
                <button
                  type="button"
                  onClick={onOpen}
                  aria-label={ariaLabel}
                  className={PART_CLASS}
                >
                  <span className="block min-w-0 flex-1">
                    <MeterRow
                      label={label}
                      value={formatAmount(amount)}
                      share={share}
                      barClass={barClass}
                    />
                    {share > 0 ? (
                      <span className="mt-1.5 block text-sm tabular-nums text-neutral-400">
                        {(share * 100).toFixed(1)}% of what you have
                      </span>
                    ) : null}
                  </span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
                </button>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={onOpenAccounts}
              aria-label="View credit and debt accounts"
              className={PART_CLASS}
            >
              <span className="flex min-w-0 flex-1 justify-between gap-3 text-sm">
                <span className="text-neutral-100">Credit and debt</span>
                <span className="tabular-nums text-neutral-400">
                  {debts === 0 ? "Nothing owed" : formatAmount(debts, true)}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
            </button>
          </li>
        </ul>
      </Card>
    </div>
  );
}
