import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { searchSymbols } from "@/lib/market/api";
import { inr, pct, signedClass } from "@/lib/format";

export function SearchBox() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 220);
    return () => clearTimeout(t);
  }, [q]);

  const query = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => searchSymbols({ data: { q: debounced } }),
    enabled: debounced.length >= 1,
  });

  return (
    <div className="relative">
      <label className="flex items-center gap-2 rounded-md border border-border bg-surface px-2">
        <Search className="size-4 text-muted" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search NSE/BSE name, symbol, code or ISIN"
          className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted"
        />
      </label>
      {open && debounced && (
        <div className="rise absolute z-50 mt-1 max-h-[70vh] w-full overflow-auto rounded-md border border-border bg-surface shadow-lg">
          {query.isFetching && <p className="px-3 py-2 text-xs text-muted">Searching the instrument master…</p>}
          {query.data?.rows.length === 0 && !query.isFetching && (
            <p className="px-3 py-3 text-sm text-muted">No listing matched. The master is NSE and BSE EQ names from the broker dump — try a symbol or BSE code.</p>
          )}
          {query.data?.rows.map((row) => {
            const quote = query.data?.quotes.find((x) => x.id === row.id);
            return (
              <Link
                key={row.id}
                to="/stock/$exchange/$symbol"
                params={{ exchange: row.exchange, symbol: row.symbol }}
                onClick={() => {
                  setOpen(false);
                  setQ("");
                }}
                className="flex items-center justify-between gap-3 border-t border-border px-3 py-2 first:border-t-0 hover:bg-surface-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{row.companyName}</span>
                  <span className="text-[11px] text-muted">
                    {row.exchange} {row.symbol}
                    {row.exchange === "BSE" ? ` · ${row.securityCode}` : ""}
                    {row.isin ? ` · ${row.isin}` : ""}
                    {row.sector ? ` · ${row.sector}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="tabular block text-sm">{quote ? inr(quote.price) : "—"}</span>
                  <span className={`tabular text-[11px] ${signedClass(quote?.changePct)}`}>{quote ? pct(quote.changePct) : "Quote unavailable"}</span>
                </span>
              </Link>
            );
          })}
          {query.data?.warning && <p className="px-3 py-2 text-[11px] text-down">{query.data.warning}</p>}
          <button
            className="w-full border-t border-border px-3 py-2 text-left text-xs text-brass"
            onClick={() => {
              setOpen(false);
              void navigate({ to: "/stocks", search: { q: debounced, ex: "" } });
            }}
          >
            Browse all matches
          </button>
        </div>
      )}
    </div>
  );
}
