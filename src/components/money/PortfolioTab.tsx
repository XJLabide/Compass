"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import {
  ChevronDown,
  Plus,
  TrendingUp,
  TrendingDown,
  Trash2,
  Edit2,
  RefreshCw,
  DollarSign,
} from "lucide-react";

import { holdingPath, portfolioPath } from "@/lib/db/paths";
import type { HoldingCategory, PortfolioHoldingDoc } from "@/lib/db/types";
import CompassLoader from "@/components/ui/CompassLoader";
import { formatCurrencyAmount } from "@/lib/money/currency";
import { isLegacySeededPortfolioHolding } from "@/lib/money/legacyFinanceSeeds";
import {
  FINANCE_HERO_BACKGROUND_STYLE,
  FINANCE_HERO_CARD_CLASS,
} from "@/components/money/financeHeroStyles";

export interface StockQuote {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  previousClose: number;
  name?: string;
  currency?: string;
  updatedAt: number;
  isFallback: boolean;
}

export interface HoldingRow {
  id: string;
  data: PortfolioHoldingDoc & { usdAmount?: number };
}

type EquityFilter = "all" | "stock" | "etf";

interface PositionMetrics {
  quote: StockQuote | null;
  shares: number | null;
  marketValueUsd: number | null;
  dailyChangeUsd: number | null;
}

interface EquityPosition {
  holding: HoldingRow;
  metrics: PositionMetrics;
}

function isEquityCategory(category: HoldingCategory): category is "stock" | "etf" {
  return category === "stock" || category === "etf";
}

function livePrice(quote: StockQuote | undefined): number | null {
  return quote && !quote.isFallback && quote.price > 0 ? quote.price : null;
}

function getPositionMetrics(
  holding: HoldingRow,
  rawQuote: StockQuote | undefined,
): PositionMetrics {
  const quote = livePrice(rawQuote) !== null ? rawQuote! : null;
  const savedUsdValue =
    holding.data.usdAmount !== undefined && holding.data.usdAmount > 0
      ? holding.data.usdAmount
      : null;
  const savedShares =
    holding.data.shares !== undefined && holding.data.shares > 0
      ? holding.data.shares
      : null;
  const shares = savedShares ?? (savedUsdValue !== null && quote ? savedUsdValue / quote.price : null);
  const marketValueUsd =
    savedUsdValue ?? (shares !== null && quote ? shares * quote.price : null);
  const dailyChangeUsd = quote && shares !== null ? quote.change * shares : null;

  return { quote, shares, marketValueUsd, dailyChangeUsd };
}

