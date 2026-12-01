import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { getBoard, getHeadlines, getUniverse } from "@/lib/market/api";
import { inr, pct, signedClass } from "@/lib/format";
import { useDesk } from "@/lib/desk-store";

export const Route = createFileRoute("/")({ component: Home });

const CATS = [
  ["gainers", "Top gainers"],
  ["losers", "Top losers"],
  ["active", "Most active"],
  ["high-volume", "High volume"],
  ["low-volume", "Low volume"],
  ["near-high", "52w high"],
  ["near-low", "52w low"],
  ["breakout", "Breakout watch"],
  ["breakdown", "Breakdown watch"],
  ["momentum", "Momentum"],
  ["high-vol", "Wide day range"],
  ["low-vol", "Tight day range"],
  ["low-price", "Low-priced"],
] as const;

function Home() {
  const board = useQuery({
    queryKey: ["board"],
    queryFn: () => getBoard(),
    refetchInterval: (q) => (q.state.data?.running ? 1600 : 60_000),
  });
  const uni = useQuery({ queryKey: ["universe"], queryFn: () => getUniverse() });
  const news = useQuery({
    queryKey: ["news", "market"],
    queryFn: () => getHeadlines({ data: { query: "NSE Nifty Sensex India stock market" } }),
  });
  const watch = useDesk((s) => s.watchlists[0]?.items ?? []);
  const b = board.data;
  return (
    <div className="space-y-5">
      <section>
        <p className="text-[11px] uppercase tracking-[0.18em] text-brass">Indian equity desk</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">mRuTrade</h1>
        <p className="max-w-xl text-sm text-muted">Search the NSE and BSE equity master, read delayed structure, test a rule, and paper-trade the setup. Nothing here is a guaranteed move.</p>
        {uni.data && (
          <p className="mt-2 text-xs text-muted">
            Master {uni.data.total.toLocaleString("en-IN")} listings · NSE {uni.data.nse.toLocaleString("en-IN")} · BSE {uni.data.bse.toLocaleString("en-IN")} · official NSE with ISIN {uni.data.officialNse.toLocaleString("en-IN")}. As of {uni.data.asOf}.
          </p>
        )}
      </section>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {(b?.indices ?? Array.from({ length: 4 })).map((item, i) =>
          item && "name" in item ? (
            <div key={item.yahoo} className="rounded-md border border-border bg-surface px-3 py-2">
              <p className="text-[11px] text-muted">{item.name}</p>
              <p className="tabular text-lg">{item.quote ? inr(item.quote.price) : "—"}</p>
              <p className={`tabular text-xs ${signedClass(item.quote?.changePct)}`}>{item.quote ? pct(item.quote.changePct) : "Unavailable"}</p>
              <p className="text-[10px] text-muted">H {inr(item.quote?.dayHigh)} · L {inr(item.quote?.dayLow)}</p>
            </div>
          ) : (
            <div key={i} className="h-20 animate-pulse rounded-md bg-surface-2" />
          ),
        )}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        <Link to="/stocks" search={{ q: "", ex: "" }} className="shrink-0 rounded-sm border border-brass px-2 py-1 text-xs text-brass">All stocks</Link>
        {CATS.map(([id, label]) => (
          <Link key={id} to="/markets" search={{ cat: id }} className="shrink-0 rounded-sm border border-border px-2 py-1 text-xs">{label}</Link>
        ))}
        <Link to="/stocks" search={{ q: "", ex: "NSE" }} className="shrink-0 rounded-sm border border-border px-2 py-1 text-xs">NSE</Link>
        <Link to="/stocks" search={{ q: "", ex: "BSE" }} className="shrink-0 rounded-sm border border-border px-2 py-1 text-xs">BSE</Link>
      </div>
      {b?.running && (
        <p className="text-xs text-muted">Quoting the official NSE list {b.scanned.toLocaleString("en-IN")} / {b.total.toLocaleString("en-IN")}. Ranks update as quotes arrive. Unquoted names stay blank.</p>
      )}
      {b?.warning && <p className="text-sm text-down">{b.warning}</p>}
      <p className="text-[11px] text-muted">{b?.universeLabel}</p>
      <div className="grid gap-3 lg:grid-cols-3">
        <Board title="Top gainers" rows={b?.gainers} />
        <Board title="Top losers" rows={b?.losers} />
        <Board title="Most active" rows={b?.active} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-md border border-border bg-surface p-3">
          <h2 className="text-sm font-semibold">Watchlist</h2>
          {watch.length === 0 ? <p className="mt-2 text-sm text-muted">Empty. Search a symbol and add it from the stock page, or open the watchlist.</p> : <p className="mt-2 text-sm">{watch.length} names. <Link to="/watchlist" className="text-brass">Open</Link></p>}
        </section>
        <section className="rounded-md border border-border bg-surface p-3">
          <h2 className="text-sm font-semibold">Market headlines</h2>
          <ul className="mt-2 space-y-2">
            {(news.data?.items ?? []).slice(0, 5).map((n) => (
              <li key={n.url} className="text-sm">
                <a className="hover:text-brass" href={n.url} target="_blank" rel="noreferrer">{n.title}</a>
                <span className="block text-[11px] text-muted">{n.source}</span>
              </li>
            ))}
          </ul>
          {news.data?.warning && <p className="text-xs text-muted">{news.data.warning}</p>}
        </section>
      </div>
    </div>
  );
}

function Board({ title, rows }: { title: string; rows?: { id: string; symbol: string; exchange: string; name: string; quote: { price: number; changePct: number | null } }[] }) {
  return (
    <section className="rounded-md border border-border bg-surface">
      <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">{title}</h2>
      <ul>
        {(rows ?? []).map((r) => (
          <li key={r.id} className="border-b border-border/70 last:border-0">
            <Link to="/stock/$exchange/$symbol" params={{ exchange: r.exchange, symbol: r.symbol }} className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-2">
              <span className="min-w-0">
                <span className="block truncate text-sm">{r.symbol}</span>
                <span className="block truncate text-[11px] text-muted">{r.name}</span>
              </span>
              <span className="text-right">
                <span className="tabular block text-sm">{inr(r.quote.price)}</span>
                <span className={`tabular text-[11px] ${signedClass(r.quote.changePct)}`}>{pct(r.quote.changePct)}</span>
              </span>
            </Link>
          </li>
        ))}
        {!rows?.length && <li className="px-3 py-4 text-sm text-muted">Waiting for delayed quotes.</li>}
      </ul>
    </section>
  );
}
