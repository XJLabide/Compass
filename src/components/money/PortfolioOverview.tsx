"use client";

import { Plus, TrendingDown, TrendingUp } from "lucide-react";

import {
  FINANCE_HERO_BACKGROUND_STYLE,
  FINANCE_HERO_CARD_CLASS,
} from "@/components/money/financeHeroStyles";

interface PortfolioOverviewProps {
  value: string;
  valueDescription: string;
  marketChange: string | null;
  marketChangeDescription: string;
  isMarketGain: boolean;
  stocksValue: string;
  stocksCount: number;
  etfsValue: string;
  etfsCount: number;
  quoteStatus: string;
  quoteIsAvailable: boolean;
  isRefreshing: boolean;
  exchangeRateDescription: string;
  onAddStock: () => void;
}

function PortfolioValueCard({
  value,
  valueDescription,
  marketChange,
  marketChangeDescription,
  isMarketGain,
  quoteStatus,
  quoteIsAvailable,
  isRefreshing,
  exchangeRateDescription,
}: Omit<PortfolioOverviewProps, "stocksValue" | "stocksCount" | "etfsValue" | "etfsCount" | "onAddStock">) {
  return (
    <section
      style={FINANCE_HERO_BACKGROUND_STYLE}
      className={`${FINANCE_HERO_CARD_CLASS} space-y-5`}
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-white">Portfolio value</h2>
          <p className="mt-2 text-4xl font-semibold tracking-tight text-white tabular-nums sm:text-5xl">
            {value}
          </p>
          <p className="mt-2 text-sm text-[#c0d8cd]">{valueDescription}</p>

          {marketChange ? (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={`inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums ${isMarketGain ? "text-[#a1e4b8]" : "text-rose-300"}`}>
                {isMarketGain ? <TrendingUp aria-hidden="true" className="h-4 w-4" /> : <TrendingDown aria-hidden="true" className="h-4 w-4" />}
                {marketChange}
              </span>
              <span className="text-xs text-[#c0d8cd]">{marketChangeDescription}</span>
            </div>
          ) : (
            <p className="mt-4 text-sm text-[#c0d8cd]">{marketChangeDescription}</p>
          )}
        </div>

      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-4 text-xs text-[#c0d8cd]" aria-live="polite">
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${isRefreshing ? "bg-amber-300" : quoteIsAvailable ? "bg-[#a1e4b8]" : "bg-neutral-400"}`} />
        <span>{quoteStatus}</span>
        {exchangeRateDescription ? <span>· {exchangeRateDescription}</span> : null}
      </p>
    </section>
  );
}

function EquityTypeCard({
  title,
  value,
  count,
  markerClass,
}: {
  title: string;
  value: string;
  count: number;
  markerClass: string;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-border bg-neutral-900/40 p-4 sm:p-5">
      <div className="flex items-center gap-2 text-sm text-neutral-300">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${markerClass}`} />
        <h2 className="font-medium">{title}</h2>
      </div>
      <p className="mt-3 truncate text-xl font-semibold tabular-nums text-neutral-100 sm:text-2xl">
        {value}
      </p>
      <p className="mt-1 text-xs text-muted">
        {count} {count === 1 ? "position" : "positions"}
      </p>
    </section>
  );
}

function AddStockAction({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#78d9a8] px-5 text-sm font-semibold text-[#0b3328] transition-colors hover:bg-[#64c892] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      <Plus aria-hidden="true" className="h-4 w-4" />
      Add Stock or ETF
    </button>
  );
}

export default function PortfolioOverview(props: PortfolioOverviewProps) {
  return (
    <div className="space-y-4">
      <PortfolioValueCard {...props} />
      <div className="grid grid-cols-1 gap-4 min-[360px]:grid-cols-2">
        <EquityTypeCard
          title="Stocks"
          value={props.stocksValue}
          count={props.stocksCount}
          markerClass="bg-[#78d9a8]"
        />
        <EquityTypeCard
          title="ETFs"
          value={props.etfsValue}
          count={props.etfsCount}
          markerClass="bg-sky-400"
        />
      </div>
      <AddStockAction onClick={props.onAddStock} />
    </div>
  );
}
