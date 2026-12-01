import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CandleChart, chartZonesFrom, toChartPlan } from "@/components/candle-chart";
import { askResearch, getHeadlines, getStockBundle } from "@/lib/market/api";
import { runBacktest } from "@/lib/market/backtest";
import { estimateCharges, positionSize } from "@/lib/market/charges";
import { aggregateBars, adx, lastNum, obv, sma, stochastic } from "@/lib/market/indicators";
import { fibRetracement } from "@/lib/market/levels";
import { detectPatterns, patternStats } from "@/lib/market/patterns";
import { historicalScenarios, valuationMethods, windowStats } from "@/lib/market/scenarios";
import { BACKTEST_STRATEGIES, buildSetups, setupsForStyle, snapshot } from "@/lib/market/setups";
import type { Bar, Style } from "@/lib/market/types";
import { STYLE_LABEL } from "@/lib/market/types";
import { useDesk } from "@/lib/desk-store";
import { inr, istDate, istDateTime, num, pct, signedClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from "recharts";

const TFS = [
  { id: "1m", label: "1m", interval: "1m", range: "5d", agg: 1, daily: false },
  { id: "3m", label: "3m", interval: "1m", range: "5d", agg: 3, daily: false },
  { id: "5m", label: "5m", interval: "5m", range: "5d", agg: 1, daily: false },
  { id: "10m", label: "10m", interval: "5m", range: "1mo", agg: 2, daily: false },
  { id: "15m", label: "15m", interval: "15m", range: "1mo", agg: 1, daily: false },
  { id: "30m", label: "30m", interval: "30m", range: "1mo", agg: 1, daily: false },
  { id: "1h", label: "1h", interval: "60m", range: "6mo", agg: 1, daily: false },
  { id: "4h", label: "4h", interval: "60m", range: "2y", agg: 4, daily: false },
  { id: "1d", label: "1D", interval: "1d", range: "10y", agg: 1, daily: true },
  { id: "1w", label: "1W", interval: "1wk", range: "10y", agg: 1, daily: true },
  { id: "1mo", label: "1M", interval: "1mo", range: "max", agg: 1, daily: true },
] as const;

const TABS = [
  "Overview",
  "Chart",
  "Technical",
  "Patterns",
  "Levels",
  "Strategies",
  "Trade planner",
  "Fundamentals",
  "Financials",
  "News",
  "Actions",
  "History",
  "Backtest",
  "Paper trade",
] as const;

export function StockWorkspace({ exchange, symbol }: { exchange: string; symbol: string }) {
  const [tfId, setTfId] = useState<(typeof TFS)[number]["id"]>("1d");
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [style, setStyle] = useState<Style>("swing");
  const tf = TFS.find((t) => t.id === tfId) ?? TFS[8];
  const daily = useQuery({
    queryKey: ["bundle", exchange, symbol, "1d", "10y"],
    queryFn: () => getStockBundle({ data: { exchange, symbol, interval: "1d", range: "10y" } }),
  });
  const intra = useQuery({
    queryKey: ["bundle", exchange, symbol, tf.interval, tf.range],
    queryFn: () => getStockBundle({ data: { exchange, symbol, interval: tf.interval, range: tf.range } }),
    enabled: !(tf.interval === "1d" && tf.range === "10y"),
  });
  const listing = daily.data?.listing ?? intra.data?.listing ?? null;
  const sourceBars = (tf.interval === "1d" && tf.range === "10y" ? daily.data?.history?.bars : intra.data?.history?.bars) ?? [];
  const bars = useMemo(() => (tf.agg > 1 ? aggregateBars(sourceBars, tf.agg) : sourceBars), [sourceBars, tf.agg]);
  const dailyBars = daily.data?.history?.bars ?? [];
  const quote = (tf.interval === "1d" && tf.range === "10y" ? daily.data?.quote : intra.data?.quote) ?? daily.data?.quote ?? null;
  const price = quote?.price ?? bars.at(-1)?.close ?? null;
  const snap = useMemo(
    () => (bars.length ? snapshot(bars, quote?.fiftyTwoWeekHigh, quote?.fiftyTwoWeekLow) : null),
    [bars, quote?.fiftyTwoWeekHigh, quote?.fiftyTwoWeekLow],
  );
  const setups = useMemo(() => (snap && bars.length ? buildSetups(bars, snap) : []), [bars, snap]);
  const styled = setupsForStyle(setups, style);
  const chartPlans = useMemo(() => setups.map(toChartPlan), [setups]);
  const chartZones = useMemo(() => chartZonesFrom(snap), [snap]);
  const news = useQuery({
    queryKey: ["news", listing?.companyName],
    queryFn: () => getHeadlines({ data: { query: `${listing?.companyName} ${listing?.symbol} stock India` } }),
    enabled: !!listing && (tab === "News" || tab === "Overview"),
  });

  if (daily.isLoading) return <p className="text-sm text-muted">Loading listing and delayed history…</p>;
  if (!listing) {
    return (
      <div className="rounded-md border border-border bg-surface p-6">
        <h1 className="text-lg font-semibold">Listing not in the instrument master</h1>
        <p className="mt-2 text-sm text-muted">No NSE/BSE equity row for {exchange}:{symbol}. Search the full master instead of guessing a price.</p>
      </div>
    );
  }

  const unavailable = !bars.length && (intra.data?.warning || daily.data?.warning);

  return (
    <div className="rise space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-brass">{listing.exchange} · {listing.series || "EQ"}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{listing.companyName}</h1>
          <p className="mt-1 text-sm text-muted">
            {listing.symbol}
            {listing.exchange === "BSE" ? ` · BSE ${listing.securityCode}` : ` · token ${listing.securityCode}`}
            {listing.isin ? ` · ${listing.isin}` : " · ISIN not on file"}
            {listing.sector ? ` · ${listing.sector}` : " · sector untagged"}
            {listing.faceValue ? ` · FV ${listing.faceValue}` : ""}
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            {(daily.data?.related ?? []).filter((r) => r.id !== listing.id).map((r) => (
              <Link key={r.id} to="/stock/$exchange/$symbol" params={{ exchange: r.exchange, symbol: r.symbol }} className="rounded-sm border border-border px-2 py-1 text-brass">
                Also on {r.exchange}: {r.symbol}{r.exchange === "BSE" ? ` (${r.securityCode})` : ""}
              </Link>
            ))}
          </div>
        </div>
        <div className="text-right">
          <p className={`tabular text-3xl font-semibold ${signedClass(quote?.change)}`}>{price != null ? inr(price) : "—"}</p>
          <p className={`tabular text-sm ${signedClass(quote?.changePct)}`}>
            {quote ? `${inr(quote.change)} (${pct(quote.changePct)})` : "Quote unavailable"}
          </p>
          <p className="text-[11px] text-muted">{quote?.asOf ? `Delayed · ${istDateTime(quote.asOf)} IST` : "Market data unavailable / delayed."}</p>
          <button
            className="mt-2 min-h-9 rounded-sm border border-border px-2 text-xs"
            onClick={() => useDesk.getState().addWatch("main", listing.id)}
          >
            Add to watchlist
          </button>
        </div>
      </header>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        <Metric k="Day high" v={inr(quote?.dayHigh)} />
        <Metric k="Day low" v={inr(quote?.dayLow)} />
        <Metric k="52w high" v={inr(quote?.fiftyTwoWeekHigh)} />
        <Metric k="52w low" v={inr(quote?.fiftyTwoWeekLow)} />
        <Metric k="Volume" v={quote?.volume != null ? new Intl.NumberFormat("en-IN").format(quote.volume) : "—"} />
        <Metric k="Mkt cap" v="Unavailable" hint="Not in the delayed quote payload. Not estimated." />
      </dl>
      {unavailable && <p className="rounded-md border border-down/40 bg-down-soft px-3 py-2 text-sm text-down">{unavailable}</p>}
      <div className="flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn("shrink-0 rounded-sm border px-2 py-1.5 text-xs", tab === t ? "border-brass text-brass" : "border-border text-muted")}>
            {t}
          </button>
        ))}
      </div>
      <div className="flex gap-1 overflow-x-auto">
        {TFS.map((t) => (
          <button key={t.id} onClick={() => setTfId(t.id)} className={cn("shrink-0 rounded-sm border px-2 py-1 text-[11px]", tfId === t.id ? "border-brass bg-surface-2 text-brass" : "border-border")}>
            {t.label}
          </button>
        ))}
      </div>

      {(tab === "Overview" || tab === "Chart" || tab === "Technical") && (
        bars.length > 1 ? <CandleChart bars={bars} daily={tf.daily} plans={chartPlans} zones={chartZones} onAlert={(level) => useDesk.getState().addAlert({ listingId: listing.id, symbol: listing.symbol, exchange: listing.exchange, kind: "level", level, note: "Chart alert" })} /> : <p className="text-sm text-muted">No candles returned for this timeframe.</p>
      )}

      {tab === "Overview" && snap && (
        <section className="grid gap-3 lg:grid-cols-2">
          <Panel title="Technical summary">
            <Summary snap={snap} />
          </Panel>
          <Panel title="Why this trend">
            <ul className="space-y-1 text-sm">
              {snap.trend.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </Panel>
          <Panel title="Active conditional setups">
            <SetupList items={styled.filter((s) => s.active)} empty="No setup is active on this timeframe. Open Strategies to see every failed condition." />
          </Panel>
          <Panel title="Headlines">
            <NewsList items={news.data?.items ?? []} warning={news.data?.warning} note={news.data?.attribution} />
          </Panel>
        </section>
      )}

      {tab === "Technical" && snap && <TechnicalPanel bars={bars} snap={snap} />}
      {tab === "Patterns" && <PatternPanel bars={dailyBars.length ? dailyBars : bars} />}
      {tab === "Levels" && snap && <LevelPanel bars={bars} snap={snap} />}
      {tab === "Strategies" && (
        <div className="space-y-3">
          <StylePicker style={style} setStyle={setStyle} />
          <p className="text-xs text-muted">Condition score counts rules that passed. It is not a probability of profit.</p>
          <SetupList items={styled} empty="No modules for this style." />
        </div>
      )}
      {tab === "Trade planner" && snap && (
        <Planner listingId={listing.id} symbol={listing.symbol} exchange={listing.exchange} style={style} setStyle={setStyle} snap={snap} setups={styled} timeframe={tf.id} />
      )}
      {tab === "Fundamentals" && <Fundamentals price={price} sector={listing.sector} />}
      {tab === "Financials" && (
        <Panel title="Financial statements">
          <p className="text-sm text-muted">Income statement, balance sheet and cash-flow series are not in the delayed quote feed. They are not estimated. Connect a licensed fundamentals provider before these tables can show figures.</p>
        </Panel>
      )}
      {tab === "News" && (
        <Panel title="Company developments">
          <NewsList items={news.data?.items ?? []} warning={news.data?.warning} note={news.data?.attribution} />
          <p className="mt-3 text-xs text-muted">Exchange filings, orders, capex and board actions are not scraped as facts unless a headline names them and cites a publisher. Treat unsourced claims as unverified.</p>
        </Panel>
      )}
      {tab === "Actions" && (
        <Panel title="Corporate actions in the price history">
          <Actions actions={daily.data?.history?.actions ?? []} />
          <p className="mt-2 text-xs text-muted">Chart prices are adjusted for splits reported by the provider. Dividends are listed and are not reinvested into the price series. Bonus, rights, buyback and merger rows appear only if the provider sends them — they are not filled in.</p>
        </Panel>
      )}
      {tab === "History" && price != null && <HistoryPanel bars={dailyBars} price={price} />}
      {tab === "Backtest" && <BacktestPanel bars={dailyBars} />}
      {tab === "Paper trade" && snap && (
        <Planner listingId={listing.id} symbol={listing.symbol} exchange={listing.exchange} style={style} setStyle={setStyle} snap={snap} setups={styled} timeframe={tf.id} />
      )}
      <Assistant context={contextText(listing.symbol, price, snap, styled)} />
    </div>
  );
}

