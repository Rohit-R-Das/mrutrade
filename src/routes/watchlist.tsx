import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { getQuotes } from "@/lib/market/api";
import { useDesk } from "@/lib/desk-store";
import { inr, pct, signedClass } from "@/lib/format";

export const Route = createFileRoute("/watchlist")({ component: WatchPage });

function WatchPage() {
  const list = useDesk((s) => s.watchlists[0]);
  const remove = useDesk((s) => s.removeWatch);
  const add = useDesk((s) => s.addWatch);
  const ids = list?.items ?? [];
  const quotes = useQuery({
    queryKey: ["watch-quotes", ids.join(",")],
    queryFn: () => getQuotes({ data: { ids } }),
    enabled: ids.length > 0,
    refetchInterval: 45_000,
  });
  const byId = new Map((quotes.data?.quotes ?? []).map((q) => [q.id, q]));
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Watchlist</h1>
        <p className="text-sm text-muted">Stored in this browser. Prices are delayed and refresh while the page is open.</p>
      </header>
      <button
        className="min-h-10 rounded-sm border border-border px-3 text-sm"
        onClick={() => {
          ["NSE:RELIANCE", "NSE:TCS", "NSE:HDFCBANK", "NSE:INFY"].forEach((id) => add("main", id));
        }}
      >
        Add Reliance, TCS, HDFC Bank, Infosys
      </button>
      <ul className="divide-y divide-border rounded-md border border-border bg-surface">
        {ids.length === 0 && <li className="px-3 py-4 text-sm text-muted">Empty.</li>}
        {ids.map((id) => {
          const [exchange, symbol] = id.split(":");
          const q = byId.get(id);
          return (
            <li key={id} className="flex items-center justify-between gap-2 px-3 py-2">
              <Link to="/stock/$exchange/$symbol" params={{ exchange: exchange ?? "NSE", symbol: symbol ?? "" }} className="text-sm hover:text-brass">{symbol}</Link>
              <span className="tabular text-sm">{q ? inr(q.price) : quotes.isFetching ? "…" : "—"}</span>
              <span className={`tabular text-xs ${signedClass(q?.changePct)}`}>{q ? pct(q.changePct) : ""}</span>
              <button className="min-h-9 text-xs text-muted" onClick={() => remove("main", id)}>Remove</button>
            </li>
          );
        })}
      </ul>
      {quotes.data?.warning && <p className="text-sm text-down">{quotes.data.warning}</p>}
    </div>
  );
}
