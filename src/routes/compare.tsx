import { useQueries } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { getStockBundle } from "@/lib/market/api";
import { windowStats } from "@/lib/market/scenarios";
import { readTrend } from "@/lib/market/trend";
import { inr, pct } from "@/lib/format";

export const Route = createFileRoute("/compare")({ component: ComparePage });

function ComparePage() {
  const [text, setText] = useState("NSE:RELIANCE, NSE:TCS, NSE:INFY, NSE:HDFCBANK");
  const [ids, setIds] = useState<string[]>(["NSE:RELIANCE", "NSE:TCS", "NSE:INFY", "NSE:HDFCBANK"]);
  const queries = useQueries({
    queries: ids.slice(0, 4).map((id) => {
      const [exchange, symbol] = id.split(":");
      return {
        queryKey: ["cmp", id],
        queryFn: () => getStockBundle({ data: { exchange: exchange ?? "NSE", symbol: symbol ?? "", interval: "1d", range: "5y" } }),
      };
    }),
  });
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Compare</h1>
        <p className="text-sm text-muted">Up to four listings. Returns and trend use delayed daily bars. Valuation ratios are omitted when the feed does not provide them.</p>
      </header>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setIds(text.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 4)); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} className="h-11 flex-1 rounded-sm border border-border bg-surface px-2 text-sm" />
        <button className="h-11 rounded-sm bg-brass px-3 text-sm text-brass-ink">Compare</button>
      </form>
      <div className="grid gap-3 lg:grid-cols-2">
        {queries.map((q, i) => {
          const listing = q.data?.listing;
          const bars = q.data?.history?.bars ?? [];
          const y1 = bars.length ? windowStats(bars, 1, "1Y") : null;
          const trend = bars.length > 50 ? readTrend(bars) : null;
          return (
            <article key={ids[i]} className="rounded-md border border-border bg-surface p-3 text-sm">
              {q.isLoading && <p className="text-muted">Loading…</p>}
              {!listing && !q.isLoading && <p className="text-muted">{q.data?.warning || `${ids[i]} not found or quote unavailable.`}</p>}
              {listing && (
                <>
                  <Link to="/stock/$exchange/$symbol" params={{ exchange: listing.exchange, symbol: listing.symbol }} className="font-semibold hover:text-brass">{listing.companyName}</Link>
                  <p className="text-xs text-muted">{listing.exchange}:{listing.symbol} {listing.sector || "sector untagged"}</p>
                  <p className="tabular mt-2">Last {q.data?.quote ? inr(q.data.quote.price) : inr(bars.at(-1)?.close)}</p>
                  <p className="tabular">1Y {pct(y1?.absolutePct ?? null)} · CAGR {pct(y1?.cagr ?? null)}</p>
                  <p className="tabular">Max DD {pct(y1?.maxDrawdownPct ?? null)} · Vol {pct(y1?.volPct ?? null)}</p>
                  <p>Trend: {trend?.label ?? "—"}</p>
                  <p className="text-xs text-muted">P/E, ROE, ROCE, debt: unavailable on this feed.</p>
                </>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