function formatQuoteTime(timestamp: number | null): string {
  if (!timestamp) return "Live quote unavailable";
  return `Updated ${new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

export default function PortfolioTab({
  uid,
  userCurrency = "PHP",
  hideAmounts = false,
}: {
  uid: string;
  userCurrency?: string;
  hideAmounts?: boolean;
}) {
  const [holdings, setHoldings] = useState<HoldingRow[] | null>(null);
  const [holdingsError, setHoldingsError] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, StockQuote>>({});
  const [usdRates, setUsdRates] = useState<Record<string, number>>({ USD: 1, PHP: 58.5 });
  const usdToPhpRate = usdRates.PHP ?? 58.5;
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [equityFilter, setEquityFilter] = useState<EquityFilter>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form state
  const [ticker, setTicker] = useState("");
  const [name, setName] = useState("");
  const [usdAmount, setUsdAmount] = useState("");
  const [shares, setShares] = useState("");
  const [category, setCategory] = useState<HoldingCategory>("etf");
  const [saving, setSaving] = useState(false);

  // 1. Subscribe to user's portfolio holdings
  useEffect(() => {
    setHoldings(null);
    setHoldingsError(null);
    setQuotes({});
    if (!uid) return;
    const unsub = onSnapshot(
      portfolioPath(uid),
      (snap) => {
        const rows = snap.docs.flatMap((d) => {
          const data = d.data() as PortfolioHoldingDoc & { usdAmount?: number };
          if (isLegacySeededPortfolioHolding(data)) {
            void deleteDoc(d.ref);
            return [];
          }
          return [{ id: d.id, data }];
        });
        setHoldings(rows);
      },
      (err) => {
        setHoldingsError(err.message);
        setHoldings([]);
      },
    );
    return unsub;
  }, [uid]);

  // 2. Fetch live stock quotes & live USD->PHP rate
  const fetchQuotes = useCallback(async (symbolList: string[]) => {
    if (symbolList.length === 0) return;
    setLoadingQuotes(true);
    try {
      const res = await fetch(
        `/api/finance/quote?symbols=${encodeURIComponent(symbolList.join(","))}`,
      );
      if (res.ok) {
        const json = await res.json();
        if (json?.quotes) {
          setQuotes(json.quotes);
        }
        if (json?.usdRates) {
          setUsdRates(json.usdRates);
        }
        if (json?.usdToPhpRate && json.usdToPhpRate > 0) {
          setUsdRates((current) => ({ ...current, PHP: json.usdToPhpRate }));
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn("Failed to fetch quotes:", err);
    } finally {
      setLoadingQuotes(false);
    }
  }, []);

  const equityHoldings = useMemo(
    () => (holdings ?? []).filter((holding) => isEquityCategory(holding.data.category)),
    [holdings],
  );
  const otherHoldings = useMemo(
    () => (holdings ?? []).filter((holding) => !isEquityCategory(holding.data.category)),
    [holdings],
  );
  const equityPositions = useMemo<EquityPosition[]>(
    () => equityHoldings.map((holding) => ({
      holding,
      metrics: getPositionMetrics(holding, quotes[holding.data.ticker]),
    })),
    [equityHoldings, quotes],
  );

  useEffect(() => {
    if (!holdings) return;
    const symbols = Array.from(
      new Set(
        holdings
          .filter((holding) => isEquityCategory(holding.data.category))
          .map((holding) => holding.data.ticker),
      ),
    );
    if (symbols.length === 0) return;

    // Initial fetch
    void fetchQuotes(symbols);

    // Live auto-polling every 10 seconds for real-time market updates
    const intervalId = setInterval(() => {
      void fetchQuotes(symbols);
    }, 10_000);

    // Refetch live quotes when user returns to window/tab
    const onFocus = () => {
      void fetchQuotes(symbols);
    };
    window.addEventListener("focus", onFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
    };
  }, [holdings, fetchQuotes]);

  const filteredPositions = useMemo(
    () =>
      equityPositions
        .filter(({ holding }) =>
          equityFilter === "all" ? true : holding.data.category === equityFilter,
        )
        .sort((left, right) => {
          const leftValue = left.metrics.marketValueUsd;
          const rightValue = right.metrics.marketValueUsd;
          if (leftValue === null && rightValue !== null) return 1;
          if (rightValue === null && leftValue !== null) return -1;
          if (leftValue !== null && rightValue !== null && leftValue !== rightValue) {
            return rightValue - leftValue;
          }
          return left.holding.data.ticker.localeCompare(right.holding.data.ticker);
        }),
    [equityFilter, equityPositions],
  );

  // Totals use saved position values or live prices. Missing quotes stay unknown.
  const portfolioStats = useMemo(() => {
    let totalUsd = 0;
    let todayChangeUsd = 0;
    let previousQuotedValueUsd = 0;
    let unavailableValueCount = 0;
    let unavailableQuoteCount = 0;
    let pricedPositionCount = 0;

    for (const { metrics } of equityPositions) {
      if (metrics.marketValueUsd === null) unavailableValueCount += 1;
      else totalUsd += metrics.marketValueUsd;

      if (!metrics.quote) unavailableQuoteCount += 1;
      if (metrics.dailyChangeUsd !== null && metrics.marketValueUsd !== null) {
        pricedPositionCount += 1;
        todayChangeUsd += metrics.dailyChangeUsd;
        previousQuotedValueUsd += metrics.marketValueUsd - metrics.dailyChangeUsd;
      }
    }

    const todayChangePct =
      pricedPositionCount > 0 && previousQuotedValueUsd > 0
        ? (todayChangeUsd / previousQuotedValueUsd) * 100
        : null;

    return {
      totalUsd,
      todayChangeUsd,
      todayChangePct,
      unavailableValueCount,
      unavailableQuoteCount,
      pricedPositionCount,
    };
  }, [equityPositions]);

  const reportingRate = userCurrency === "USD" ? 1 : usdRates[userCurrency] ?? null;
  const formatReportedValue = (usdValue: number | null) => {
    if (usdValue === null) return "—";
    if (reportingRate === null) return formatCurrencyAmount(usdValue, "USD", 2, hideAmounts);
    return formatCurrencyAmount(usdValue * reportingRate, userCurrency, 2, hideAmounts);
  };

  const stockEtfAllocation = useMemo(() => {
    const stocksUsd = equityPositions.reduce(
      (sum, position) =>
        position.holding.data.category === "stock"
          ? sum + (position.metrics.marketValueUsd ?? 0)
          : sum,
      0,
    );
    const etfsUsd = equityPositions.reduce(
      (sum, position) =>
        position.holding.data.category === "etf"
          ? sum + (position.metrics.marketValueUsd ?? 0)
          : sum,
      0,
    );
    const valuedUsd = stocksUsd + etfsUsd;

    return {
      stocksUsd,
      etfsUsd,
      stocksPercent: valuedUsd > 0 ? (stocksUsd / valuedUsd) * 100 : 0,
      etfsPercent: valuedUsd > 0 ? (etfsUsd / valuedUsd) * 100 : 0,
      valuedUsd,
    };
  }, [equityPositions]);

  const quoteUpdatedAt = useMemo(
    () =>
      Object.values(quotes).reduce<number | null>(
        (latest, quote) =>
          quote.isFallback || !quote.updatedAt
            ? latest
            : Math.max(latest ?? 0, quote.updatedAt),
        null,
      ),
    [quotes],
  );

  const stockCount = equityHoldings.filter((holding) => holding.data.category === "stock").length;
  const etfCount = equityHoldings.filter((holding) => holding.data.category === "etf").length;
  const isGain = portfolioStats.todayChangeUsd >= 0;
  const quoteStatus = loadingQuotes
    ? "Refreshing live quotes"
    : equityHoldings.length === 0
      ? "No positions yet"
      : portfolioStats.unavailableQuoteCount > 0
        ? `${portfolioStats.unavailableQuoteCount} ${portfolioStats.unavailableQuoteCount === 1 ? "quote" : "quotes"} unavailable`
        : formatQuoteTime(quoteUpdatedAt);

  const openAddModal = () => {
    setEditingId(null);
    setTicker("");
    setName("");
    setUsdAmount("");
    setShares("");
    setCategory("etf");
    setModalOpen(true);
  };

  const openEditModal = (h: HoldingRow) => {
    setEditingId(h.id);
    setTicker(h.data.ticker);
    setName(h.data.name);
    const price = livePrice(quotes[h.data.ticker]);
    const savedUsdAmount = h.data.usdAmount && h.data.usdAmount > 0 ? h.data.usdAmount : null;
    const savedShares = h.data.shares && h.data.shares > 0 ? h.data.shares : null;
    setUsdAmount(
      savedUsdAmount?.toString() ??
        (savedShares !== null && price !== null ? (savedShares * price).toFixed(2) : ""),
    );
    setShares(
      savedShares?.toString() ??
        (savedUsdAmount !== null && price !== null ? (savedUsdAmount / price).toFixed(4) : ""),
    );

    setCategory(h.data.category || "etf");
    setModalOpen(true);
  };

  // Handle Add / Edit Holding
  const handleSaveHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !ticker) return;
    setSaving(true);
    try {
      const numUsd = parseFloat(usdAmount);
      const numShares = parseFloat(shares);

      const payload = {
        ticker: ticker.toUpperCase().trim(),
        name: name.trim() || ticker.toUpperCase().trim(),
        ...(Number.isFinite(numUsd) && numUsd > 0 ? { usdAmount: numUsd } : {}),
        ...(Number.isFinite(numShares) && numShares > 0 ? { shares: numShares } : {}),
        category,
        updatedAt: serverTimestamp(),
      };

      if (editingId) {
        await setDoc(holdingPath(uid, editingId), payload, { merge: true });
      } else {
        await addDoc(portfolioPath(uid), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      setModalOpen(false);
      setEditingId(null);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to save holding:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!uid) return;
    try {
      await deleteDoc(holdingPath(uid, id));
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to delete holding:", err);
    }
  };

  if (!holdings) {
    return <CompassLoader mode="card" size="lg" label="Loading Live Portfolio..." />;
  }

  return (
    <div className="space-y-6">
      {holdingsError ? (
        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          Could not load investments: {holdingsError}
        </div>
      ) : null}

      {/* Stock and ETF portfolio summary */}
      <section
        style={FINANCE_HERO_BACKGROUND_STYLE}
        className={`${FINANCE_HERO_CARD_CLASS} space-y-5`}
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-white">Stocks &amp; ETFs</h2>
            <p className="mt-2 text-sm text-[#c0d8cd]">Portfolio value</p>
            <p className="mt-0.5 text-4xl font-semibold tracking-tight text-white tabular-nums sm:text-5xl">
              {holdingsError ? "—" : formatReportedValue(portfolioStats.totalUsd)}
            </p>
            <p className="mt-2 text-sm text-[#c0d8cd]">
              {reportingRate === null
                ? "Reporting currency rate unavailable; showing USD values."
                : `Portfolio value in ${userCurrency}`}
              {portfolioStats.unavailableValueCount > 0
                ? ` · ${portfolioStats.unavailableValueCount} position value${portfolioStats.unavailableValueCount === 1 ? "" : "s"} unavailable`
                : ""}
            </p>

            {portfolioStats.pricedPositionCount > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={`inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums ${isGain ? "text-[#a1e4b8]" : "text-rose-300"}`}>
                  {isGain ? <TrendingUp aria-hidden="true" className="h-4 w-4" /> : <TrendingDown aria-hidden="true" className="h-4 w-4" />}
                  {portfolioStats.todayChangeUsd >= 0 ? "+" : ""}
                  {formatReportedValue(portfolioStats.todayChangeUsd)}
                  {portfolioStats.todayChangePct === null ? "" : ` (${portfolioStats.todayChangePct >= 0 ? "+" : ""}${portfolioStats.todayChangePct.toFixed(2)}%)`}
                </span>
                <span className="text-xs text-[#c0d8cd]">
                  {portfolioStats.unavailableQuoteCount > 0
                    ? `Partial daily change · ${portfolioStats.unavailableQuoteCount} quote${portfolioStats.unavailableQuoteCount === 1 ? "" : "s"} unavailable`
                    : "Today’s market change"}
                </span>
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#c0d8cd]">Daily market change unavailable until live quotes load.</p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={Boolean(holdingsError) || loadingQuotes || equityHoldings.length === 0}
              onClick={() => {
                const symbols = Array.from(new Set(equityHoldings.map((holding) => holding.data.ticker)));
                void fetchQuotes(symbols);
              }}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#78d9a8]/25 bg-[#164736] text-[#c0d8cd] transition-colors hover:bg-[#1a5540] disabled:cursor-not-allowed disabled:opacity-50"
              title="Refresh stock and ETF quotes"
              aria-label="Refresh stock and ETF quotes"
            >
              <RefreshCw className={`h-4 w-4 ${loadingQuotes ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[#78d9a8] px-5 text-sm font-semibold text-[#0b3328] transition-colors hover:bg-[#64c892]"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add stock or ETF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-5 border-t border-white/15 pt-5">
          <div>
            <p className="text-sm text-[#c0d8cd]">Stocks</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-white">
              {formatReportedValue(stockEtfAllocation.stocksUsd)}
            </p>
            <p className="mt-1 text-xs text-[#c0d8cd]">{stockCount} {stockCount === 1 ? "position" : "positions"}</p>
          </div>
          <div>
            <p className="text-sm text-[#c0d8cd]">ETFs</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-white">
              {formatReportedValue(stockEtfAllocation.etfsUsd)}
            </p>
            <p className="mt-1 text-xs text-[#c0d8cd]">{etfCount} {etfCount === 1 ? "position" : "positions"}</p>
          </div>
        </div>

        <p className="flex items-center gap-2 text-xs text-[#c0d8cd]" aria-live="polite">
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${loadingQuotes ? "bg-amber-300" : quoteUpdatedAt ? "bg-[#a1e4b8]" : "bg-neutral-400"}`} />
          {quoteStatus}
          {userCurrency !== "USD" && reportingRate !== null ? ` · 1 USD = ${formatCurrencyAmount(reportingRate, userCurrency, 4, hideAmounts)}` : ""}
        </p>
      </section>

      {/* Two-part stock and ETF allocation */}
      <section className="space-y-4 rounded-2xl border border-border bg-neutral-900/25 p-5">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-base font-semibold text-neutral-100">Stock / ETF split</h3>
          <span className="text-xs text-muted">
            {stockCount + etfCount} {stockCount + etfCount === 1 ? "position" : "positions"}
          </span>
        </div>

        {stockEtfAllocation.valuedUsd > 0 ? (
          <>
            <div
              role="img"
              aria-label={`Stocks ${stockEtfAllocation.stocksPercent.toFixed(1)} percent, ETFs ${stockEtfAllocation.etfsPercent.toFixed(1)} percent`}
              className="flex h-3 overflow-hidden rounded-full bg-neutral-800"
            >
              <div className="h-full bg-[#78d9a8] transition-[width] duration-300" style={{ width: `${stockEtfAllocation.stocksPercent}%` }} />
              <div className="h-full bg-sky-400 transition-[width] duration-300" style={{ width: `${stockEtfAllocation.etfsPercent}%` }} />
            </div>
            <div className="grid grid-cols-2 gap-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm text-neutral-300">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#78d9a8]" />
                  Stocks <span className="text-muted">{stockEtfAllocation.stocksPercent.toFixed(1)}%</span>
                </div>
                <p className="mt-1 pl-4 text-xs text-muted">{formatReportedValue(stockEtfAllocation.stocksUsd)}</p>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm text-neutral-300">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-sky-400" />
                  ETFs <span className="text-muted">{stockEtfAllocation.etfsPercent.toFixed(1)}%</span>
                </div>
                <p className="mt-1 pl-4 text-xs text-muted">{formatReportedValue(stockEtfAllocation.etfsUsd)}</p>
              </div>
            </div>
            {portfolioStats.unavailableValueCount > 0 ? (
              <p className="text-xs text-muted">
                Split excludes {portfolioStats.unavailableValueCount} position{portfolioStats.unavailableValueCount === 1 ? "" : "s"} without a current value.
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted">Allocation will appear when a stock or ETF has a current value.</p>
        )}
      </section>

      {/* Holdings */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-semibold text-neutral-100">Holdings</h3>
            <p className="mt-1 text-sm text-muted">{equityHoldings.length} stock and ETF positions</p>
          </div>
          <div role="group" aria-label="Filter holdings" className="inline-flex w-fit items-center gap-1 rounded-lg border border-border bg-neutral-900 p-1">
            {([
              ["all", "All", equityHoldings.length],
              ["stock", "Stocks", stockCount],
              ["etf", "ETFs", etfCount],
            ] as const).map(([filter, label, count]) => (
              <button
                key={filter}
                type="button"
                aria-pressed={equityFilter === filter}
                onClick={() => setEquityFilter(filter)}
                className={`inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm transition-colors ${equityFilter === filter ? "bg-neutral-800 text-neutral-100" : "text-muted hover:text-neutral-100"}`}
              >
                {label}<span className="text-xs tabular-nums text-muted">{count}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-neutral-900/25">
          {holdingsError ? (
            <p className="p-5 text-sm text-muted">Holdings are unavailable right now.</p>
          ) : filteredPositions.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-medium text-neutral-200">
                {equityFilter === "all" ? "No stock or ETF positions yet." : `No ${equityFilter === "stock" ? "stock" : "ETF"} positions yet.`}
              </p>
              <p className="mt-1 text-sm text-muted">Add a position to start tracking its value and daily move.</p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-border/70 md:hidden">
                {filteredPositions.map(({ holding, metrics }) => {
                  const quote = metrics.quote;
                  const dayChange = quote?.changePercent ?? null;
                  return (
                    <div key={holding.id} className="flex items-center justify-between gap-4 px-4 py-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-neutral-100">{holding.data.ticker}</span>
                          <span className={`text-[10px] font-medium ${holding.data.category === "stock" ? "text-[#a1e4b8]" : "text-sky-300"}`}>
                            {holding.data.category === "stock" ? "Stock" : "ETF"}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm text-muted">{holding.data.name}</p>
                        <p className="mt-1 text-xs text-muted">
                          {metrics.shares === null ? "Shares unavailable" : `${metrics.shares.toLocaleString(undefined, { maximumFractionDigits: 4 })} shares`}
                          {quote ? ` · ${formatCurrencyAmount(quote.price, quote.currency || "USD")}` : " · Quote unavailable"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-semibold tabular-nums text-neutral-100">{formatReportedValue(metrics.marketValueUsd)}</p>
                        <p className={`mt-1 text-xs tabular-nums ${dayChange === null ? "text-muted" : dayChange >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                          {dayChange === null ? "—" : `${dayChange >= 0 ? "+" : ""}${dayChange.toFixed(2)}%`}
                        </p>
                        <div className="mt-2 flex justify-end gap-1">
                          <button type="button" onClick={() => openEditModal(holding)} aria-label={`Edit ${holding.data.ticker}`} className="rounded-md p-2 text-muted transition hover:bg-neutral-800 hover:text-neutral-100">
                            <Edit2 aria-hidden="true" className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => handleDelete(holding.id)} aria-label={`Remove ${holding.data.ticker}`} className="rounded-md p-2 text-muted transition hover:bg-neutral-800 hover:text-rose-300">
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs font-medium text-muted">
                      <th scope="col" className="px-5 py-3">Holding</th>
                      <th scope="col" className="px-4 py-3 text-right">Shares</th>
                      <th scope="col" className="px-4 py-3 text-right">Price</th>
                      <th scope="col" className="px-4 py-3 text-right">Today</th>
                      <th scope="col" className="px-5 py-3 text-right">Value</th>
                      <th scope="col" className="w-20 px-4 py-3"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredPositions.map(({ holding, metrics }) => {
                      const quote = metrics.quote;
                      const dayChange = quote?.changePercent ?? null;
                      return (
                        <tr key={holding.id} className="transition-colors hover:bg-neutral-800/30">
                          <th scope="row" className="px-5 py-4 text-left font-normal">
                            <div className="flex items-center gap-3">
                              <div className="min-w-0">
                                <p className="font-semibold text-neutral-100">{holding.data.name}</p>
                                <p className="mt-1 text-xs text-muted">
                                  {holding.data.ticker} <span className="mx-1.5 text-neutral-600">·</span> {holding.data.category === "stock" ? "Stock" : "ETF"}
                                </p>
                              </div>
                            </div>
                          </th>
                          <td className="px-4 py-4 text-right tabular-nums text-neutral-300">
                            {metrics.shares === null ? "—" : metrics.shares.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                          </td>
                          <td className="px-4 py-4 text-right tabular-nums text-neutral-300">
                            {quote ? formatCurrencyAmount(quote.price, quote.currency || "USD") : "—"}
                          </td>
                          <td className={`px-4 py-4 text-right tabular-nums ${dayChange === null ? "text-muted" : dayChange >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                            {dayChange === null ? "—" : `${dayChange >= 0 ? "+" : ""}${dayChange.toFixed(2)}%`}
                          </td>
                          <td className="px-5 py-4 text-right font-medium tabular-nums text-neutral-100">
                            {formatReportedValue(metrics.marketValueUsd)}
                          </td>
                          <td className="px-3 py-4">
                            <div className="flex justify-end gap-1">
                              <button type="button" onClick={() => openEditModal(holding)} aria-label={`Edit ${holding.data.ticker}`} className="rounded-md p-2 text-muted transition hover:bg-neutral-800 hover:text-neutral-100">
                                <Edit2 aria-hidden="true" className="h-4 w-4" />
                              </button>
                              <button type="button" onClick={() => handleDelete(holding.id)} aria-label={`Remove ${holding.data.ticker}`} className="rounded-md p-2 text-muted transition hover:bg-neutral-800 hover:text-rose-300">
                                <Trash2 aria-hidden="true" className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>

      {otherHoldings.length > 0 ? (
        <details className="group rounded-xl border border-border/70 bg-neutral-900/20 px-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 text-sm text-muted marker:hidden">
            <span>Other saved categories <span className="ml-1 tabular-nums">{otherHoldings.length}</span></span>
            <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="divide-y divide-border/70 border-t border-border/70">
            {otherHoldings.map((holding) => {
              const savedValue = holding.data.usdAmount ?? holding.data.totalAmount ?? null;
              return (
                <div key={holding.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-neutral-200">{holding.data.name}</p>
                    <p className="mt-1 text-xs capitalize text-muted">{holding.data.category} · {holding.data.ticker}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-sm tabular-nums text-neutral-300">
                      {savedValue === null ? "—" : formatCurrencyAmount(savedValue, "USD", 2, hideAmounts)}
                    </span>
                    <button type="button" onClick={() => openEditModal(holding)} aria-label={`Edit ${holding.data.ticker}`} className="rounded-md p-2 text-muted transition hover:bg-neutral-800 hover:text-neutral-100">
                      <Edit2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => handleDelete(holding.id)} aria-label={`Remove ${holding.data.ticker}`} className="rounded-md p-2 text-muted transition hover:bg-neutral-800 hover:text-rose-300">
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      ) : null}

      {/* Add / Edit Holding Modal */}
      {modalOpen && (
        <div className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="ui-centered-panel w-full max-w-md rounded-lg border border-border bg-neutral-900 p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-semibold text-neutral-100">
              {editingId ? `Edit ${ticker} Position` : "Add Stock or ETF Position"}
            </h3>

            <form onSubmit={handleSaveHolding} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-muted">Ticker Symbol</label>
                <input
                  type="text"
                  required
                  placeholder="Ticker symbol"
                  value={ticker}
                  onChange={(e) => {
                    const sym = e.target.value.toUpperCase();
                    setTicker(sym);
                  }}
                  className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted">Display Name</label>
                <input
                  type="text"
                  placeholder="Display name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              {/* Primary position value. Shares are estimated only from a live quote. */}
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1">
                  <DollarSign className="h-3.5 w-3.5" />
                  Position value (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  placeholder="0.00"
                  value={usdAmount}
                  onChange={(e) => {
                    const amt = e.target.value;
                    setUsdAmount(amt);
                    const price = livePrice(quotes[ticker]);
                    if (parseFloat(amt) > 0 && price !== null) {
                      setShares((parseFloat(amt) / price).toFixed(4));
                    }
                  }}
                  className="w-full rounded-lg border border-cyan-500/40 bg-neutral-950 px-3 py-2 text-xl font-extrabold text-neutral-100 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                />
                <p className="text-[11px] text-muted">
                  Approx. value: {formatCurrencyAmount((parseFloat(usdAmount) || 0) * usdToPhpRate, "PHP")} at 1 USD = ₱{usdToPhpRate.toFixed(2)} PHP
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted">Exact Calculated Shares</label>
                  <input
                    type="number"
                    step="any"
                    placeholder="0.0000"
                    value={shares}
                    onChange={(e) => {
                      const s = e.target.value;
                      setShares(s);
                      const price = livePrice(quotes[ticker]);
                      if (parseFloat(s) > 0 && price !== null) {
                        setUsdAmount((parseFloat(s) * price).toFixed(2));
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent font-semibold"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-muted">Type</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as HoldingCategory)}
                    className="mt-1 w-full rounded-lg border border-border bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="etf">ETF</option>
                    <option value="stock">Stock</option>
                    {editingId && !isEquityCategory(category) ? (
                      <option value={category}>Keep saved {category} category</option>
                    ) : null}
                  </select>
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
                  {saving ? "Saving..." : editingId ? "Update Position" : "Add Position"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
