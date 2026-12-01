import raw from "@/data/instruments.json";
import type { Exchange, Listing } from "./types";

type RawListing = {
  e: Exchange;
  s: string;
  n: string;
  tok: string;
  isin: string;
  series: string;
  tick: number;
  lot: number;
  sec: string;
  off: number;
  face: string;
};

type RawFile = {
  asOf: string;
  identitySource: string;
  isinSource: string;
  sectorNote: string;
  count: number;
  listings: RawListing[];
};

const file = raw as RawFile;

function toListing(row: RawListing): Listing {
  const exchange = row.e;
  return {
    id: `${exchange}:${row.s}`,
    exchange,
    symbol: row.s,
    tradingSymbol: row.s,
    companyName: row.n,
    isin: row.isin || "",
    securityCode: row.tok,
    series: row.series || "",
    segment: "EQ",
    instrumentType: "EQ",
    sector: row.sec || "",
    industry: "",
    faceValue: row.face || "",
    tickSize: row.tick,
    lotSize: row.lot,
    active: true,
    listingStatus: "listed",
    officialNse: row.off === 1,
    yahooSymbol: `${row.s}.${exchange === "NSE" ? "NS" : "BO"}`,
  };
}

const listings: Listing[] = file.listings.map(toListing);
const byId = new Map(listings.map((l) => [l.id, l]));

export function universeMeta() {
  return {
    asOf: file.asOf,
    identitySource: file.identitySource,
    isinSource: file.isinSource,
    sectorNote: file.sectorNote,
    total: listings.length,
    nse: listings.filter((l) => l.exchange === "NSE").length,
    bse: listings.filter((l) => l.exchange === "BSE").length,
    officialNse: listings.filter((l) => l.officialNse).length,
    withIsin: listings.filter((l) => l.isin).length,
    withSector: listings.filter((l) => l.sector).length,
  };
}

export function getListing(id: string): Listing | null {
  return byId.get(id) ?? null;
}

export function getListingByParts(exchange: string, symbol: string): Listing | null {
  return byId.get(`${exchange.toUpperCase()}:${symbol}`) ?? null;
}

export function officialNseListings(): Listing[] {
  return listings.filter((l) => l.officialNse);
}

export function searchListings(q: string, limit = 12): Listing[] {
  const query = q.trim().toLowerCase();
  if (query.length < 1) return [];
  const scored: { l: Listing; s: number }[] = [];
  for (const l of listings) {
    const sym = l.symbol.toLowerCase();
    const name = l.companyName.toLowerCase();
    const isin = l.isin.toLowerCase();
    let s = 0;
    if (sym === query || l.securityCode === q.trim()) s = 100;
    else if (isin === query) s = 98;
    else if (sym.startsWith(query)) s = 80;
    else if (name.startsWith(query)) s = 70;
    else if (sym.includes(query)) s = 55;
    else if (name.includes(query)) s = 48;
    else if (isin.includes(query)) s = 40;
    if (!s) continue;
    if (l.exchange === "NSE") s += 2;
    if (l.officialNse) s += 1;
    scored.push({ l, s });
  }
  scored.sort((a, b) => b.s - a.s || a.l.symbol.localeCompare(b.l.symbol));
  return scored.slice(0, limit).map((x) => x.l);
}

export function listListings(opts: {
  q?: string;
  exchange?: string;
  sector?: string;
  offset: number;
  limit: number;
}): { total: number; rows: Listing[] } {
  const q = opts.q?.trim().toLowerCase() ?? "";
  const ex = opts.exchange?.toUpperCase();
  let rows = listings;
  if (ex === "NSE" || ex === "BSE") rows = rows.filter((l) => l.exchange === ex);
  if (opts.sector) rows = rows.filter((l) => l.sector === opts.sector);
  if (q) {
    rows = rows.filter(
      (l) =>
        l.symbol.toLowerCase().includes(q) ||
        l.companyName.toLowerCase().includes(q) ||
        l.isin.toLowerCase().includes(q) ||
        l.securityCode === opts.q?.trim(),
    );
  }
  const total = rows.length;
  const offset = Math.max(0, opts.offset);
  return { total, rows: rows.slice(offset, offset + opts.limit) };
}

export function sectorsInMaster(): { sector: string; count: number }[] {
  const map = new Map<string, number>();
  for (const l of listings) {
    if (!l.sector) continue;
    map.set(l.sector, (map.get(l.sector) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([sector, count]) => ({ sector, count }))
    .sort((a, b) => b.count - a.count);
}

export function relatedByIsin(listing: Listing): Listing[] {
  if (!listing.isin) return [listing];
  return listings.filter((l) => l.isin === listing.isin);
}
