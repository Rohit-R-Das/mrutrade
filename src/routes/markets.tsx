import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { getRanked } from "@/lib/market/api";
import { inr, pct, signedClass } from "@/lib/format";

const CATS = [
  ["gainers", "Top gainers"],
  ["losers", "Top losers"],
  ["active", "Most active"],
  ["high-volume", "High volume"],
  ["low-volume", "Low volume"],
  ["near-high", "52w high"],
  ["near-low", "52w low"],
  ["breakout", "Near 52w high"],
  ["breakdown", "Near 52w low"],
  ["momentum", "Up 2%+"],
  ["high-vol", "Wide day range"],
  ["low-vol", "Tight day range"],
  ["low-price", "Low-priced"],
] as const;

export const Route = createFileRoute("/markets")({
  validateSearch: (s: Record<string, unknown>) => ({
    cat: typeof s.cat === "string" ? s.cat : "gainers",
  }),
  component: Markets,
});

function Markets() {
  const { cat } = Route.useSearch();
  const [cut, setCut] = useState(50);
  const q = useQuery({
    queryKey: ["ranked", cat, cut],
    queryFn: () => getRanked({ data: { cat, maxPrice: cat === "low-price" ? cut : undefined, limit: 50 } }),
    refetchInterval: (query) => (query.state.data?.running ? 1800 : false),
  });
  const data = q.data;
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Markets</h1>
        <p className="text-sm text-muted">Categories are rules on delayed quotes from the official NSE equity list. They are not tips.</p>
      </header>
      <div className="flex gap-1 overflow-x-auto">
        {CATS.map(([id, label]) => (
          <Link key={id} to="/markets" search={{ cat: id }} className={`shrink-0 rounded-sm border px-2 py-1 text-xs ${cat === id ? "border-brass text-brass" : "border-border"}`}>{label}</Link>
        ))}
      </div>
      {cat === "low-price" && (
        <div className="rounded-md border border-border bg-surface p-3 text-sm">
          <p className="font-medium">Low-priced stocks</p>
          <p className="mt-1 text-muted">A low price is not the same thing as a penny stock. Filter is price below the level you pick. Risks: thin liquidity, wide spreads, sharp circuits, volatility, and manipulation. Volume on this row is today's delayed volume, not a liquidity guarantee.</p>
          <div className="mt-2 flex gap-2">
            {[50, 20, 10].map((n) => (
              <button key={n} onClick={() => setCut(n)} className={`min-h-10 rounded-sm border px-3 text-sm ${cut === n ? "border-brass text-brass" : "border-border"}`}>Below ₹{n}</button>
            ))}
          </div>
        </div>
      )}
      <Rule cat={cat} />
      {data?.running && <p className="text-xs text-muted">Scan {data.scanned}/{data.scanTotal}. Showing names already quoted.</p>}
      {data?.warning && <p className="text-sm text-down">{data.warning}</p>}
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-surface-2 text-[11px] uppercase text-muted">
            <tr>
              {["#", "Stock", "Price", "Change", "%", "Volume", "Sector", "Exch"].map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {(data?.rows ?? []).map((r, i) => (
              <tr key={r.id} className="border-t border-border">
                <td className="px-2 py-2 text-muted">{i + 1}</td>
                <td className="px-2 py-2">
                  <Link to="/stock/$exchange/$symbol" params={{ exchange: r.exchange, symbol: r.symbol }} className="font-medium hover:text-brass">{r.symbol}</Link>
                  <span className="block text-[11px] text-muted">{r.name}</span>
                </td>
                <td className="tabular px-2 py-2">{inr(r.quote.price)}</td>
                <td className={`tabular px-2 py-2 ${signedClass(r.quote.change)}`}>{inr(r.quote.change)}</td>
                <td className={`tabular px-2 py-2 ${signedClass(r.quote.changePct)}`}>{pct(r.quote.changePct)}</td>
                <td className="tabular px-2 py-2">{r.quote.volume != null ? new Intl.NumberFormat("en-IN", { notation: "compact" }).format(r.quote.volume) : "—"}</td>
                <td className="px-2 py-2 text-xs">{r.sector || "—"}</td>
                <td className="px-2 py-2 text-xs">{r.exchange}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">Large, mid and small cap buckets need market cap, which this feed does not send. Dividend yield is also unavailable. Those categories are omitted rather than guessed. Relative volume needs a history pass — use the screener.</p>
    </div>
  );
}

function Rule({ cat }: { cat: string }) {
  const text: Record<string, string> = {
    gainers: "Sorted by delayed percent change, highest first.",
    losers: "Sorted by delayed percent change, lowest first.",
    active: "Sorted by today's delayed volume.",
    "high-volume": "Same volume sort as most active.",
    "low-volume": "Lowest delayed volume among quoted names. Thin names can be dangerous.",
    "near-high": "Last price within about 1.5% of the provider 52-week high.",
    "near-low": "Last price within about 2% of the provider 52-week low.",
    breakout: "Near 52-week high is only a watch proxy. A breakout on the stock page also wants a close through a zone and volume.",
    breakdown: "Near 52-week low. Not a short instruction.",
    momentum: "Delayed change of at least 2% on the session.",
    "high-vol": "Day range (high−low) / price of at least 3%. This is today's range, not historical volatility.",
    "low-vol": "Day range under 1.2%.",
    "low-price": "Price below the threshold you selected.",
  };
  return <p className="text-xs text-muted">{text[cat] ?? text.gainers}</p>;
}
