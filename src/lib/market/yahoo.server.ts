import type { Bar, CorporateAction, Quote } from "./types";
import type { MarketDataProvider } from "./provider";
import { ProviderUnavailable } from "./provider";

const UA = "Mozilla/5.0 (compatible; mRuTrade/1.0; +https://mrutrade.local)";

const quoteCache = new Map<string, { at: number; quote: Quote }>();
const historyCache = new Map<string, { at: number; bars: Bar[]; actions: CorporateAction[] }>();

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
  });
  if (res.status === 429) throw new ProviderUnavailable("Market data unavailable / delayed. Provider rate limit.");
  if (!res.ok) throw new ProviderUnavailable(`Market data unavailable / delayed. (${res.status})`);
  return res.json();
}

type Meta = {
  regularMarketPrice?: number;
  regularMarketChangePercent?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketVolume?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  regularMarketTime?: number;
  currency?: string;
  symbol?: string;
};

function quoteFromMeta(yahooSymbol: string, meta: Meta): Quote | null {
  const price = meta.regularMarketPrice;
  if (price == null || !Number.isFinite(price) || price <= 0) return null;
  // chartPreviousClose is the anchor before the requested range (often years ago
  // on a 10y chart). Day change must follow regularMarketChangePercent.
  const pct =
    meta.regularMarketChangePercent != null && Number.isFinite(meta.regularMarketChangePercent)
      ? meta.regularMarketChangePercent
      : null;
  let previous: number | null = null;
  if (pct != null && Math.abs(pct) < 80) previous = price / (1 + pct / 100);
  else if (meta.previousClose != null && Number.isFinite(meta.previousClose)) previous = meta.previousClose;
  const change = previous != null ? price - previous : null;
  return {
    id: "",
    yahooSymbol,
    price,
    previousClose: previous,
    change,
    changePct: pct ?? (previous ? ((price - previous) / previous) * 100 : null),
    dayHigh: numOrNull(meta.regularMarketDayHigh),
    dayLow: numOrNull(meta.regularMarketDayLow),
    volume: numOrNull(meta.regularMarketVolume),
    fiftyTwoWeekHigh: numOrNull(meta.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: numOrNull(meta.fiftyTwoWeekLow),
    currency: "INR",
    asOf: meta.regularMarketTime ?? null,
    source: "yahoo-delayed",
    delayed: true,
  };
}

function numOrNull(n: unknown): number | null {
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

export async function sparkQuotes(yahooSymbols: string[]): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>();
  const now = Date.now();
  const need: string[] = [];
  for (const s of yahooSymbols) {
    const hit = quoteCache.get(s);
    if (hit && now - hit.at < 60_000) out.set(s, hit.quote);
    else need.push(s);
  }
  if (!need.length) return out;
  const url =
    "https://query1.finance.yahoo.com/v7/finance/spark?range=1d&interval=1d&symbols=" +
    need.map((s) => encodeURIComponent(s)).join(",");
  const json = (await getJson(url)) as {
    spark?: { result?: { symbol: string; response?: { meta?: Meta }[] }[] };
  };
  const got = new Set<string>();
  for (const item of json.spark?.result ?? []) {
    const meta = item.response?.[0]?.meta;
    if (!meta) continue;
    const q = quoteFromMeta(item.symbol, meta);
    if (!q) continue;
    quoteCache.set(item.symbol, { at: now, quote: q });
    out.set(item.symbol, q);
    got.add(item.symbol);
  }
  return out;
}

type ChartResult = {
  timestamp?: number[];
  indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[] };
  events?: {
    dividends?: Record<string, { amount: number; date: number }>;
    splits?: Record<string, { date: number; numerator: number; denominator: number; splitRatio?: string }>;
  };
  meta?: Meta;
};

