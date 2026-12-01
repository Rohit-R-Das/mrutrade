import { createServerFn } from "@tanstack/react-start";
import type { Listing, Quote } from "./types";

const PROVIDER_NOTE =
  "Delayed prototype quotes via Yahoo Finance. This is not an NSE or BSE licensed feed, not real-time, and not for order routing. Missing prices are left blank.";

function providerInfo() {
  return {
    active: "Yahoo Finance delayed (fallback)",
    primary: "Licensed NSE/BSE feed — not configured",
    latency: "delayed" as const,
    note: PROVIDER_NOTE,
    licensedNse: false as const,
    licensedBse: false as const,
  };
}

export const getUniverse = createServerFn({ method: "GET" }).handler(async () => {
  const { universeMeta, sectorsInMaster } = await import("./instruments.server");
  return { ...universeMeta(), sectors: sectorsInMaster(), provider: providerInfo() };
});

export const searchSymbols = createServerFn({ method: "POST" })
  .validator((input: { q: string }) => {
    const q = String(input?.q ?? "").slice(0, 64);
    return { q };
  })
  .handler(async ({ data }) => {
    const { searchListings } = await import("./instruments.server");
    const { quotesForIds } = await import("./yahoo.server");
    const rows = searchListings(data.q, 8);
    let quotes: Quote[] = [];
    let warning: string | null = null;
    if (rows.length) {
      const pack = await quotesForIds(rows.map((r) => ({ id: r.id, yahooSymbol: r.yahooSymbol })));
      quotes = pack.quotes;
      warning = pack.warning;
    }
    return { rows, quotes, warning, provider: providerInfo() };
  });

export const browseListings = createServerFn({ method: "POST" })
  .validator((input: { q?: string; exchange?: string; sector?: string; offset?: number; limit?: number }) => ({
    q: String(input?.q ?? "").slice(0, 64),
    exchange: String(input?.exchange ?? ""),
    sector: String(input?.sector ?? ""),
    offset: Math.max(0, Number(input?.offset) || 0),
    limit: Math.min(80, Math.max(10, Number(input?.limit) || 40)),
  }))
  .handler(async ({ data }) => {
    const { listListings } = await import("./instruments.server");
    const page = listListings(data);
    return page;
  });

export const getQuotes = createServerFn({ method: "POST" })
  .validator((input: { ids: string[] }) => {
    const ids = Array.isArray(input?.ids) ? input.ids.map(String).slice(0, 60) : [];
    return { ids };
  })
  .handler(async ({ data }) => {
    const { getListing } = await import("./instruments.server");
    const { quotesForIds } = await import("./yahoo.server");
    const rows = data.ids.map((id) => getListing(id)).filter((l): l is Listing => !!l);
    const pack = await quotesForIds(rows.map((r) => ({ id: r.id, yahooSymbol: r.yahooSymbol })));
    return { ...pack, provider: providerInfo() };
  });

export const getStockBundle = createServerFn({ method: "POST" })
  .validator((input: { exchange: string; symbol: string; interval: string; range: string }) => ({
    exchange: String(input.exchange || "").toUpperCase(),
    symbol: String(input.symbol || "").slice(0, 32),
    interval: String(input.interval || "1d"),
    range: String(input.range || "10y"),
  }))
  .handler(async ({ data }) => {
    const { getListingByParts, relatedByIsin } = await import("./instruments.server");
    const { fetchHistory } = await import("./yahoo.server");
    const listing = getListingByParts(data.exchange, data.symbol);
    if (!listing) return { listing: null as Listing | null, history: null, related: [] as Listing[], provider: providerInfo(), warning: "Instrument is not in the master." };
    const history = await fetchHistory(listing.yahooSymbol, data.interval, data.range);
    return {
      listing,
      related: relatedByIsin(listing),
      history: history
        ? {
            bars: history.bars,
            actions: history.actions,
            adjustedForSplits: true,
            interval: data.interval,
            range: data.range,
            source: "yahoo-delayed" as const,
            warning: null as string | null,
          }
        : null,
      quote: history?.meta ? { ...history.meta, id: listing.id } : null,
      provider: providerInfo(),
      warning: history ? null : "Market data unavailable / delayed.",
    };
  });

