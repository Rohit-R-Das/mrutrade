import type { Bar } from "./types";
import { applySlippage, estimateCharges, positionSize, type ChargeAssumptions } from "./charges";
import { causalSignal } from "./setups";

export type BacktestTrade = {
  entryTime: number;
  exitTime: number;
  side: "long" | "short";
  entry: number;
  exit: number;
  stop: number;
  target: number;
  qty: number;
  pnl: number;
  pnlPct: number;
  reason: "target" | "stop" | "end";
  holdingBars: number;
  mfe: number;
  mae: number;
};

export type BacktestResult = {
  trades: BacktestTrade[];
  equity: { time: number; equity: number }[];
  drawdown: { time: number; dd: number }[];
  stats: {
    total: number;
    wins: number;
    losses: number;
    winRate: number | null;
    profitFactor: number | null;
    net: number;
    avgTrade: number | null;
    avgHoldBars: number | null;
    best: number | null;
    worst: number | null;
    maxDrawdownPct: number | null;
    cagr: number | null;
    sharpe: number | null;
    endingEquity: number;
  };
  notes: string[];
};

export function runBacktest(
  allBars: Bar[],
  opts: {
    strategy: string;
    capital: number;
    riskPct: number;
    charges: ChargeAssumptions;
    from?: number;
    to?: number;
    allowShort: boolean;
  },
): BacktestResult {
  const notes = [
    "Signals use only bars available at that index, including that bar's close.",
    "The fill is the next bar's open, shifted by the configured slippage.",
    "If a bar trades through both stop and target, the stop is assumed to fill first.",
    "No future candles, revisions, or financial statements are read.",
    "Charges use your assumptions, not a live brokerage schedule.",
    "Cash account: position size cannot exceed capital. No leverage.",
  ];
  let bars = allBars;
  if (opts.from) bars = bars.filter((b) => b.time >= opts.from!);
  if (opts.to) bars = bars.filter((b) => b.time <= opts.to!);
  const trades: BacktestTrade[] = [];
  let equity = opts.capital;
  const curve: { time: number; equity: number }[] = [];
  if (bars.length) curve.push({ time: bars[0]!.time, equity });

  let open:
    | {
        side: "long" | "short";
        entry: number;
        stop: number;
        target: number;
        qty: number;
        entryTime: number;
        entryIndex: number;
        mfe: number;
        mae: number;
        entryCharges: number;
      }
    | null = null;

  for (let i = 60; i < bars.length; i++) {
    const bar = bars[i]!;
    if (open) {
      const risk = Math.abs(open.entry - open.stop);
      if (open.side === "long") {
        open.mfe = Math.max(open.mfe, (bar.high - open.entry) * open.qty);
        open.mae = Math.min(open.mae, (bar.low - open.entry) * open.qty);
      } else {
        open.mfe = Math.max(open.mfe, (open.entry - bar.low) * open.qty);
        open.mae = Math.min(open.mae, (open.entry - bar.high) * open.qty);
      }
      const stopHit = open.side === "long" ? bar.low <= open.stop : bar.high >= open.stop;
      const tgtHit = open.side === "long" ? bar.high >= open.target : bar.low <= open.target;
      let reason: BacktestTrade["reason"] | null = null;
      let exitRaw = 0;
      if (stopHit) {
        reason = "stop";
        exitRaw = open.stop;
      } else if (tgtHit) {
        reason = "target";
        exitRaw = open.target;
      } else if (i === bars.length - 1) {
        reason = "end";
        exitRaw = bar.close;
      }
      if (reason) {
        const exit = applySlippage(exitRaw, open.side === "long" ? "sell" : "buy", opts.charges.slippageBps);
        const exitCharges = estimateCharges(open.qty, open.entry, exit, opts.charges).total - open.entryCharges;
        const gross =
          open.side === "long" ? (exit - open.entry) * open.qty : (open.entry - exit) * open.qty;
        const pnl = gross - open.entryCharges - Math.max(0, exitCharges);
        equity += pnl;
        trades.push({
          entryTime: open.entryTime,
          exitTime: bar.time,
          side: open.side,
          entry: open.entry,
          exit,
          stop: open.stop,
          target: open.target,
          qty: open.qty,
          pnl,
          pnlPct: (pnl / (open.entry * open.qty)) * 100,
          reason,
          holdingBars: i - open.entryIndex,
          mfe: open.mfe,
          mae: open.mae,
        });
        void risk;
        open = null;
      }
    } else if (i < bars.length - 1) {
      const sig = causalSignal(bars.slice(0, i + 1), opts.strategy);
      if (sig && (sig.side === "long" || opts.allowShort)) {
        const next = bars[i + 1]!;
        const fillSide = sig.side === "long" ? "buy" : "sell";
        const entry = applySlippage(next.open, fillSide, opts.charges.slippageBps);
        const sized = positionSize(equity, opts.riskPct, entry, sig.stop);
        if (sized.qty >= 1 && Math.abs(entry - sig.stop) > 0) {
          const entryCharges = estimateCharges(sized.qty, entry, entry, opts.charges).total / 2;
          open = {
            side: sig.side,
            entry,
            stop: sig.stop,
            target: sig.target,
            qty: sized.qty,
            entryTime: next.time,
            entryIndex: i + 1,
            mfe: 0,
            mae: 0,
            entryCharges,
          };
        }
      }
    }
    curve.push({ time: bar.time, equity });
  }

  let peak = opts.capital;
  let maxDd = 0;
  const drawdown = curve.map((p) => {
    peak = Math.max(peak, p.equity);
    const dd = peak > 0 ? ((p.equity - peak) / peak) * 100 : 0;
    maxDd = Math.min(maxDd, dd);
    return { time: p.time, dd };
  });
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const years =
    bars.length > 2 ? (bars[bars.length - 1]!.time - bars[0]!.time) / (365.25 * 24 * 3600) : 0;
  const cagr =
    years > 0.25 && equity > 0 && opts.capital > 0
      ? (Math.pow(equity / opts.capital, 1 / years) - 1) * 100
      : null;
  const rets: number[] = [];
  for (let i = 1; i < curve.length; i++) {
    const prev = curve[i - 1]!.equity;
    if (prev > 0) rets.push((curve[i]!.equity - prev) / prev);
  }
  let sharpe: number | null = null;
  if (rets.length > 10) {
    const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
    const sd = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / rets.length);
    sharpe = sd > 0 ? (mean / sd) * Math.sqrt(252) : null;
  }
  return {
    trades,
    equity: curve,
    drawdown,
    stats: {
      total: trades.length,
      wins: wins.length,
      losses: losses.length,
      winRate: trades.length ? (wins.length / trades.length) * 100 : null,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : null,
      net: equity - opts.capital,
      avgTrade: trades.length ? trades.reduce((s, t) => s + t.pnl, 0) / trades.length : null,
      avgHoldBars: trades.length ? trades.reduce((s, t) => s + t.holdingBars, 0) / trades.length : null,
      best: trades.length ? Math.max(...trades.map((t) => t.pnl)) : null,
      worst: trades.length ? Math.min(...trades.map((t) => t.pnl)) : null,
      maxDrawdownPct: curve.length ? maxDd : null,
      cagr,
      sharpe,
      endingEquity: equity,
    },
    notes,
  };
}
