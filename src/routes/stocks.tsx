import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { browseListings, getQuotes, getUniverse } from "@/lib/market/api";
import { inr, pct, signedClass } from "@/lib/format";

export const Route = createFileRoute("/stocks")({
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s.q === "string" ? s.q : "",
    ex: s.ex === "NSE" || s.ex === "BSE" ? s.ex : "",
  }),
  component: Stocks,
});

function Stocks() {
  const search = Route.useSearch();
  const [q, setQ] = useState(search.q);
  const [ex, setEx] = useState(search.ex);
  const [sector, setSector] = useState("");
  const [page, setPage] = useState(0);
  const limit = 40;
  const uni = useQuery({ queryKey: ["universe"], queryFn: () => getUniverse() });
  const list = useQuery({
    queryKey: ["browse", q, ex, sector, page],
    queryFn: () => browseListings({ data: { q, exchange: ex, sector, offset: page * limit, limit } }),
  });
  const ids = (list.data?.rows ?? []).map((r) => r.id);
  const quotes = useQuery({
    queryKey: ["page-quotes", ids.join(",")],
    queryFn: () => getQuotes({ data: { ids } }),
    enabled: ids.length > 0,
  });
  const byId = new Map((quotes.data?.quotes ?? []).map((x) => [x.id, x]));
  const pages = Math.ceil((list.data?.total ?? 0) / limit);
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">All stocks</h1>
        <p className="text-sm text-muted">
          Full EQ master{uni.data ? `: ${uni.data.total.toLocaleString("en-IN")} names` : ""}. Prices load for the visible page only. A blank price means the provider returned nothing.
        </p>
      </header>
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Filter name, symbol, ISIN, BSE code" className="h-11 min-w-0 flex-1 rounded-sm border border-border bg-surface px-2 text-sm" />
        <select value={ex} onChange={(e) => { setEx(e.target.value as "" | "NSE" | "BSE"); setPage(0); }} className="h-11 rounded-sm border border-border bg-surface px-2">
          <option value="">Both</option>
          <option value="NSE">NSE</option>
          <option value="BSE">BSE</option>
        </select>
        <select value={sector} onChange={(e) => { setSector(e.target.value); setPage(0); }} className="h-11 rounded-sm border border-border bg-surface px-2">
          <option value="">Any tagged sector</option>
          {(uni.data?.sectors ?? []).map((s) => <option key={s.sector} value={s.sector}>{s.sector} ({s.count})</option>)}
        </select>
      </div>
      <p className="text-xs text-muted">{uni.data?.sectorNote} {list.data ? `${list.data.total.toLocaleString("en-IN")} match this filter.` : ""}</p>
      {quotes.data?.warning && <p className="text-sm text-down">{quotes.data.warning}</p>}
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-surface-2 text-[11px] uppercase text-muted">
            <tr>{["Name", "Symbol", "Code", "ISIN", "Sector", "Price", "%"].map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {(list.data?.rows ?? []).map((r) => {
              const quote = byId.get(r.id);
              return (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-2 py-2">
                    <Link to="/stock/$exchange/$symbol" params={{ exchange: r.exchange, symbol: r.symbol }} className="hover:text-brass">{r.companyName}</Link>
                  </td>
                  <td className="px-2 py-2">{r.exchange}:{r.symbol}</td>
                  <td className="tabular px-2 py-2">{r.securityCode}</td>
                  <td className="px-2 py-2 text-xs">{r.isin || "—"}</td>
                  <td className="px-2 py-2 text-xs">{r.sector || "—"}</td>
                  <td className="tabular px-2 py-2">{quote ? inr(quote.price) : quotes.isFetching ? "…" : "—"}</td>
                  <td className={`tabular px-2 py-2 ${signedClass(quote?.changePct)}`}>{quote ? pct(quote.changePct) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 text-sm">
        <button disabled={page <= 0} className="min-h-10 rounded-sm border border-border px-3 disabled:opacity-40" onClick={() => setPage((p) => p - 1)}>Previous</button>
        <span className="text-muted">Page {page + 1}{pages ? ` / ${pages}` : ""}</span>
        <button disabled={pages !== 0 && page + 1 >= pages} className="min-h-10 rounded-sm border border-border px-3 disabled:opacity-40" onClick={() => setPage((p) => p + 1)}>Next</button>
      </div>
    </div>
  );
}
