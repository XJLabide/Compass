"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { addDoc, deleteDoc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { Pencil, Plus, Trash2 } from "lucide-react";

import { holdingPath, portfolioPath } from "@/lib/db/paths";
import type { HoldingCategory, PortfolioHoldingDoc } from "@/lib/db/types";
import AmountBlock, { BlockNote } from "@/components/money/AmountBlock";
import { GREEN_PRIMARY_BUTTON_CLASS } from "@/components/money/financeHeroStyles";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { SelectField, TextField } from "@/components/ui/Field";
import MeterRow from "@/components/ui/MeterRow";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import RowMenu from "@/components/ui/RowMenu";
import { countLabel } from "@/lib/fitness/format";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { formatCurrencyAmount } from "@/lib/money/currency";
import { isLegacySeededPortfolioHolding } from "@/lib/money/legacyFinanceSeeds";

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

const EQUITY_FILTERS: readonly { id: EquityFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "stock", label: "Stocks" },
  { id: "etf", label: "ETFs" },
];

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
    holding.data.shares !== undefined && holding.data.shares > 0 ? holding.data.shares : null;
  const shares =
    savedShares ?? (savedUsdValue !== null && quote ? savedUsdValue / quote.price : null);
  const marketValueUsd = savedUsdValue ?? (shares !== null && quote ? shares * quote.price : null);
  const dailyChangeUsd = quote && shares !== null ? quote.change * shares : null;

  return { quote, shares, marketValueUsd, dailyChangeUsd };
}