export const getBoard = createServerFn({ method: "GET" }).handler(async () => {
  const { officialNseListings, getListing } = await import("./instruments.server");
  const { ensureScan, getScan, quotesForIds } = await import("./yahoo.server");
  const official = officialNseListings();
  ensureScan(official.map((l) => ({ id: l.id, yahooSymbol: l.yahooSymbol })));
  const scan = getScan();
  const indices = [
    { name: "NIFTY 50", yahoo: "^NSEI" },
    { name: "SENSEX", yahoo: "^BSESN" },
    { name: "NIFTY BANK", yahoo: "^NSEBANK" },
    { name: "NIFTY IT", yahoo: "^CNXIT" },
    { name: "NIFTY AUTO", yahoo: "^CNXAUTO" },
    { name: "NIFTY PHARMA", yahoo: "^CNXPHARMA" },
    { name: "NIFTY FMCG", yahoo: "^CNXFMCG" },
    { name: "NIFTY METAL", yahoo: "^CNXMETAL" },
    { name: "NIFTY REALTY", yahoo: "^CNXREALTY" },
    { name: "NIFTY FIN SERVICE", yahoo: "^CNXFIN" },
    { name: "NIFTY MIDCAP 50", yahoo: "^NSEMDCP50" },
    { name: "NIFTY 500", yahoo: "^CRSLDX" },
  ];
  const idx = await quotesForIds(indices.map((i) => ({ id: i.yahoo, yahooSymbol: i.yahoo })));
  const byYahoo = new Map(idx.quotes.map((q) => [q.yahooSymbol, q]));
  const rows = [...scan.quotes.entries()].map(([id, quote]) => {
    const listing = getListing(id);
    return {
      id,
      symbol: listing?.symbol ?? id,
      exchange: listing?.exchange ?? "NSE",
      name: listing?.companyName ?? "",
      sector: listing?.sector ?? "",
      quote,
    };
  });
  const sortNum = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? -Infinity : n);
  const gainers = [...rows].sort((a, b) => sortNum(b.quote.changePct) - sortNum(a.quote.changePct)).slice(0, 12);
  const losers = [...rows].sort((a, b) => sortNum(a.quote.changePct) - sortNum(b.quote.changePct)).slice(0, 12);
  const active = [...rows].sort((a, b) => sortNum(b.quote.volume) - sortNum(a.quote.volume)).slice(0, 12);
  const nearHigh = rows
    .filter((r) => r.quote.fiftyTwoWeekHigh && r.quote.price >= r.quote.fiftyTwoWeekHigh * 0.99)
    .slice(0, 12);
  const nearLow = rows
    .filter((r) => r.quote.fiftyTwoWeekLow && r.quote.price <= r.quote.fiftyTwoWeekLow * 1.01)
    .slice(0, 12);
  const wide = [...rows]
    .map((r) => ({
      ...r,
      rangePct:
        r.quote.dayHigh && r.quote.dayLow && r.quote.price
          ? ((r.quote.dayHigh - r.quote.dayLow) / r.quote.price) * 100
          : null,
    }))
    .filter((r) => r.rangePct != null)
    .sort((a, b) => (b.rangePct ?? 0) - (a.rangePct ?? 0))
    .slice(0, 12);
  return {
    provider: providerInfo(),
    indices: indices.map((i) => ({ ...i, quote: byYahoo.get(i.yahoo) ?? null })),
    indexWarning: idx.warning,
    running: scan.running,
    scanned: scan.done,
    quoted: scan.quotes.size,
    failed: scan.failed,
    total: scan.total || official.length,
    warning: scan.warning,
    universeLabel:
      "Ranks use the official NSE equity list (names with an ISIN in the reference file) that returned a delayed quote. Unquoted names are omitted, never estimated. BSE-only names are browsable under Stocks.",
    gainers,
    losers,
    active,
    nearHigh,
    nearLow,
    wide,
  };
});

