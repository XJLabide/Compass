import { NextResponse } from "next/server";
import { REPORTING_CURRENCY_OPTIONS } from "@/lib/money/currency";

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

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/finance/quote?symbols=SYMBOL1,SYMBOL2
 *
 * Live market quote API with a USD->PHP exchange rate.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawSymbols = searchParams.get("symbols") || "";
  const symbols = Array.from(
    new Set(
      rawSymbols
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    ),
  );

  const results: Record<string, StockQuote> = {};
  const now = Date.now();
  let usdToPhpRate = 58.50; // Fallback rate
  let usdRates: Record<string, number> = { USD: 1 };

  // 1. Fetch live USD -> PHP exchange rate from Open Exchange Rates API
  try {
    const fxRes = await fetch("https://open.er-api.com/v6/latest/USD", {
      cache: "no-store",
    });
    if (fxRes.ok) {
      const fxJson = await fxRes.json();
      const rates = fxJson?.rates as Record<string, unknown> | undefined;
      if (rates) {
        usdRates = { USD: 1 };
        for (const currency of REPORTING_CURRENCY_OPTIONS) {
          const rate = Number(rates[currency]);
          if (Number.isFinite(rate) && rate > 0) {
            usdRates[currency] = rate;
          }
        }
        if (usdRates.PHP) {
          usdToPhpRate = usdRates.PHP;
        }
      }
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("Failed to fetch live FX rate:", err);
  }

  // 2. Fetch live stock quotes from Yahoo Finance
  if (symbols.length > 0) {
    try {
      const targetUrl = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(
        symbols.join(","),
      )}&includeTimestamps=false`;

      const response = await fetch(targetUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          "Cache-Control": "no-cache, no-store, must-revalidate",
          Pragma: "no-cache",
        },
        cache: "no-store",
      });

      if (response.ok) {
        const json = await response.json();
        const quoteResponse = json?.quoteResponse?.result || [];

        for (const item of quoteResponse) {
          const sym = item.symbol.toUpperCase();
          const livePrice = Number(
            item.regularMarketPrice ?? item.postMarketPrice ?? item.preMarketPrice ?? 0,
          );
          const change = Number(item.regularMarketChange ?? 0);
          const changePercent = Number(item.regularMarketChangePercent ?? 0);
          const prevClose = Number(
            item.regularMarketPreviousClose ?? livePrice ?? 0,
          );

          results[sym] = {
            symbol: sym,
            price: livePrice,
            change,
            changePercent,
            previousClose: prevClose,
            name: item.shortName || item.longName || sym,
            currency: item.currency || "USD",
            updatedAt: now,
            isFallback: false,
          };
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn("Failed to fetch live quotes:", err);
    }
  }

  // Fallback for missing symbols if external API is temporarily unreachable
  for (const sym of symbols) {
    if (!results[sym]) {
      const fallbackPrice = 100.00;
      results[sym] = {
        symbol: sym,
        price: fallbackPrice,
        change: 0,
        changePercent: 0,
        previousClose: fallbackPrice,
        name: sym,
        currency: "USD",
        updatedAt: now,
        isFallback: true,
      };
    }
  }

  return NextResponse.json(
    { quotes: results, usdToPhpRate, usdRates },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    },
  );
}