function Metric({ k, v, hint }: { k: string; v: string; hint?: string }) {
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2">
      <dt className="text-[11px] text-muted">{k}</dt>
      <dd className="tabular text-sm" title={hint}>{v}</dd>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-border bg-surface p-3">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Summary({ snap }: { snap: NonNullable<ReturnType<typeof snapshot>> }) {
  const rows = [
    ["Trend", snap.trend.label],
    ["EMA 9 / 20 / 50 / 200", [snap.ema9, snap.ema20, snap.ema50, snap.ema200].map((n) => (n == null ? "—" : n.toFixed(2))).join(" · ")],
    ["RSI 14", num(snap.rsi, 1)],
    ["MACD hist", num(snap.macdHist, 2)],
    ["VWAP", snap.vwap == null ? "—" : inr(snap.vwap)],
    ["ATR 14", num(snap.atr, 2)],
    ["Rel. volume", snap.relVol == null ? "—" : `${snap.relVol.toFixed(2)}×`],
    ["Support", snap.supports[0] ? `${inr(snap.supports[0].low)}–${inr(snap.supports[0].high)}` : "—"],
    ["Resistance", snap.resistances[0] ? `${inr(snap.resistances[0].low)}–${inr(snap.resistances[0].high)}` : "—"],
  ];
  return (
    <dl className="space-y-1 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-border/70 py-1">
          <dt className="text-muted">{k}</dt>
          <dd className="tabular text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function SetupList({ items, empty }: { items: ReturnType<typeof buildSetups>; empty: string }) {
  if (!items.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="space-y-3">
      {items.map((s) => (
        <article key={s.id} className="rounded-md border border-border p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-medium">{s.name}</h3>
            <span className="tabular text-xs text-brass">Condition score {s.score}/{s.scoreMax} {s.active ? "· active" : "· inactive"}</span>
          </div>
          <p className="mt-1 text-sm">{s.headline}</p>
          <p className="mt-2 text-xs text-muted">
            Side: {s.side}. Entry zone {s.entryLow != null ? `${inr(s.entryLow)}–${inr(s.entryHigh)}` : "—"}. Invalidation {s.invalidation != null ? inr(s.invalidation) : "—"}. Target 1 {s.targets[0] != null ? inr(s.targets[0]) : "—"}. Target 2 {s.targets[1] != null ? inr(s.targets[1]) : "—"}. R multiple {s.rr != null ? s.rr.toFixed(2) : "—"}.
          </p>
          <ul className="mt-2 space-y-1 text-xs">
            {s.conditions.map((c) => (
              <li key={c.name} className={c.pass ? "text-up" : "text-muted"}>
                {c.pass ? "Pass" : "Fail"} · {c.name} · {c.detail} · weight {c.weight}
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

function StylePicker({ style, setStyle }: { style: Style; setStyle: (s: Style) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {(Object.keys(STYLE_LABEL) as Style[]).map((s) => (
        <button key={s} onClick={() => setStyle(s)} className={cn("rounded-sm border px-2 py-1 text-xs", style === s ? "border-brass text-brass" : "border-border")}>
          {STYLE_LABEL[s]}
        </button>
      ))}
    </div>
  );
}

function TechnicalPanel({ bars, snap }: { bars: Bar[]; snap: NonNullable<ReturnType<typeof snapshot>> }) {
  const st = stochastic(bars);
  const ax = adx(bars);
  const ob = obv(bars);
  const volSma = lastNum(sma(bars.map((b) => b.volume), 20));
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title="Indicator values">
        <Summary snap={snap} />
        <dl className="mt-2 space-y-1 text-sm">
          <Row k="ADX 14" v={num(lastNum(ax.adx), 1)} />
          <Row k="+DI / −DI" v={`${num(lastNum(ax.plus), 1)} / ${num(lastNum(ax.minus), 1)}`} />
          <Row k="Stochastic %K / %D" v={`${num(lastNum(st.k), 1)} / ${num(lastNum(st.d), 1)}`} />
          <Row k="OBV (last)" v={num(ob.at(-1) ?? null, 0)} />
          <Row k="Volume SMA 20" v={volSma != null ? new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(volSma) : "—"} />
          <Row k="EMA 100" v={num(snap.ema100, 2)} />
        </dl>
      </Panel>
      <Panel title="Reading">
        <p className="text-sm text-muted">Every number above is computed from the loaded bars only. Session VWAP resets each IST day. On a daily chart that VWAP is the day's typical-price average, which is a weak signal — switch to 5m–1h for VWAP reclaim logic.</p>
      </Panel>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/70 py-1">
      <dt className="text-muted">{k}</dt>
      <dd className="tabular">{v}</dd>
    </div>
  );
}

function PatternPanel({ bars }: { bars: Bar[] }) {
  const hits = useMemo(() => detectPatterns(bars), [bars]);
  const stats = useMemo(() => patternStats(bars, hits, 5), [bars, hits]);
  const recent = [...hits].slice(-8).reverse();
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title="Recent patterns on loaded daily bars">
        {recent.length === 0 && <p className="text-sm text-muted">No common patterns detected.</p>}
        <ul className="space-y-2 text-sm">
          {recent.map((h, i) => (
            <li key={`${h.time}-${h.name}-${i}`}>
              <span className="font-medium">{h.name}</span> · {h.bias} · {istDate(h.time)}
              <span className="block text-xs text-muted">{h.note}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Follow-through on this symbol">
        <p className="mb-2 text-xs text-muted">Completed 5-bar windows only. The newest incomplete pattern is excluded. This is not a chance of profit.</p>
        <ul className="space-y-2 text-sm">
          {stats.map((s) => (
            <li key={s.name}>
              {s.name}: n={s.samples}
              {s.avgForwardPct != null ? ` · avg ${pct(s.avgForwardPct)} · follow-through ${s.followThroughRate?.toFixed(0)}%` : ""}
              <span className="block text-xs text-muted">{s.note}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function LevelPanel({ bars, snap }: { bars: Bar[]; snap: NonNullable<ReturnType<typeof snapshot>> }) {
  const fib = fibRetracement(bars);
  const prev = bars.length > 1 ? bars[bars.length - 2] : null;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title="Potential zones">
        <p className="mb-2 text-xs text-muted">Zones cluster swing highs and lows. They are bands, not exact lines.</p>
        {[...snap.resistances, ...snap.supports].map((z, i) => (
          <p key={i} className="border-b border-border py-1 text-sm">
            {z.kind === "support" ? "Potential support" : "Potential resistance"} {inr(z.low)}–{inr(z.high)}
            <span className="block text-xs text-muted">{z.why}</span>
          </p>
        ))}
      </Panel>
      <Panel title="Fibonacci and pivots">
        {fib ? (
          <ul className="text-sm">
            {fib.levels.map((lv) => (
              <li key={`${lv.kind}-${lv.ratio}`} className="flex justify-between border-b border-border py-1">
                <span>{lv.kind} {lv.ratio}</span>
                <span className="tabular">{inr(lv.price)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">Not enough bars for a swing.</p>}
        {prev && <PivotNote bar={prev} />}
      </Panel>
    </div>
  );
}

function PivotNote({ bar }: { bar: Bar }) {
  const p = (bar.high + bar.low + bar.close) / 3;
  return <p className="mt-2 text-xs text-muted">Floor pivot from the previous bar: P {inr(p)}, R1 {inr(2 * p - bar.low)}, S1 {inr(2 * p - bar.high)}. Classic formula, not a prediction.</p>;
}

function Planner({
  listingId, symbol, exchange, style, setStyle, snap, setups, timeframe,
}: {
  listingId: string;
  symbol: string;
  exchange: string;
  style: Style;
  setStyle: (s: Style) => void;
  snap: NonNullable<ReturnType<typeof snapshot>>;
  setups: ReturnType<typeof buildSetups>;
  timeframe: string;
}) {
  const prefs = useDesk((s) => s.prefs);
  const openTrade = useDesk((s) => s.openTrade);
  const saveSignal = useDesk((s) => s.saveSignal);
  const best = setups.find((s) => s.active) ?? setups[0];
  const [entry, setEntry] = useState(best?.entryHigh ?? snap.price);
  const [stop, setStop] = useState(best?.invalidation ?? snap.price * 0.98);
  const [target, setTarget] = useState(best?.targets[0] ?? snap.price * 1.04);
  const [side, setSide] = useState<"long" | "short">(best?.side === "short" ? "short" : "long");
  const size = positionSize(prefs.capital, prefs.riskPct, entry, stop);
  const charges = size.qty ? estimateCharges(size.qty, entry, target, prefs) : null;
  return (
    <div className="grid gap-3 lg:grid-cols-[1.2fr_0.8fr]">
      <Panel title="Plan my trade">
        <StylePicker style={style} setStyle={setStyle} />
        <p className="mt-3 text-sm">{best ? best.headline : "No module output."}</p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <Field label="Entry" value={entry} set={setEntry} />
          <Field label="Stop" value={stop} set={setStop} />
          <Field label="Target" value={target} set={setTarget} />
          <label className="text-xs text-muted">Side
            <select className="mt-1 block h-10 w-full rounded-sm border border-border bg-bg px-2 text-sm" value={side} onChange={(e) => setSide(e.target.value as "long" | "short")}>
              <option value="long">Long</option>
              <option value="short">Short (simulated)</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-sm">Capital {inr(prefs.capital, 0)} · risk {prefs.riskPct}% · max risk {inr(size.riskAmount, 0)} · risk/share {inr(size.perShare)} · quantity {size.qty}. {size.note}</p>
        {charges && <p className="mt-1 text-xs text-muted">Illustrative round-trip charges if target fills: {inr(charges.total)}. Assumptions live in Settings.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            className="min-h-11 rounded-sm bg-brass px-3 text-sm font-medium text-brass-ink disabled:opacity-40"
            disabled={size.qty < 1}
            onClick={() => {
              openTrade({
                portfolioId: style === "scalping" ? "scalp" : style === "intraday" ? "intra" : style === "swing" ? "swing" : style === "positional" ? "pos" : style === "delivery" ? "del" : "lt",
                listingId, symbol, exchange, side, qty: size.qty, entry, stop, target,
                strategy: best?.name ?? style, timeframe, reason: best?.headline ?? "Manual paper plan",
                charges: charges ? charges.total / 2 : 0,
              });
            }}
          >
            Paper trade
          </button>
          {best && best.side !== "watch" && best.entryLow != null && best.invalidation != null && (
            <button
              className="min-h-11 rounded-sm border border-border px-3 text-sm"
              onClick={() => saveSignal({
                listingId, symbol, exchange, strategy: best.name, style, timeframe,
                priceAtSignal: snap.price, entryLow: best.entryLow!, entryHigh: best.entryHigh ?? best.entryLow!,
                stop: best.invalidation!, targets: best.targets, score: best.score, scoreMax: best.scoreMax, side: best.side === "short" ? "short" : "long",
              })}
            >
              Save signal before outcome
            </button>
          )}
        </div>
      </Panel>
      <Panel title="Context used">
        <Summary snap={snap} />
      </Panel>
    </div>
  );
}

function Field({ label, value, set }: { label: string; value: number; set: (n: number) => void }) {
  return (
    <label className="text-xs text-muted">{label}
      <input className="tabular mt-1 block h-10 w-full rounded-sm border border-border bg-bg px-2 text-sm text-fg" value={Number.isFinite(value) ? value : ""} onChange={(e) => set(Number(e.target.value))} />
    </label>
  );
}

function Fundamentals({ price, sector }: { price: number | null; sector: string }) {
  return (
    <Panel title="Fundamentals">
      <p className="text-sm text-muted">P/E, P/B, ROE, ROCE, debt, earnings and cash flow are not returned by the delayed price feed. Sector tag: {sector || "untagged (curated large-cap overlay only)"}. No ratios are invented. Use the History tab for price behaviour and the scenario form to test your own assumptions.</p>
      {price != null && <HistoryPanel bars={[]} price={price} assumptionsOnly />}
    </Panel>
  );
}

function HistoryPanel({ bars, price, assumptionsOnly = false }: { bars: Bar[]; price: number; assumptionsOnly?: boolean }) {
  const windows = assumptionsOnly ? [] : [1, 3, 5, 6].map((y) => windowStats(bars, y, `${y}Y`));
  const scen = assumptionsOnly ? null : historicalScenarios(bars, 252);
  const [eps, setEps] = useState("");
  const [years, setYears] = useState(1);
  const [gB, setGB] = useState(4);
  const [gBase, setGBase] = useState(10);
  const [gBull, setGBull] = useState(16);
  const [peB, setPeB] = useState(15);
  const [peBase, setPeBase] = useState(22);
  const [peBull, setPeBull] = useState(30);
  const methods = valuationMethods({
    price, eps: Number(eps) || null, book: null, ebitdaCr: null, netDebtCr: null, sharesCr: null,
    years, growthBear: gB, growthBase: gBase, growthBull: gBull, peBear: peB, peBase, peBull,
    pbBear: null, pbBase: null, pbBull: null, evEbitda: null, pegGrowth: gBase,
  });
  return (
    <div className="space-y-3">
      {!assumptionsOnly && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {windows.map((w) => (
            <div key={w.label} className="rounded-md border border-border bg-surface p-3 text-sm">
              <p className="font-medium">{w.label}</p>
              <p className="tabular">CAGR {pct(w.cagr)}</p>
              <p className="tabular">Abs {pct(w.absolutePct)}</p>
              <p className="tabular">Max DD {pct(w.maxDrawdownPct)}</p>
              <p className="tabular">Vol {pct(w.volPct)}</p>
              <p className="text-[11px] text-muted">{w.note}</p>
            </div>
          ))}
        </div>
      )}
      {scen && !("error" in scen) && (
        <Panel title="12-month historical-window scenarios">
          <p className="text-sm">Bear {inr(scen.bear[0])}–{inr(scen.bear[1])}. Base {inr(scen.base[0])}–{inr(scen.base[1])}. Bull {inr(scen.bull[0])}–{inr(scen.bull[1])}.</p>
          <p className="mt-1 text-xs text-muted">{scen.note} Samples: {scen.samples}. Current {inr(scen.price)}.</p>
        </Panel>
      )}
      {scen && "error" in scen && <p className="text-sm text-muted">{scen.error}</p>}
      <Panel title="Your valuation assumptions">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-sm">
          <Field label="Current EPS (your input)" value={Number(eps)} set={(n) => setEps(String(n))} />
          <Field label="Years" value={years} set={setYears} />
          <Field label="Growth bear %" value={gB} set={setGB} />
          <Field label="Growth base %" value={gBase} set={setGBase} />
          <Field label="Growth bull %" value={gBull} set={setGBull} />
          <Field label="P/E bear" value={peB} set={setPeB} />
          <Field label="P/E base" value={peBase} set={setPeBase} />
          <Field label="P/E bull" value={peBull} set={setPeBull} />
        </div>
        <div className="mt-3 space-y-2 text-sm">
          {methods.map((m) => (
            <div key={m.method} className="border-t border-border pt-2">
              <p className="font-medium">{m.method} {m.usable ? "" : "· withheld"}</p>
              <p className="tabular text-xs">Bear {m.bear} · Base {m.base} · Bull {m.bull}</p>
              <p className="text-xs text-muted">{m.assumption}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function Actions({ actions }: { actions: { type: string; date: number; amount?: number; ratio?: string }[] }) {
  if (!actions.length) return <p className="text-sm text-muted">No dividend or split events were returned for this history.</p>;
  return (
    <ul className="text-sm">
      {actions.map((a, i) => (
        <li key={i} className="flex justify-between border-b border-border py-1">
          <span>{a.type} · {istDate(a.date)}</span>
          <span className="tabular">{a.amount != null ? `₹${a.amount}` : a.ratio}</span>
        </li>
      ))}
    </ul>
  );
}

function BacktestPanel({ bars }: { bars: Bar[] }) {
  const prefs = useDesk((s) => s.prefs);
  const [strategy, setStrategy] = useState<string>(BACKTEST_STRATEGIES[0].id);
  const [result, setResult] = useState<ReturnType<typeof runBacktest> | null>(null);
  return (
    <Panel title="Backtest on split-adjusted daily bars">
      <div className="flex flex-wrap gap-2">
        <select className="h-10 rounded-sm border border-border bg-bg px-2 text-sm" value={strategy} onChange={(e) => setStrategy(e.target.value)}>
          {BACKTEST_STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <button className="min-h-10 rounded-sm bg-brass px-3 text-sm text-brass-ink" onClick={() => setResult(runBacktest(bars, { strategy, capital: prefs.capital, riskPct: prefs.riskPct, charges: prefs, allowShort: false }))}>
          Run backtest
        </button>
      </div>
      <ul className="mt-2 list-disc pl-4 text-xs text-muted">
        <li>Only information available at the signal bar is used. Fill is the next open plus slippage.</li>
        <li>If stop and target print in the same bar, the stop is taken.</li>
        <li>Long-only cash book. No leverage. Intraday history is too short here — this run is daily.</li>
      </ul>
      {result && (
        <div className="mt-3">
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Metric k="Trades" v={String(result.stats.total)} />
            <Metric k="Win rate" v={pct(result.stats.winRate)} />
            <Metric k="Net P&L" v={inr(result.stats.net)} />
            <Metric k="Profit factor" v={num(result.stats.profitFactor, 2)} />
            <Metric k="Max DD" v={pct(result.stats.maxDrawdownPct)} />
            <Metric k="CAGR" v={pct(result.stats.cagr)} />
            <Metric k="Sharpe (rf 0)" v={num(result.stats.sharpe, 2)} />
            <Metric k="Avg trade" v={inr(result.stats.avgTrade)} />
          </div>
          <div className="mt-3 h-40">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={result.equity.filter((_, i) => i % Math.ceil(result.equity.length / 180) === 0)}>
                <YAxis hide domain={["auto", "auto"]} />
                <Tooltip formatter={(v: number) => inr(v)} labelFormatter={() => ""} />
                <Line type="monotone" dataKey="equity" dot={false} stroke="var(--mr-brass)" strokeWidth={1.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[11px] text-muted">Equity curve of closed-trade cash. {result.notes[0]}</p>
        </div>
      )}
    </Panel>
  );
}

function NewsList({ items, warning, note }: { items: { title: string; source: string; publishedAt: string; url: string }[]; warning?: string | null; note?: string }) {
  if (warning && !items.length) return <p className="text-sm text-muted">{warning}</p>;
  return (
    <div>
      <ul className="space-y-2">
        {items.map((n) => (
          <li key={n.url + n.title} className="text-sm">
            <a href={n.url} target="_blank" rel="noreferrer" className="hover:text-brass">{n.title}</a>
            <span className="block text-[11px] text-muted">{n.source} · {n.publishedAt}</span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 text-[11px] text-muted">{note}</p>}
    </div>
  );
}

function contextText(symbol: string, price: number | null, snap: ReturnType<typeof snapshot>, setups: ReturnType<typeof buildSetups>) {
  if (!snap) return `${symbol}: history unavailable.`;
  const active = setups.filter((s) => s.active).map((s) => `${s.name} score ${s.score}/${s.scoreMax}: ${s.headline}`).join("\n");
  return [
    `Symbol ${symbol} last ${price}`,
    `Trend ${snap.trend.label}`,
    snap.trend.reasons.join(" "),
    `RSI ${snap.rsi} MACD hist ${snap.macdHist} VWAP ${snap.vwap} ATR ${snap.atr} relVol ${snap.relVol}`,
    `EMA20 ${snap.ema20} EMA50 ${snap.ema50} EMA200 ${snap.ema200}`,
    `Support ${snap.supports[0] ? `${snap.supports[0].low}-${snap.supports[0].high}` : "none"}`,
    `Resistance ${snap.resistances[0] ? `${snap.resistances[0].low}-${snap.resistances[0].high}` : "none"}`,
    active || "No active setup.",
  ].join("\n");
}

function Assistant({ context }: { context: string }) {
  const [q, setQ] = useState("Why is the current trend classified this way?");
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const prompts = [
    "Why is this trend classified this way?",
    "What would invalidate the active setup?",
    "Explain the nearest support zone.",
    "What does the condition score mean here?",
  ];
  return (
    <section className="rounded-md border border-border bg-surface p-3">
      <h2 className="text-sm font-semibold">Research assistant</h2>
      <p className="text-[11px] text-muted">Uses the numbers already on this page. It will not invent a target or a probability.</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {prompts.map((p) => (
          <button key={p} className="rounded-sm border border-border px-2 py-1 text-[11px]" onClick={() => setQ(p)}>{p}</button>
        ))}
      </div>
      <textarea value={q} onChange={(e) => setQ(e.target.value)} className="mt-2 min-h-16 w-full rounded-sm border border-border bg-bg p-2 text-sm" />
      <button
        className="mt-2 min-h-10 rounded-sm bg-brass px-3 text-sm text-brass-ink disabled:opacity-50"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setErr(null);
          void askResearch({ data: { question: q, context } })
            .then((r) => {
              if (r.ok) setAnswer(r.text);
              else setErr(r.error);
            })
            .catch(() => setErr("AI request failed."))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? "Asking…" : "Ask"}
      </button>
      {err && <p className="mt-2 text-sm text-down">{err}</p>}
      {answer && <p className="mt-2 whitespace-pre-wrap text-sm">{answer}</p>}
    </section>
  );
}
