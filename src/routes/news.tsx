import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { getHeadlines } from "@/lib/market/api";

export const Route = createFileRoute("/news")({ component: NewsPage });

function NewsPage() {
  const [q, setQ] = useState("NSE BSE earnings orders India");
  const [query, setQuery] = useState(q);
  const news = useQuery({
    queryKey: ["news-page", query],
    queryFn: () => getHeadlines({ data: { query } }),
  });
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">News</h1>
        <p className="max-w-xl text-sm text-muted">Publisher headlines with source and time. This is not an exchange announcement feed. A headline is not confirmed corporate news until you open the source.</p>
      </header>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} className="h-11 flex-1 rounded-sm border border-border bg-surface px-2 text-sm" />
        <button className="h-11 rounded-sm bg-brass px-3 text-sm text-brass-ink">Search</button>
      </form>
      {news.data?.warning && <p className="text-sm text-muted">{news.data.warning}</p>}
      <ul className="space-y-3">
        {(news.data?.items ?? []).map((n) => (
          <li key={n.url + n.title} className="rounded-md border border-border bg-surface p-3">
            <a href={n.url} target="_blank" rel="noreferrer" className="font-medium hover:text-brass">{n.title}</a>
            <p className="mt-1 text-xs text-muted">{n.source} · {n.publishedAt}</p>
          </li>
        ))}
      </ul>
      {news.data?.attribution && <p className="text-[11px] text-muted">{news.data.attribution}</p>}
    </div>
  );
}
