import { createFileRoute } from "@tanstack/react-router";
import { useDesk } from "@/lib/desk-store";
import { inr, pct } from "@/lib/format";
import { STYLE_LABEL } from "@/lib/market/types";

export const Route = createFileRoute("/paper-trading/portfolio")({ component: Books });

function Books() {
  const portfolios = useDesk((s) => s.portfolios);
  const trades = useDesk((s) => s.trades);
  const closed = trades.filter((t) => t.status === "closed" && t.exit != null);
  const byStyle = new Map<string, { pnl: number; n: number; wins: number; hold: number }>();
  for (const t of closed) {
    const gross = t.side === "long" ? (t.exit! - t.entry) * t.qty : (t.entry - t.exit!) * t.qty;
    const pnl = gross - t.charges;
    const row = byStyle.get(t.strategy) ?? { pnl: 0, n: 0, wins: 0, hold: 0 };
    row.pnl += pnl;
    row.n += 1;
    if (pnl > 0) row.wins += 1;
    row.hold += t.closedAt && t.openedAt ? (t.closedAt - t.openedAt) / 3600000 : 0;
    byStyle.set(t.strategy, row);
  }
  const grossWin = closed.reduce((s, t) => {
    const gross = t.side === "long" ? (t.exit! - t.entry) * t.qty : (t.entry - t.exit!) * t.qty;
    const pnl = gross - t.charges;
    return pnl > 0 ? s + pnl : s;
  }, 0);
  const grossLoss = Math.abs(closed.reduce((s, t) => {
    const gross = t.side === "long" ? (t.exit! - t.entry) * t.qty : (t.entry - t.exit!) * t.qty;
    const pnl = gross - t.charges;
    return pnl < 0 ? s + pnl : s;
  }, 0));
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Paper books and accuracy</h1>
        <p className="text-sm text-muted">These figures are your simulated trades on this browser, not a backtest and not live brokerage P&L.</p>
      </header>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {portfolios.map((p) => {
          const book = trades.filter((t) => t.portfolioId === p.id && t.status === "closed" && t.exit != null);
          const pnl = book.reduce((s, t) => {
            const gross = t.side === "long" ? (t.exit! - t.entry) * t.qty : (t.entry - t.exit!) * t.qty;
            return s + gross - t.charges;
          }, 0);
          return (
            <article key={p.id} className="rounded-md border border-border bg-surface p-3 text-sm">
              <h2 className="font-medium">{p.name}</h2>
              <p className="text-xs text-muted">{STYLE_LABEL[p.style]}</p>
              <p className="tabular mt-2">Cash {inr(p.cash, 0)}</p>
              <p className="tabular">Started {inr(p.startingCash, 0)}</p>
              <p className="tabular">Closed P&L {inr(pnl)}</p>
              <p className="tabular">Return vs start {pct(((p.cash - p.startingCash) / p.startingCash) * 100)}</p>
            </article>
          );
        })}
      </div>
      <section className="rounded-md border border-border bg-surface p-3 text-sm">
        <h2 className="font-semibold">Closed-trade scoreboard</h2>
        <p className="mt-1">Trades {closed.length}. Win rate {closed.length ? pct((closed.filter((t) => {
          const gross = t.side === "long" ? (t.exit! - t.entry) * t.qty : (t.entry - t.exit!) * t.qty;
          return gross - t.charges > 0;
        }).length / closed.length) * 100) : "—"}.</p>
        <p>Profit factor {grossLoss > 0 ? (grossWin / grossLoss).toFixed(2) : "—"} (gross winners / gross losers after charges).</p>
        <ul className="mt-3 space-y-1">
          {[...byStyle.entries()].map(([name, row]) => (
            <li key={name} className="flex justify-between gap-2 border-t border-border py-1">
              <span>{name}</span>
              <span className="tabular">{row.n} trades · {row.n ? ((row.wins / row.n) * 100).toFixed(0) : 0}% wins · {inr(row.pnl)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
