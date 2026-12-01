import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { CandleChart, chartZonesFrom, toChartPlan } from "@/components/candle-chart";
import { getStockBundle } from "@/lib/market/api";
import { buildSetups, setupsForStyle, snapshot } from "@/lib/market/setups";
import { STYLE_LABEL, type Style } from "@/lib/market/types";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";

const COPY: Record<Style, { tf: string; rules: string[] }> = {
  scalping: {
    tf: "1m–15m",
    rules: [
      "Session VWAP reclaim or loss.",
      "EMA 9/20 proximity with a response candle.",
      "Relative volume versus the 20-bar average.",
      "Nearby support or resistance from recent swings.",
      "No setup is issued as an unconditional order.",
    ],
  },
  intraday: {
    tf: "5m–1h",
    rules: [
      "EMA 20/50 structure and VWAP side.",
      "Opening context is limited to prior-day high/low when those bars are in the loaded series.",
      "RSI and MACD histogram as filters, not triggers alone.",
      "Breakout requires a close through a zone plus volume above 1.5× the 20-bar average.",
    ],
  },
  swing: {
    tf: "Daily / hourly",
    rules: [
      "EMA 20 pullback in an uptrend, or EMA 50 pullback while price is above EMA 200.",
      "Support bounce and resistance breakout use zones, not single prices.",
      "RSI mean-reversion only when RSI is below 30 and the trend is not a strong downtrend.",
    ],
  },
  positional: {
    tf: "Daily and weekly",
    rules: [
      "Weekly bias is the daily EMA 50/200 stack on the loaded history.",
      "Invalidation sits beyond the nearest support zone or EMA, using ATR as a buffer.",
      "Fundamentals are not invented. Valuation stays on the stock page with your inputs.",
    ],
  },
  delivery: {
    tf: "Daily",
    rules: [
      "Delivery research leans on trend structure, drawdown and your fundamental inputs.",
      "A support zone can be an accumulation watch. It is not a buy instruction.",
      "Debt, cash flow, ROE and ROCE stay blank until a fundamentals feed is connected.",
    ],
  },
  longterm: {
    tf: "1Y–6Y where history exists",
    rules: [
      "Price CAGR, drawdown and volatility are computed from split-adjusted closes.",
      "Bear, base and bull ranges are either historical percentiles or your explicit P/E assumptions.",
      "Methods are shown separately and are never averaged into one target.",
    ],
  },
};

export function StrategyDesk({ style }: { style: Style }) {
  const [exchange, setExchange] = useState("NSE");
  const [symbol, setSymbol] = useState("RELIANCE");
  const [run, setRun] = useState(false);
  const intraday = style === "scalping" || style === "intraday";
  const q = useQuery({
    queryKey: ["strategy-run", style, exchange, symbol],
    enabled: run,
    queryFn: () =>
      getStockBundle({
        data: {
          exchange,
          symbol: symbol.trim().toUpperCase(),
          interval: intraday ? "5m" : "1d",
          range: intraday ? "5d" : "2y",
        },
      }),
  });
  const bars = q.data?.history?.bars ?? [];
  const quote = q.data?.quote;
  const snap = bars.length ? snapshot(bars, quote?.fiftyTwoWeekHigh, quote?.fiftyTwoWeekLow) : null;
  const setups = snap ? setupsForStyle(buildSetups(bars, snap), style) : [];
  const copy = COPY[style];
  const [picked, setPicked] = useState<string | null>(null);
  const selected = setups.some((s) => s.id === picked) ? picked : (setups.find((s) => s.active)?.id ?? setups[0]?.id ?? null);
  return (
    <div className="space-y-4">
      <header>
        <p className="text-[11px] uppercase tracking-widest text-brass">Strategy module</p>
        <h1 className="text-2xl font-semibold">{STYLE_LABEL[style]}</h1>
        <p className="text-sm text-muted">Typical bars: {copy.tf}. Outputs are potential setups.</p>
      </header>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {copy.rules.map((r) => <li key={r}>{r}</li>)}
      </ul>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setRun(true);
          void q.refetch();
        }}
      >
        <select className="h-11 rounded-sm border border-border bg-surface px-2" value={exchange} onChange={(e) => setExchange(e.target.value)}>
          <option>NSE</option>
          <option>BSE</option>
        </select>
        <input className="h-11 rounded-sm border border-border bg-surface px-2 uppercase" value={symbol} onChange={(e) => setSymbol(e.target.value)} />
        <button className="h-11 rounded-sm bg-brass px-3 text-sm text-brass-ink" type="submit">Run on delayed data</button>
      </form>
      {q.isFetching && <p className="text-sm text-muted">Fetching bars…</p>}
      {q.data?.warning && <p className="text-sm text-down">{q.data.warning}</p>}
      {q.data?.listing && (
        <p className="text-sm">
          <Link className="text-brass" to="/stock/$exchange/$symbol" params={{ exchange: q.data.listing.exchange, symbol: q.data.listing.symbol }}>
            Open {q.data.listing.companyName}
          </Link>
          {quote ? ` · ${inr(quote.price)}` : ""}
        </p>
      )}
      {bars.length > 1 && (
        <CandleChart
          bars={bars}
          daily={!intraday}
          plans={setups.map(toChartPlan)}
          zones={chartZonesFrom(snap)}
          planId={selected}
          onPlanId={setPicked}
        />
      )}
      <div className="space-y-2">
        {setups.map((s) => {
          const onChart = s.id === selected;
          return (
            <article key={s.id} className={cn("rounded-md border bg-surface p-3 text-sm", onChart ? "border-brass" : "border-border")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium">{s.name}</h2>
                <span className="tabular text-xs text-brass">{s.score}/{s.scoreMax} {s.active ? "active" : "inactive"}</span>
              </div>
              <p className="mt-1">{s.headline}</p>
              <p className="mt-1 text-xs text-muted">
                Entry zone {s.entryLow != null ? `${inr(s.entryLow)}–${inr(s.entryHigh)}` : "—"}
                {" · "}Invalidation {s.invalidation != null ? inr(s.invalidation) : "—"}
                {" · "}Target 1 {s.targets[0] != null ? inr(s.targets[0]) : "—"}
                {" · "}Target 2 {s.targets[1] != null ? inr(s.targets[1]) : "—"}
                {" · "}R {s.rr?.toFixed(2) ?? "—"}
              </p>
              <button
                type="button"
                className={cn("mt-2 min-h-9 rounded-sm border px-2 text-xs", onChart ? "border-brass text-brass" : "border-border")}
                onClick={() => setPicked(s.id)}
              >
                {onChart ? "Marked on the chart" : "Mark on the chart"}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