export const getRanked = createServerFn({ method: "POST" })
  .validator((input: { cat: string; maxPrice?: number; offset?: number; limit?: number }) => ({
    cat: String(input?.cat ?? "gainers"),
    maxPrice: input?.maxPrice != null ? Number(input.maxPrice) : null,
    offset: Math.max(0, Number(input?.offset) || 0),
    limit: Math.min(100, Math.max(10, Number(input?.limit) || 40)),
  }))
  .handler(async ({ data }) => {
    const { officialNseListings, getListing } = await import("./instruments.server");
    const { ensureScan, getScan } = await import("./yahoo.server");
    const official = officialNseListings();
    ensureScan(official.map((l) => ({ id: l.id, yahooSymbol: l.yahooSymbol })));
    const scan = getScan();
    let rows = [...scan.quotes.entries()].map(([id, quote]) => {
      const listing = getListing(id);
      const rangePct =
        quote.dayHigh && quote.dayLow && quote.price ? ((quote.dayHigh - quote.dayLow) / quote.price) * 100 : null;
      return {
        id,
        symbol: listing?.symbol ?? id,
        exchange: listing?.exchange ?? "NSE",
        name: listing?.companyName ?? "",
        sector: listing?.sector ?? "",
        securityCode: listing?.securityCode ?? "",
        quote,
        rangePct,
      };
    });
    const cat = data.cat;
    if (cat === "low-price" && data.maxPrice && Number.isFinite(data.maxPrice)) {
      rows = rows.filter((r) => r.quote.price < data.maxPrice!);
      rows.sort((a, b) => a.quote.price - b.quote.price);
    } else if (cat === "losers") rows.sort((a, b) => (a.quote.changePct ?? 0) - (b.quote.changePct ?? 0));
    else if (cat === "active" || cat === "high-volume") rows.sort((a, b) => (b.quote.volume ?? 0) - (a.quote.volume ?? 0));
    else if (cat === "low-volume") rows.sort((a, b) => (a.quote.volume ?? 0) - (b.quote.volume ?? 0));
    else if (cat === "near-high" || cat === "breakout") {
      rows = rows.filter((r) => r.quote.fiftyTwoWeekHigh && r.quote.price >= r.quote.fiftyTwoWeekHigh * 0.985);
      rows.sort((a, b) => (b.quote.changePct ?? 0) - (a.quote.changePct ?? 0));
    } else if (cat === "near-low" || cat === "breakdown") {
      rows = rows.filter((r) => r.quote.fiftyTwoWeekLow && r.quote.price <= r.quote.fiftyTwoWeekLow * 1.02);
    } else if (cat === "momentum") {
      rows = rows.filter((r) => (r.quote.changePct ?? 0) >= 2);
      rows.sort((a, b) => (b.quote.changePct ?? 0) - (a.quote.changePct ?? 0));
    } else if (cat === "high-vol") {
      rows = rows.filter((r) => (r.rangePct ?? 0) >= 3);
      rows.sort((a, b) => (b.rangePct ?? 0) - (a.rangePct ?? 0));
    } else if (cat === "low-vol") {
      rows = rows.filter((r) => r.rangePct != null && r.rangePct < 1.2);
      rows.sort((a, b) => (a.rangePct ?? 0) - (b.rangePct ?? 0));
    } else rows.sort((a, b) => (b.quote.changePct ?? 0) - (a.quote.changePct ?? 0));
    const total = rows.length;
    return {
      total,
      rows: rows.slice(data.offset, data.offset + data.limit),
      running: scan.running,
      quoted: scan.quotes.size,
      scanned: scan.done,
      scanTotal: scan.total,
      warning: scan.warning,
      provider: providerInfo(),
    };
  });

export const getHeadlines = createServerFn({ method: "POST" })
  .validator((input: { query: string }) => ({ query: String(input?.query ?? "NSE BSE India stocks").slice(0, 120) }))
  .handler(async ({ data }) => {
    const { fetchHeadlines } = await import("./news.server");
    const pack = await fetchHeadlines(data.query);
    return { ...pack, attribution: "Headlines via Google News RSS. Source and time are shown. Not exchange filings. Rumours are not verified here." };
  });

