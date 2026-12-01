import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { getIndicatorSnapshot, getScanCompact, getUniverse } from "@/lib/market/api";
import { inr, num, pct, signedClass } from "@/lib/format";

export const Route = createFileRoute("/screener")({ component: Screener });

function Screener() {
  const scan = useQuery({
    queryKey: ["scan-compact"],
    queryFn: () => getScanCompact(),
    refetchInterval: (q) => (q.state.data?.running ? 1800 : false),
  });
  const uni = useQuery({ queryKey: ["universe"], queryFn: () => getUniverse() });
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minChg, setMinChg] = useState("");
  const [sector, setSector] = useState("");
  const [nearHigh, setNearHigh] = useState(false);
  const [tech, setTech] = useState<Record<string, { rsi: number | null; ema20: number | null; ema50: number | null; ema200: number | null }>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const rows = useMemo(() => {
    let list = scan.data?.rows ?? [];
    const minP = Number(minPrice);
    const maxP = Number(maxPrice);
    const minC = Number(minChg);
    if (minPrice !== "" && Number.isFinite(minP)) list = list.filter((r) => r.price >= minP);
    if (maxPrice !== "" && Number.isFinite(maxP)) list = list.filter((r) => r.price <= maxP);
    if (minChg !== "" && Number.isFinite(minC)) list = list.filter((r) => (r.changePct ?? -999) >= minC);
    if (sector) list = list.filter((r) => r.sector === sector);
    if (nearHigh) list = list.filter((r) => r.high52 != null && r.price >= r.high52 * 0.99);
    return list.sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0));
  }, [scan.data, minPrice, maxPrice, minChg, sector, nearHigh]);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Screener</h1>
        <p className="max-w-2xl text-sm text-muted">
          Price filters run on every official NSE name that returned a delayed quote ({scan.data?.quoted ?? 0} so far of {scan.data?.total ?? "…"}).
          P/E, P/B, ROE, ROCE, debt and dividend yield are not in this feed — those filters are withheld. RSI and EMAs are computed only for a batch you request.
        </p>
      </header>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Lab label="Min price" v={minPrice} set={setMinPrice} />
        <Lab label="Max price" v={maxPrice} set={setMaxPrice} />
        <Lab label="Min 1D %" v={minChg} set={setMinChg} />
        <label className="text-xs text-muted">Sector
          <select className="mt-1 h-10 w-full rounded-sm border border-border bg-surface px-2 text-sm" value={sector} onChange={(e) => setSector(e.target.value)}>
            <option value="">Any tagged</option>
            {(uni.data?.sectors ?? []).map((s) => <option key={s.sector}>{s.sector}</option>)}
          </select>
        </label>
        <label className="flex items-end gap-2 text-sm">
          <input type="checkbox" checked={nearHigh} onChange={(e) => setNearHigh(e.target.checked)} />
          Near 52w high
        </label>
      </div>
      {scan.data?.running && <p className="text-xs text-muted">Scan still quoting {scan.data.scanned}/{scan.data.total}.</p>}
      {scan.data?.warning && <p className="text-sm text-down">{scan.data.warning}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm">{rows.length.toLocaleString("en-IN")} names after filters.</p>
        <button
          className="min-h-10 rounded-sm bg-brass px-3 text-sm text-brass-ink disabled:opacity-50"
          disabled={busy || rows.length === 0}
          onClick={() => {
            const ids = rows.slice(0, 12).map((r) => r.id);
            setBusy(true);
            void getIndicatorSnapshot({ data: { ids } })
              .then((res) => {
                const next = { ...tech };
                for (const row of res.results) next[row.id] = row;
                setTech(next);
                setNote(res.note);
              })
              .finally(() => setBusy(false));
          }}
        >
          {busy ? "Computing…" : "RSI / EMA for first 12"}
        </button>
      </div>
      {note && <p className="text-xs text-muted">{note}</p>}
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-surface-2 text-[11px] uppercase text-muted">
            <tr>{["Symbol", "Price", "%", "Volume", "52w dist", "RSI", "vs EMA20", "vs EMA200", "Sector"].map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.slice(0, 80).map((r) => {
              const t = tech[r.id];
              const dist = r.high52 ? ((r.price - r.high52) / r.high52) * 100 : null;
              return (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-2 py-2">
                    <Link to="/stock/$exchange/$symbol" params={{ exchange: r.exchange, symbol: r.symbol }} className="hover:text-brass">{r.symbol}</Link>
                    <span className="block max-w-48 truncate text-[11px] text-muted">{r.name}</span>
                  </td>
                  <td className="tabular px-2 py-2">{inr(r.price)}</td>
                  <td className={`tabular px-2 py-2 ${signedClass(r.changePct)}`}>{pct(r.changePct)}</td>
                  <td className="tabular px-2 py-2">{r.volume != null ? new Intl.NumberFormat("en-IN", { notation: "compact" }).format(r.volume) : "—"}</td>
                  <td className="tabular px-2 py-2">{pct(dist)}</td>
                  <td className="tabular px-2 py-2">{t ? num(t.rsi, 1) : "—"}</td>
                  <td className="px-2 py-2 text-xs">{t?.ema20 != null ? (r.price >= t.ema20 ? "Above" : "Below") : "—"}</td>
                  <td className="px-2 py-2 text-xs">{t?.ema200 != null ? (r.price >= t.ema200 ? "Above" : "Below") : "—"}</td>
                  <td className="px-2 py-2 text-xs">{r.sector || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 80 && <p className="text-xs text-muted">Showing 80 of {rows.length}. Tighten a filter to narrow the list. The match count above includes every quoted name.</p>}
    </div>
  );
}

function Lab({ label, v, set }: { label: string; v: string; set: (s: string) => void }) {
  return (
    <label className="text-xs text-muted">{label}
      <input value={v} onChange={(e) => set(e.target.value)} className="mt-1 h-10 w-full rounded-sm border border-border bg-surface px-2 text-sm" />
    </label>
  );
}
