import { Link, createFileRoute } from "@tanstack/react-router";
import { STYLE_LABEL, type Style } from "@/lib/market/types";

export const Route = createFileRoute("/strategy/")({ component: StrategyHome });

const BLURB: Record<Style, string> = {
  scalping: "VWAP, fast EMAs, volume and nearby zones on 1–15 minute bars.",
  intraday: "Session structure, EMA 20/50, VWAP and opening-range context.",
  swing: "Pullbacks, breakouts and momentum on daily bars.",
  positional: "Higher-timeframe trend with wider invalidation.",
  delivery: "Trend plus the fundamental gaps we refuse to invent.",
  longterm: "Multi-year price behaviour and assumption-driven scenarios.",
};

function StrategyHome() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Strategies</h1>
        <p className="max-w-xl text-sm text-muted">Each module publishes the rules it checks. A passing score is a condition count, not a chance of profit.</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(STYLE_LABEL) as Style[]).map((s) => (
          <Link key={s} to="/strategy/$style" params={{ style: s }} className="rounded-md border border-border bg-surface p-4 hover:border-brass">
            <h2 className="font-semibold">{STYLE_LABEL[s]}</h2>
            <p className="mt-1 text-sm text-muted">{BLURB[s]}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