export const getScanCompact = createServerFn({ method: "GET" }).handler(async () => {
  const { officialNseListings, getListing } = await import("./instruments.server");
  const { ensureScan, getScan } = await import("./yahoo.server");
  const official = officialNseListings();
  ensureScan(official.map((l) => ({ id: l.id, yahooSymbol: l.yahooSymbol })));
  const scan = getScan();
  const rows = [...scan.quotes.entries()].map(([id, quote]) => {
    const listing = getListing(id);
    return {
      id,
      symbol: listing?.symbol ?? id,
      name: listing?.companyName ?? "",
      exchange: listing?.exchange ?? "NSE",
      sector: listing?.sector ?? "",
      price: quote.price,
      change: quote.change,
      changePct: quote.changePct,
      volume: quote.volume,
      dayHigh: quote.dayHigh,
      dayLow: quote.dayLow,
      high52: quote.fiftyTwoWeekHigh,
      low52: quote.fiftyTwoWeekLow,
    };
  });
  return {
    rows,
    running: scan.running,
    quoted: scan.quotes.size,
    scanned: scan.done,
    total: scan.total || official.length,
    failed: scan.failed,
    warning: scan.warning,
    provider: providerInfo(),
  };
});

export const getIndicatorSnapshot = createServerFn({ method: "POST" })
  .validator((input: { ids: string[] }) => ({
    ids: Array.isArray(input?.ids) ? input.ids.map(String).slice(0, 12) : [],
  }))
  .handler(async ({ data }) => {
    const { getListing } = await import("./instruments.server");
    const { fetchHistory } = await import("./yahoo.server");
    const { atr, ema, lastNum, rsi } = await import("./indicators");
    const results: {
      id: string;
      rsi: number | null;
      ema20: number | null;
      ema50: number | null;
      ema200: number | null;
      atr: number | null;
      price: number | null;
      error?: string;
    }[] = [];
    for (const id of data.ids) {
      const listing = getListing(id);
      if (!listing) {
        results.push({ id, rsi: null, ema20: null, ema50: null, ema200: null, atr: null, price: null, error: "unknown" });
        continue;
      }
      const h = await fetchHistory(listing.yahooSymbol, "1d", "1y");
      if (!h) {
        results.push({ id, rsi: null, ema20: null, ema50: null, ema200: null, atr: null, price: null, error: "unavailable" });
        continue;
      }
      const closes = h.bars.map((b) => b.close);
      results.push({
        id,
        rsi: lastNum(rsi(closes, 14)),
        ema20: lastNum(ema(closes, 20)),
        ema50: lastNum(ema(closes, 50)),
        ema200: lastNum(ema(closes, 200)),
        atr: lastNum(atr(h.bars, 14)),
        price: closes.length ? closes[closes.length - 1]! : null,
      });
    }
    return { results, note: "Technicals use split-adjusted daily bars from the delayed feed. Computed only for the symbols you send (max 12), not silently for the whole universe." };
  });

export const askResearch = createServerFn({ method: "POST" })
  .validator((input: { question: string; context: string }) => ({
    question: String(input?.question ?? "").slice(0, 800),
    context: String(input?.context ?? "").slice(0, 6000),
  }))
  .handler(async ({ data }) => {
    if (!data.question.trim()) return { ok: false as const, error: "Ask a question first." };
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false as const, error: "AI is not available in this environment." };
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "grok-4.5",
        max_tokens: 450,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "You are the mRuTrade research assistant for Indian equities. Use only the numeric context provided. Never claim a trade is guaranteed or assign a probability of profit. Say potential, conditional, scenario. If a figure is missing, say it is unavailable. Not investment advice. Keep the answer under 180 words.",
          },
          { role: "user", content: `Context:\n${data.context}\n\nQuestion:\n${data.question}` },
        ],
      }),
    });
    if (!res.ok) return { ok: false as const, error: `AI request failed (${res.status}).` };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content?.trim() ?? "";
    return { ok: true as const, text: text || "No answer returned." };
  });
