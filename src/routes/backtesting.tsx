import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { getStockBundle } from "@/lib/market/api";
import { runBacktest } from "@/lib/market/backtest";
import { BACKTEST_STRATEGIES } from "@/lib/market/setups";
import { useDesk } from "@/lib/desk-store";
import { inr, num, pct } from "@/lib/format";
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from "recharts";

export const Route = createFileRoute("/backtesting")({ component: BacktestPage });

function BacktestPage() {
  const prefs = useDesk((s) => s.prefs);
  const [exchange, setExchange] = useState("NSE");
  const [symbol, setSymbol] = useState("RELIANCE");
  const [strategy, setStrategy] = useState<string>(BACKTEST_STRATEGIES[0].id);
  const [capital, setCapital] = useState(prefs.capital);
  const [risk, setRisk] = useState(prefs.riskPct);
  const [slip, setSlip] = useState(prefs.slippageBps);
  const [out, setOut] = useState<ReturnType<typeof runBacktest> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hist = useQuery({
    queryKey: ["bt", exchange, symbol],
    queryFn: () => getStockBundle({ data: { exchange, symbol: symbol.trim().toUpperCase(), interval: "1d", range: "10y" } }),
    enabled: false,
  });

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Backtesting</h1>
        <p className="max-w-2xl text-sm text-muted">Daily bars only. The signal function sees a prefix of history. The order fills on the next bar's open. Same-bar stop and target resolve as a stop. Sharpe uses a 0% risk-free rate, which is an assumption.</p>
      </header>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        <label className="text-xs text-muted">Exchange
          <select className="mt-1 h-10 w-full rounded-sm border border-border bg-surface px-2 text-sm" value={exchange} onChange={(e) => setExchange(e.target.value)}><option>NSE</option><option>BSE</option></select>
        </label>
        <label className="text-xs text-muted">Symbol
          <input className="mt-1 h-10 w-full rounded-sm border border-border bg-surface px-2 text-sm uppercase" value={symbol} onChange={(e) => setSymbol(e.target.value)} />
        </label>
        <label className="text-xs text-muted">Strategy
          <select className="mt-1 h-10 w-full rounded-sm border border-border bg-surface px-2 text-sm" value={strategy} onChange={(e) => setStrategy(e.target.value)}>
            {BACKTEST_STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <Num label="Capital" v={capital} set={setCapital} />
        <Num label="Risk %" v={risk} set={setRisk} />
        <Num label="Slippage bps" v={slip} set={setSlip} />
      </div>
      <button
        className="min-h-11 rounded-sm bg-brass px-3 text-sm text-brass-ink disabled:opacity-50"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setErr(null);
          void hist.refetch().then((res) => {
            const bars = res.data?.history?.bars ?? [];
            if (!bars.length) {
              setErr(res.data?.warning || "Market data unavailable / delayed.");
              setOut(null);
            } else {
              setOut(runBacktest(bars, { strategy, capital, riskPct: risk, charges: { ...prefs, slippageBps: slip }, allowShort: false }));
            }
          }).finally(() => setBusy(false));
        }}
      >
        {busy ? "Running…" : "Run backtest"}
      </button>
      {err && <p className="text-sm text-down">{err}</p>}
      {out && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Stat k="Trades" v={String(out.stats.total)} />
            <Stat k="Wins" v={String(out.stats.wins)} />
            <Stat k="Losses" v={String(out.stats.losses)} />
            <Stat k="Win rate" v={pct(out.stats.winRate)} />
            <Stat k="Net" v={inr(out.stats.net)} />
            <Stat k="Profit factor" v={num(out.stats.profitFactor, 2)} />
            <Stat k="Max DD" v={pct(out.stats.maxDrawdownPct)} />
            <Stat k="CAGR" v={pct(out.stats.cagr)} />
            <Stat k="Sharpe" v={num(out.stats.sharpe, 2)} />
            <Stat k="Avg trade" v={inr(out.stats.avgTrade)} />
            <Stat k="Avg hold bars" v={num(out.stats.avgHoldBars, 1)} />
            <Stat k="Best / worst" v={`${inr(out.stats.best)} / ${inr(out.stats.worst)}`} />
          </div>
          <div className="h-48 rounded-md border border-border bg-surface p-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={out.equity.filter((_, i) => i % Math.ceil(out.equity.length / 200) === 0)}>
                <YAxis hide domain={["dataMin", "dataMax"]} />
                <Tooltip formatter={(v: number) => inr(Number(v))} />
                <Line dataKey="equity" dot={false} stroke="var(--mr-brass)" strokeWidth={1.6} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="h-32 rounded-md border border-border bg-surface p-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={out.drawdown.filter((_, i) => i % Math.ceil(out.drawdown.length / 200) === 0)}>
                <YAxis hide domain={["dataMin", 0]} />
                <Tooltip formatter={(v: number) => `${Number(v).toFixed(2)}%`} />
                <Line dataKey="dd" dot={false} stroke="var(--mr-down)" strokeWidth={1.4} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ul className="list-disc pl-4 text-xs text-muted">{out.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Num({ label, v, set }: { label: string; v: number; set: (n: number) => void }) {
  return (
    <label className="text-xs text-muted">{label}
      <input className="mt-1 h-10 w-full rounded-sm border border-border bg-surface px-2 text-sm" value={v} onChange={(e) => set(Number(e.target.value))} />
    </label>
  );
}
function Stat({ k, v }: { k: string; v: string }) {
  return <div className="rounded-md border border-border bg-surface px-3 py-2"><p className="text-[11px] text-muted">{k}</p><p className="tabular">{v}</p></div>;
}