function formatQuoteTime(timestamp: number | null): string {
  if (!timestamp) return "Live prices unavailable";
  return `Prices updated ${new Date(timestamp).toLocaleTimeString(undefined, {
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
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<HoldingRow | null>(null);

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
    () =>
      equityHoldings.map((holding) => ({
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

  const reportingRate = userCurrency === "USD" ? 1 : (usdRates[userCurrency] ?? null);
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
          quote.isFallback || !quote.updatedAt ? latest : Math.max(latest ?? 0, quote.updatedAt),
        null,
      ),
    [quotes],
  );

  const stockCount = equityHoldings.filter((holding) => holding.data.category === "stock").length;
  const etfCount = equityHoldings.filter((holding) => holding.data.category === "etf").length;
  const isGain = portfolioStats.todayChangeUsd >= 0;
  const quoteStatus = loadingQuotes
    ? "Updating prices"
    : equityHoldings.length === 0
      ? "No positions yet"
      : portfolioStats.unavailableQuoteCount > 0
        ? `${countLabel(portfolioStats.unavailableQuoteCount, "live price")} missing`
        : formatQuoteTime(quoteUpdatedAt);

  const openAddModal = () => {
    setEditingId(null);
    setTicker("");
    setName("");
    setUsdAmount("");
    setShares("");
    setCategory("etf");
    setSaveError(null);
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
    setSaveError(null);
    setModalOpen(true);
  };

  // Handle Add / Edit Holding
  const handleSaveHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !ticker) return;
    setSaving(true);
    setSaveError(null);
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
      console.error("Failed to save holding:", err);
      setSaveError("Couldn't save that position. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!uid) return;
    setDeleteError(null);
    try {
      await deleteDoc(holdingPath(uid, id));
    } catch (err) {
      console.error("Failed to delete holding:", err);
      setDeleteError("Couldn't remove that position. Try again.");
    }
  };

  if (!holdings) {
    return (
      <div role="status">
        <span className="sr-only">Loading investments</span>
        <CardSkeleton />
      </div>
    );
  }
  if (holdingsError) {
    return (
      <InlineError>Couldn&apos;t load your investments. Reload the page to try again.</InlineError>
    );
  }

  const addButton = (
    <button type="button" onClick={openAddModal} className={`${GREEN_PRIMARY_BUTTON_CLASS} mt-5`}>
      <Plus aria-hidden="true" className="h-4 w-4" />
      Add stock or ETF
    </button>
  );
  const { todayChangeUsd, todayChangePct, unavailableQuoteCount, unavailableValueCount } =
    portfolioStats;
  const signed = (value: number, text: string) => `${value > 0 ? "+" : ""}${text}`;
  const holdingMenu = (holding: HoldingRow) => (
    <div className="-mr-2">
      <RowMenu
        name={holding.data.ticker}
        actions={[
          {
            label: "Edit",
            Icon: Pencil,
            onSelect: () => openEditModal(holding),
            opensDialog: true,
          },
          {
            label: "Remove",
            Icon: Trash2,
            onSelect: () => setDeleting(holding),
            danger: true,
            opensDialog: true,
          },
        ]}
      />
    </div>
  );

  return (
    <div className="space-y-3">
      {equityHoldings.length === 0 ? (
        <Block labelledBy="portfolio-heading" tone="green">
          <h2 id="portfolio-heading" className={BLOCK_STATEMENT_CLASS}>
            Add your first stock or ETF
          </h2>
          <BlockNote>Its value and daily move then follow the market.</BlockNote>
          {addButton}
        </Block>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)]">
          <AmountBlock
            id="portfolio"
            title="Portfolio value"
            amount={formatReportedValue(portfolioStats.totalUsd)}
          >
            {portfolioStats.pricedPositionCount > 0 ? (
              <p
                className={`mt-2 text-sm font-medium tabular-nums ${isGain ? "text-[#a1e4b8]" : "text-rose-200"}`}
              >
                {signed(todayChangeUsd, formatReportedValue(todayChangeUsd))}
                {todayChangePct === null
                  ? null
                  : ` (${signed(todayChangePct, todayChangePct.toFixed(2))}%)`}{" "}
                today
                {unavailableQuoteCount > 0 ? ", from the prices available" : null}
              </p>
            ) : (
              <BlockNote>Today&apos;s change shows once live prices load.</BlockNote>
            )}
            <p aria-live="polite" className="mt-2 text-sm tabular-nums text-[#c8ded4]">
              {quoteStatus}
              {reportingRate === null
                ? `. No rate for ${userCurrency}, so values are in USD.`
                : userCurrency !== "USD"
                  ? `. 1 USD = ${formatCurrencyAmount(reportingRate, userCurrency, 4, hideAmounts)}`
                  : null}
            </p>
            {addButton}
          </AmountBlock>

          <Card id="split" title="Stocks and ETFs">
            {stockEtfAllocation.valuedUsd > 0 ? (
              <div className="mt-2 space-y-4">
                {[
                  {
                    label: "Stocks",
                    usd: stockEtfAllocation.stocksUsd,
                    percent: stockEtfAllocation.stocksPercent,
                    count: stockCount,
                    barClass: "bg-[#78d9a8]",
                  },
                  {
                    label: "ETFs",
                    usd: stockEtfAllocation.etfsUsd,
                    percent: stockEtfAllocation.etfsPercent,
                    count: etfCount,
                    barClass: "bg-sky-400",
                  },
                ]
                  .filter(({ count }) => count > 0)
                  .map(({ label, usd, percent, count, barClass }) => (
                    <div key={label}>
                      <MeterRow
                        label={label}
                        value={formatReportedValue(usd)}
                        share={percent / 100}
                        barClass={barClass}
                      />
                      <p className="mt-1.5 text-sm tabular-nums text-neutral-400">
                        {percent.toFixed(1)}%, {countLabel(count, "position")}
                      </p>
                    </div>
                  ))}
                {unavailableValueCount > 0 ? (
                  <p className="text-sm text-neutral-400">
                    Leaves out {countLabel(unavailableValueCount, "position")} without a value.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-neutral-400">
                The split shows once a position has a value.
              </p>
            )}
          </Card>
        </div>
      )}

      {equityHoldings.length > 0 ? (
        <Card
          id="holdings"
          title="Holdings"
          action={
            <span className="text-sm tabular-nums text-neutral-400">
              {countLabel(equityHoldings.length, "position")}
            </span>
          }
        >
          <InlineError>{deleteError}</InlineError>
          {stockCount > 0 && etfCount > 0 ? (
            <div className="mb-2">
              <ChoiceGroup
                label="Show"
                options={EQUITY_FILTERS}
                value={equityFilter}
                onChange={setEquityFilter}
              />
            </div>
          ) : null}
          <ul className="divide-y divide-white/10">
            {filteredPositions.map(({ holding, metrics }) => {
              const { ticker, name, category } = holding.data;
              const dayChange = metrics.quote?.changePercent ?? null;
              const details = [
                metrics.shares === null
                  ? null
                  : `${metrics.shares.toLocaleString(undefined, { maximumFractionDigits: 4 })} shares`,
                metrics.quote
                  ? `at ${formatCurrencyAmount(metrics.quote.price, metrics.quote.currency || "USD")}`
                  : "No live price",
              ].filter(Boolean);
              return (
                <li key={holding.id} className="flex items-center gap-1 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-neutral-100">
                      {ticker}
                      {name && name !== ticker ? `, ${name}` : null}
                    </p>
                    <p className="break-words tabular-nums text-neutral-400">
                      {category === "stock" ? "Stock" : "ETF"} · {details.join(" ")}
                    </p>
                  </div>
                  <div className="shrink-0 pl-2 text-right tabular-nums">
                    <p className="text-neutral-100">
                      {formatReportedValue(metrics.marketValueUsd)}
                    </p>
                    {dayChange === null ? null : (
                      <p className={dayChange >= 0 ? "text-emerald-300" : "text-rose-300"}>
                        {signed(dayChange, dayChange.toFixed(2))}%
                      </p>
                    )}
                  </div>
                  {holdingMenu(holding)}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {otherHoldings.length > 0 ? (
        <Card id="other-holdings" title="Other saved holdings">
          <ul className="divide-y divide-white/10">
            {otherHoldings.map((holding) => {
              const savedValue = holding.data.usdAmount ?? holding.data.totalAmount ?? null;
              return (
                <li key={holding.id} className="flex items-center gap-1 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-neutral-100">{holding.data.name}</p>
                    <p className="text-neutral-400 first-letter:uppercase">
                      {holding.data.category}, {holding.data.ticker}
                    </p>
                  </div>
                  <span className="shrink-0 pl-2 tabular-nums text-neutral-100">
                    {savedValue === null
                      ? "No value"
                      : formatCurrencyAmount(savedValue, "USD", 2, hideAmounts)}
                  </span>
                  {holdingMenu(holding)}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <PageDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editingId ? `Edit ${ticker}` : "Add stock or ETF"}
        description="Enter its value or your shares. With a live price, one fills in the other."
      >
        <form onSubmit={handleSaveHolding} className="flex min-h-0 flex-1 flex-col">
          <PageDialogBody>
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  id="holding-ticker"
                  label="Ticker"
                  required
                  autoCapitalize="characters"
                  placeholder="e.g. VOO"
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value.toUpperCase())}
                />
                <SelectField
                  id="holding-type"
                  label="Type"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as HoldingCategory)}
                >
                  <option value="etf">ETF</option>
                  <option value="stock">Stock</option>
                  {editingId && !isEquityCategory(category) ? (
                    <option value={category}>Keep as {category}</option>
                  ) : null}
                </SelectField>
              </div>
              <TextField
                id="holding-name"
                label="Name, optional"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <div>
                <TextField
                  id="holding-value"
                  label="Position value"
                  unit="USD"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  required
                  placeholder="0.00"
                  className="tabular-nums"
                  value={usdAmount}
                  onChange={(e) => {
                    const amt = e.target.value;
                    setUsdAmount(amt);
                    const price = livePrice(quotes[ticker]);
                    if (parseFloat(amt) > 0 && price !== null) {
                      setShares((parseFloat(amt) / price).toFixed(4));
                    }
                  }}
                />
                {parseFloat(usdAmount) > 0 ? (
                  <p className="mt-2 text-sm tabular-nums text-neutral-400">
                    About {formatCurrencyAmount(parseFloat(usdAmount) * usdToPhpRate, "PHP")}, at 1
                    USD = ₱{usdToPhpRate.toFixed(2)}
                  </p>
                ) : null}
              </div>
              <TextField
                id="holding-shares"
                label="Shares"
                type="number"
                inputMode="decimal"
                step="any"
                placeholder="0.0000"
                className="tabular-nums"
                value={shares}
                onChange={(e) => {
                  const s = e.target.value;
                  setShares(s);
                  const price = livePrice(quotes[ticker]);
                  if (parseFloat(s) > 0 && price !== null) {
                    setUsdAmount((parseFloat(s) * price).toFixed(2));
                  }
                }}
              />
            </div>
          </PageDialogBody>
          <PageDialogFooter>
            <button type="submit" disabled={saving} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
              {saving ? "Saving..." : editingId ? "Save position" : "Add position"}
            </button>
            <InlineError>{saveError}</InlineError>
          </PageDialogFooter>
        </form>
      </PageDialog>

      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Remove ${deleting?.data.ticker ?? ""}?`}
        description="It leaves your portfolio and net worth. This can't be undone."
        confirmLabel="Remove"
        onConfirm={() => {
          if (deleting) void handleDelete(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
