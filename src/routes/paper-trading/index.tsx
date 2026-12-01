import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { getQuotes, getStockBundle } from "@/lib/market/api";
import { estimateCharges } from "@/lib/market/charges";
import { useDesk, type SavedSignal } from "@/lib/desk-store";
import { inr, pct, signedClass } from "@/lib/format";
import { STYLE_LABEL } from "@/lib/market/types";

export const Route = createFileRoute("/paper-trading/")({ component: PaperHome });

function PaperHome() {
  const portfolios = useDesk((s) => s.portfolios);
  const trades = useDesk((s) => s.trades);
  const signals = useDesk((s) => s.signals);
  const prefs = useDesk((s) => s.prefs);
  const closeTrade = useDesk((s) => s.closeTrade);
  const resolveSignal = useDesk((s) => s.resolveSignal);
  const open = trades.filter((t) => t.status === "open");
  const closed = trades.filter((t) => t.status === "closed");
  const ids = [...new Set(open.map((t) => t.listingId))];
  const quotes = useQuery({
    queryKey: ["paper-quotes", ids.join(",")],
    queryFn: () => getQuotes({ data: { ids } }),
    enabled: ids.length > 0,
    refetchInterval: 45_000,
  });
  const byId = new Map((quotes.data?.quotes ?? []).map((q) => [q.id, q]));

  const realized = closed.reduce((s, t) => {
    const exit = t.exit ?? t.entry;
    const gross = t.side === "long" ? (exit - t.entry) * t.qty : (t.entry - exit) * t.qty;
    return s + gross - t.charges;
  }, 0);
  const wins = closed.filter((t) => {
    const exit = t.exit ?? t.entry;
    const gross = t.side === "long" ? (exit - t.entry) * t.qty : (t.entry - exit) * t.qty;
    return gross - t.charges > 0;
  });

  async function checkSignals() {
    for (const sig of signals.filter((s) => s.status === "open" && s.side !== "watch")) {
      const bundle = await getStockBundle({
        data: { exchange: sig.exchange, symbol: sig.symbol, interval: "1d", range: "6mo" },
      });
      const bars = (bundle.history?.bars ?? []).filter((b) => b.time * 1000 >= sig.createdAt);
      let status: SavedSignal["status"] = "open";
      let note = "Still open on the bars available after the signal.";
      const target = sig.targets[0];
      for (const bar of bars) {
        if (sig.side === "long") {
          if (bar.low <= sig.stop) {
            status = "stop";
            note = "A later daily bar traded through the stop. Stop is assumed if stop and target share a bar.";
            break;
          }
          if (target && bar.high >= target) {
            status = "target";
            note = "A later daily bar traded through target 1.";
            break;
          }
        } else {
          if (bar.high >= sig.stop) {
            status = "stop";
            note = "A later bar traded through the short stop.";
            break;
          }
          if (target && bar.low <= target) {
            status = "target";
            note = "A later bar reached the short target.";
            break;
          }
        }
      }
      if (status === "open" && bars.length >= 20) {
        status = "expired";
        note = "20 daily bars passed without stop or target.";
      }
      if (status !== "open") resolveSignal(sig.id, status, note);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Paper trading</h1>
          <p className="max-w-xl text-sm text-muted">Simulated cash books. Fills use your price plus the charge assumptions in Settings. Not a broker.</p>
        </div>
        <Link to="/paper-trading/portfolio" className="text-sm text-brass">Portfolio books</Link>
      </header>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat k="Open" v={String(open.length)} />
        <Stat k="Closed" v={String(closed.length)} />
        <Stat k="Wins / losses" v={`${wins.length} / ${closed.length - wins.length}`} />
        <Stat k="Realized P&L" v={inr(realized)} />
      </div>
      <section className="rounded-md border border-border bg-surface">
        <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">Open paper trades</h2>
        {open.length === 0 && <p className="px-3 py-4 text-sm text-muted">None yet. Build a plan on a stock page and choose Paper trade.</p>}
        {open.map((t) => {
          const q = byId.get(t.listingId);
          const mark = q?.price;
          const unreal = mark == null ? null : t.side === "long" ? (mark - t.entry) * t.qty : (t.entry - mark) * t.qty;
          return (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2 text-sm">
              <div>
                <Link to="/stock/$exchange/$symbol" params={{ exchange: t.exchange, symbol: t.symbol }} className="font-medium hover:text-brass">{t.symbol}</Link>
                <span className="text-muted"> · {t.side} {t.qty} @ {inr(t.entry)}</span>
                <p className="text-[11px] text-muted">Stop {inr(t.stop)} · Target {inr(t.target)} · {t.strategy}</p>
              </div>
              <div className="text-right">
                <p className={`tabular ${signedClass(unreal)}`}>{unreal == null ? "Mark unavailable" : inr(unreal)}</p>
                <button
                  className="mt-1 min-h-9 rounded-sm border border-border px-2 text-xs"
                  onClick={() => {
                    const exit = mark ?? t.entry;
                    const extra = estimateCharges(t.qty, t.entry, exit, prefs).total / 2;
                    closeTrade(t.id, exit, mark ? "Marked at delayed quote" : "Closed without a fresh quote", extra);
                  }}
                >
                  Close at last quote
                </button>
              </div>
            </div>
          );
        })}
      </section>
      <section className="rounded-md border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Signals vs later prices</h2>
          <button className="min-h-9 rounded-sm border border-border px-2 text-xs" onClick={() => void checkSignals()}>Check saved signals</button>
        </div>
        <p className="mt-1 text-xs text-muted">A signal is stored when you save it, before the outcome. Checking uses only daily bars timestamped after that save. It does not rewrite the original levels.</p>
        <ul className="mt-2 space-y-2 text-sm">
          {signals.length === 0 && <li className="text-muted">No saved signals.</li>}
          {signals.map((s) => (
            <li key={s.id} className="border-t border-border pt-2">
              {s.symbol} · {s.strategy} · score {s.score}/{s.scoreMax} · {s.status}
              <span className="block text-[11px] text-muted">{s.resolutionNote || `Saved ${new Date(s.createdAt).toLocaleString("en-IN")}`}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {portfolios.map((p) => (
          <div key={p.id} className="rounded-md border border-border bg-surface p-3 text-sm">
            <p className="font-medium">{p.name}</p>
            <p className="text-xs text-muted">{STYLE_LABEL[p.style]}</p>
            <p className="tabular mt-1">Cash {inr(p.cash, 0)}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2">
      <p className="text-[11px] text-muted">{k}</p>
      <p className="tabular text-lg">{v}</p>
    </div>
  );
}
