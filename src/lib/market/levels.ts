import type { Bar } from "./types";
import { ema, lastNum, closesOf } from "./indicators";

export type Zone = {
  low: number;
  high: number;
  kind: "support" | "resistance";
  touches: number;
  why: string;
};

function swings(bars: Bar[], wing = 2) {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = wing; i < bars.length - wing; i++) {
    let hi = true;
    let lo = true;
    for (let j = i - wing; j <= i + wing; j++) {
      if (j === i) continue;
      if (bars[j]!.high >= bars[i]!.high) hi = false;
      if (bars[j]!.low <= bars[i]!.low) lo = false;
    }
    if (hi) highs.push(bars[i]!.high);
    if (lo) lows.push(bars[i]!.low);
  }
  return { highs, lows };
}

function cluster(prices: number[], pct = 0.008): { low: number; high: number; touches: number }[] {
  const sorted = [...prices].sort((a, b) => a - b);
  const groups: { low: number; high: number; touches: number; sum: number }[] = [];
  for (const p of sorted) {
    const g = groups[groups.length - 1];
    if (!g || Math.abs(p - g.sum / g.touches) / p > pct) {
      groups.push({ low: p, high: p, touches: 1, sum: p });
    } else {
      g.high = p;
      g.touches += 1;
      g.sum += p;
    }
  }
  return groups.map((g) => ({
    low: Math.min(g.low, g.sum / g.touches),
    high: Math.max(g.high, g.sum / g.touches),
    touches: g.touches,
  }));
}

export function supportResistance(bars: Bar[], price: number, weekHigh?: number | null, weekLow?: number | null): {
  supports: Zone[];
  resistances: Zone[];
} {
  if (bars.length < 10 || !Number.isFinite(price)) return { supports: [], resistances: [] };
  const { highs, lows } = swings(bars);
  const hiC = cluster(highs);
  const loC = cluster(lows);
  const resistances: Zone[] = hiC
    .filter((z) => z.low > price * 1.002)
    .map((z) => ({
      low: z.low,
      high: z.high,
      kind: "resistance" as const,
      touches: z.touches,
      why: `${z.touches} swing high${z.touches > 1 ? "s" : ""} clustered in this band`,
    }));
  const supports: Zone[] = loC
    .filter((z) => z.high < price * 0.998)
    .map((z) => ({
      low: z.low,
      high: z.high,
      kind: "support" as const,
      touches: z.touches,
      why: `${z.touches} swing low${z.touches > 1 ? "s" : ""} clustered in this band`,
    }));
  if (weekHigh && weekHigh > price) {
    resistances.push({
      low: weekHigh * 0.998,
      high: weekHigh * 1.002,
      kind: "resistance",
      touches: 1,
      why: "52-week high area from the quote feed",
    });
  }
  if (weekLow && weekLow < price) {
    supports.push({
      low: weekLow * 0.998,
      high: weekLow * 1.002,
      kind: "support",
      touches: 1,
      why: "52-week low area from the quote feed",
    });
  }
  const closes = closesOf(bars);
  const e20 = lastNum(ema(closes, 20));
  const e50 = lastNum(ema(closes, 50));
  const e200 = lastNum(ema(closes, 200));
  for (const [label, level] of [
    ["EMA 20", e20],
    ["EMA 50", e50],
    ["EMA 200", e200],
  ] as const) {
    if (level == null) continue;
    const zone: Zone = {
      low: level * 0.998,
      high: level * 1.002,
      kind: level < price ? "support" : "resistance",
      touches: 1,
      why: `${label} — a moving-average reference, not a hard floor or ceiling`,
    };
    if (level < price) supports.push(zone);
    else resistances.push(zone);
  }
  const byDist = (z: Zone) => Math.abs((z.low + z.high) / 2 - price);
  const nearby = (list: Zone[]) => {
    const close = list.filter((z) => byDist(z) / price <= 0.12);
    const pool = close.length ? close : list;
    return pool.sort((a, b) => byDist(a) - byDist(b) || b.touches - a.touches).slice(0, 4);
  };
  return { supports: nearby(supports), resistances: nearby(resistances) };
}

export function swingStructure(bars: Bar[]): { higherHighs: boolean; higherLows: boolean; lowerHighs: boolean; lowerLows: boolean; lastHighs: number[]; lastLows: number[] } {
  const highs: number[] = [];
  const lows: number[] = [];
  const wing = 3;
  for (let i = wing; i < bars.length - wing; i++) {
    let hi = true;
    let lo = true;
    for (let j = i - wing; j <= i + wing; j++) {
      if (j === i) continue;
      if (bars[j]!.high >= bars[i]!.high) hi = false;
      if (bars[j]!.low <= bars[i]!.low) lo = false;
    }
    if (hi) highs.push(bars[i]!.high);
    if (lo) lows.push(bars[i]!.low);
  }
  const h = highs.slice(-2);
  const l = lows.slice(-2);
  return {
    higherHighs: h.length === 2 && h[1]! > h[0]!,
    higherLows: l.length === 2 && l[1]! > l[0]!,
    lowerHighs: h.length === 2 && h[1]! < h[0]!,
    lowerLows: l.length === 2 && l[1]! < l[0]!,
    lastHighs: h,
    lastLows: l,
  };
}

export function fibRetracement(bars: Bar[]) {
  const slice = bars.slice(-90);
  if (slice.length < 15) return null;
  let hiI = 0;
  let loI = 0;
  slice.forEach((b, i) => {
    if (b.high >= slice[hiI]!.high) hiI = i;
    if (b.low <= slice[loI]!.low) loI = i;
  });
  const swingUp = loI < hiI;
  const low = slice[loI]!.low;
  const high = slice[hiI]!.high;
  const span = high - low;
  if (span <= 0) return null;
  const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const ext = [1.272, 1.618];
  const levels = [
    ...ratios.map((r) => ({
      ratio: r,
      price: swingUp ? high - span * r : low + span * r,
      kind: "retracement" as const,
    })),
    ...ext.map((r) => ({
      ratio: r,
      price: swingUp ? high + span * (r - 1) : low - span * (r - 1),
      kind: "extension" as const,
    })),
  ];
  return { swingUp, low, high, levels };
}
