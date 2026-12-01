import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { getQuotes } from "@/lib/market/api";
import { useDesk } from "@/lib/desk-store";
import { inr } from "@/lib/format";

export const Route = createFileRoute("/alerts")({ component: AlertsPage });

function AlertsPage() {
  const alerts = useDesk((s) => s.alerts);
  const trigger = useDesk((s) => s.triggerAlert);
  const ids = [...new Set(alerts.filter((a) => a.active).map((a) => a.listingId))];
  const quotes = useQuery({
    queryKey: ["alert-quotes", ids.join(",")],
    queryFn: () => getQuotes({ data: { ids } }),
    enabled: ids.length > 0,
    refetchInterval: 30_000,
  });
  useEffect(() => {
    const map = new Map((quotes.data?.quotes ?? []).map((q) => [q.id, q]));
    for (const a of alerts) {
      if (!a.active) continue;
      const q = map.get(a.listingId);
      if (!q || a.level == null) continue;
      const hit = (a.kind === "price_above" || a.kind === "level") && q.price >= a.level
        || a.kind === "price_below" && q.price <= a.level;
      if (!hit) continue;
      trigger(a.id);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(`mRuTrade ${a.symbol}`, { body: `${a.note}. Last delayed price ${q.price.toFixed(2)}.` });
      }
    }
  }, [quotes.data, alerts, trigger]);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Alerts</h1>
        <p className="max-w-xl text-sm text-muted">Checked while this desk is open, against delayed quotes. Email and mobile push are not connected. Browser notifications work only after you allow them.</p>
      </header>
      <button
        className="min-h-10 rounded-sm border border-border px-3 text-sm"
        onClick={() => {
          if (typeof Notification !== "undefined") void Notification.requestPermission();
        }}
      >
        Allow browser notifications
      </button>
      <ul className="space-y-2">
        {alerts.length === 0 && <li className="text-sm text-muted">No alerts. Use the chart Alert tool or the form on a stock's planner.</li>}
        {alerts.map((a) => (
          <li key={a.id} className="rounded-md border border-border bg-surface px-3 py-2 text-sm">
            <span className="font-medium">{a.symbol}</span> · {a.kind.replaceAll("_", " ")} {a.level != null ? inr(a.level) : ""}
            <span className="block text-xs text-muted">{a.note} · {a.active ? "watching" : `triggered ${a.triggeredAt ? new Date(a.triggeredAt).toLocaleString("en-IN") : ""}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
