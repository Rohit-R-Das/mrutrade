import { createFileRoute } from "@tanstack/react-router";
import { useDesk } from "@/lib/desk-store";

export const Route = createFileRoute("/settings")({ component: SettingsPage });

function SettingsPage() {
  const prefs = useDesk((s) => s.prefs);
  const setPrefs = useDesk((s) => s.setPrefs);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted">Charge inputs are assumptions you control. They are not a live statutory schedule. Verify them against your broker before treating paper P&L as realistic.</p>
      </header>
      <div className="grid grid-cols-2 gap-3">
        <Num label="Default capital ₹" k="capital" />
        <Num label="Risk per trade %" k="riskPct" />
        <Num label="Brokerage cap ₹ / side" k="brokerageFlat" />
        <Num label="STT sell %" k="sttSellPct" />
        <Num label="Exchange txn %" k="exchangePct" />
        <Num label="SEBI ₹ / crore" k="sebiPerCrore" />
        <Num label="Stamp buy %" k="stampBuyPct" />
        <Num label="GST % on brokerage stack" k="gstPct" />
        <Num label="Slippage bps" k="slippageBps" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={prefs.autoResolvePaper} onChange={(e) => setPrefs({ autoResolvePaper: e.target.checked })} />
        Note auto-resolve preference (paper closes stay manual; signals resolve when you press Check)
      </label>
      <section className="rounded-md border border-border bg-surface p-3 text-sm">
        <h2 className="font-medium">Data providers</h2>
        <p className="mt-1 text-muted">Primary: licensed NSE Data & Analytics and BSE market data — not configured.</p>
        <p className="text-muted">Fallback: Yahoo Finance delayed chart and spark endpoints. Identity master: Zerodha public instrument dump (prices from that file are discarded) plus a public NSE ISIN list.</p>
        <p className="mt-2 text-muted">If both fail, the screen says market data unavailable. No synthetic last price is substituted.</p>
      </section>
    </div>
  );
}

function Num({ label, k }: { label: string; k: "capital" | "riskPct" | "brokerageFlat" | "sttSellPct" | "exchangePct" | "sebiPerCrore" | "stampBuyPct" | "gstPct" | "slippageBps" }) {
  const prefs = useDesk((s) => s.prefs);
  const setPrefs = useDesk((s) => s.setPrefs);
  return (
    <label className="text-xs text-muted">{label}
      <input className="mt-1 h-10 w-full rounded-sm border border-border bg-surface px-2 text-sm text-fg" value={prefs[k]} onChange={(e) => setPrefs({ [k]: Number(e.target.value) })} />
    </label>
  );
}