export async function fetchHistory(
  yahooSymbol: string,
  interval: string,
  range: string,
): Promise<{ bars: Bar[]; actions: CorporateAction[]; meta: Quote | null } | null> {
  const key = `${yahooSymbol}|${interval}|${range}`;
  const cached = historyCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60_000) {
    return { bars: cached.bars, actions: cached.actions, meta: quoteCache.get(yahooSymbol)?.quote ?? null };
  }
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&events=div%7Csplit`;
  let json: { chart?: { result?: ChartResult[] | null; error?: { description?: string } | null } };
  try {
    json = (await getJson(url)) as typeof json;
  } catch {
    return null;
  }
  const result = json.chart?.result?.[0];
  if (!result?.timestamp?.length) return null;
  const q = result.indicators?.quote?.[0];
  if (!q) return null;
  const raw: Bar[] = [];
  for (let i = 0; i < result.timestamp.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    const v = q.volume?.[i] ?? 0;
    const t = result.timestamp[i];
    if (t == null || o == null || h == null || l == null || c == null) continue;
    if (![o, h, l, c].every(Number.isFinite)) continue;
    raw.push({ time: t, open: o, high: h, low: l, close: c, volume: v ?? 0 });
  }
  const splits = Object.values(result.events?.splits ?? {});
  const dividends = Object.values(result.events?.dividends ?? {});
  const bars = raw.map((b) => {
    let f = 1;
    let volF = 1;
    for (const s of splits) {
      if (b.time < s.date && s.numerator) {
        f *= s.denominator / s.numerator;
        volF *= s.numerator / s.denominator;
      }
    }
    return {
      time: b.time,
      open: b.open * f,
      high: b.high * f,
      low: b.low * f,
      close: b.close * f,
      volume: b.volume * volF,
    };
  });
  const actions: CorporateAction[] = [
    ...dividends.map((d) => ({
      type: "dividend" as const,
      date: d.date,
      amount: d.amount,
      source: "Yahoo Finance chart events (delayed prototype)",
    })),
    ...splits.map((s) => ({
      type: "split" as const,
      date: s.date,
      ratio: s.splitRatio,
      numerator: s.numerator,
      denominator: s.denominator,
      source: "Yahoo Finance chart events (delayed prototype)",
    })),
  ].sort((a, b) => b.date - a.date);
  historyCache.set(key, { at: Date.now(), bars, actions });
  const metaQ = result.meta ? quoteFromMeta(yahooSymbol, result.meta) : null;
  if (metaQ) quoteCache.set(yahooSymbol, { at: Date.now(), quote: metaQ });
  return { bars, actions, meta: metaQ };
}

export const yahooProvider: MarketDataProvider = {
  id: "yahoo-delayed",
  label: "Yahoo Finance delayed prototype",
  latency: "delayed",
  getQuotes: sparkQuotes,
  async getHistory(symbol, interval, range) {
    const h = await fetchHistory(symbol, interval, range);
    if (!h) return null;
    return { bars: h.bars, actions: h.actions };
  },
};

export type ScanState = {
  running: boolean;
  startedAt: number | null;
  finishedAt: number | null;
  total: number;
  done: number;
  failed: number;
  warning: string | null;
  quotes: Map<string, Quote>;
};

const scan: ScanState = {
  running: false,
  startedAt: null,
  finishedAt: null,
  total: 0,
  done: 0,
  failed: 0,
  warning: null,
  quotes: new Map(),
};

let scanTask: Promise<void> | null = null;

export function getScan(): ScanState {
  return scan;
}

export function ensureScan(rows: { id: string; yahooSymbol: string }[]) {
  const age = scan.finishedAt != null ? Date.now() - scan.finishedAt : Infinity;
  const ttl = scan.warning ? 45_000 : 3 * 60_000;
  const fresh = scan.quotes.size > 0 && age < ttl;
  if (fresh || scan.running) return;
  scan.running = true;
  scan.startedAt = Date.now();
  scan.finishedAt = null;
  scan.total = rows.length;
  scan.done = 0;
  scan.failed = 0;
  scan.warning = null;
  scan.quotes = new Map();
  scanTask = (async () => {
    const size = 16;
    try {
      for (let i = 0; i < rows.length; i += size) {
        const part = rows.slice(i, i + size);
        try {
          await quoteRows(part);
        } catch (err) {
          scan.warning = err instanceof Error ? err.message : "Market data unavailable / delayed.";
          scan.failed += rows.length - scan.done;
          break;
        }
        if (i + size < rows.length) await new Promise((r) => setTimeout(r, 80));
      }
    } finally {
      scan.running = false;
      scan.finishedAt = Date.now();
      scanTask = null;
    }
  })();
  void scanTask;
}

async function quoteRows(part: { id: string; yahooSymbol: string }[]): Promise<void> {
  try {
    const map = await sparkQuotes(part.map((p) => p.yahooSymbol));
    for (const row of part) {
      const q = map.get(row.yahooSymbol);
      if (q && q.price > 0) scan.quotes.set(row.id, { ...q, id: row.id });
      else scan.failed += 1;
      scan.done += 1;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (part.length > 4 && message.includes("400")) {
      const mid = Math.ceil(part.length / 2);
      await quoteRows(part.slice(0, mid));
      await quoteRows(part.slice(mid));
      return;
    }
    throw err;
  }
}

export async function quotesForIds(
  rows: { id: string; yahooSymbol: string }[],
): Promise<{ quotes: Quote[]; missing: string[]; warning: string | null }> {
  try {
    const map = await sparkQuotes(rows.map((r) => r.yahooSymbol));
    const quotes: Quote[] = [];
    const missing: string[] = [];
    for (const row of rows) {
      const q = map.get(row.yahooSymbol);
      if (!q) missing.push(row.id);
      else quotes.push({ ...q, id: row.id });
    }
    return {
      quotes,
      missing,
      warning: missing.length === rows.length && rows.length > 0 ? "Market data unavailable / delayed." : null,
    };
  } catch (err) {
    return {
      quotes: [],
      missing: rows.map((r) => r.id),
      warning: err instanceof Error ? err.message : "Market data unavailable / delayed.",
    };
  }
}
