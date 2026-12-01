import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

export const Route = createFileRoute("/trade-planner")({ component: PlannerPage });

function PlannerPage() {
  const [exchange, setExchange] = useState("NSE");
  const [symbol, setSymbol] = useState("TCS");
  const nav = useNavigate();
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Trade planner</h1>
        <p className="text-sm text-muted">Pick a listing. The stock page builds entry, invalidation and targets from the rules, then you can paper-trade them. Position size uses your capital and risk percent from Settings, capped at cash — no leverage.</p>
      </header>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void nav({ to: "/stock/$exchange/$symbol", params: { exchange, symbol: symbol.trim().toUpperCase() } });
        }}
      >
        <select className="h-11 w-full rounded-sm border border-border bg-surface px-2" value={exchange} onChange={(e) => setExchange(e.target.value)}>
          <option>NSE</option>
          <option>BSE</option>
        </select>
        <input className="h-11 w-full rounded-sm border border-border bg-surface px-2 uppercase" value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="Symbol" />
        <button className="h-11 w-full rounded-sm bg-brass text-sm font-medium text-brass-ink" type="submit">Open planner on this symbol</button>
      </form>
      <p className="text-xs text-muted">On the stock page, use the Trade planner tab. The headline will say “potential setup” only when the listed conditions pass.</p>
    </div>
  );
}
