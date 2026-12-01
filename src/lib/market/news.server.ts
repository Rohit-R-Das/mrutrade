import type { NewsItem } from "./types";

const cache = new Map<string, { at: number; items: NewsItem[] }>();

function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/'/g, "'")
    .trim();
}

function tag(block: string, name: string) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1] ?? "") : "";
}

export async function fetchHeadlines(query: string): Promise<{ items: NewsItem[]; warning: string | null }> {
  const key = query.trim().toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return { items: hit.items, warning: null };
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; mRuTrade/1.0)" },
    });
    if (!res.ok) return { items: [], warning: "Headlines unavailable from the news provider." };
    const xml = await res.text();
    const items: NewsItem[] = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const block = m[1] ?? "";
      const rawTitle = tag(block, "title");
      const source = tag(block, "source") || rawTitle.split(" - ").slice(-1)[0] || "Google News";
      const title = rawTitle.replace(new RegExp(`\\s+-\\s+${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "");
      const link = tag(block, "link") || (block.match(/<link\/?>([^<]+)/)?.[1] ?? "").trim();
      const publishedAt = tag(block, "pubDate");
      if (!title) continue;
      items.push({
        title,
        source,
        publishedAt,
        url: link,
      });
      if (items.length >= 14) break;
    }
    cache.set(key, { at: Date.now(), items });
    return { items, warning: items.length ? null : "No headlines returned for this query." };
  } catch {
    return { items: [], warning: "Headlines unavailable from the news provider." };
  }
}
