import type { Bar } from "./types";

export type PatternHit = {
  index: number;
  time: number;
  name: string;
  bias: "bullish" | "bearish" | "neutral";
  note: string;
};

function body(b: Bar) {
  return Math.abs(b.close - b.open);
}
function range(b: Bar) {
  return Math.max(b.high - b.low, 1e-9);
}
function upperWick(b: Bar) {
  return b.high - Math.max(b.open, b.close);
}
function lowerWick(b: Bar) {
  return Math.min(b.open, b.close) - b.low;
}
function bull(b: Bar) {
  return b.close > b.open;
}
function bear(b: Bar) {
  return b.close < b.open;
}

export function detectPatterns(bars: Bar[]): PatternHit[] {
  const hits: PatternHit[] = [];
  const push = (i: number, name: string, bias: PatternHit["bias"], note: string) => {
    hits.push({ index: i, time: bars[i]!.time, name, bias, note });
  };
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]!;
    const r = range(b);
    const bd = body(b);
    if (bd / r <= 0.1) {
      push(i, "Doji", "neutral", "Open and close nearly equal. Indecision — not a directional guarantee.");
    }
    if (lowerWick(b) >= bd * 2 && upperWick(b) <= bd && bd / r < 0.4 && lowerWick(b) / r > 0.5) {
      push(i, "Hammer", "bullish", "Long lower wick. A potential rejection of lower prices if the next bar confirms.");
    }
    if (upperWick(b) >= bd * 2 && lowerWick(b) <= bd && bd / r < 0.4 && upperWick(b) / r > 0.5) {
      const falling = i > 0 && b.close < bars[i - 1]!.close;
      push(
        i,
        falling ? "Shooting star" : "Inverted hammer",
        falling ? "bearish" : "bullish",
        falling
          ? "Long upper wick after a push up. Potential exhaustion, not a standalone sell signal."
          : "Long upper wick. Needs confirmation. Not a guarantee of reversal.",
      );
    }
    if (i >= 1) {
      const p = bars[i - 1]!;
      if (bear(p) && bull(b) && b.open <= p.close && b.close >= p.open && body(b) > body(p)) {
        push(i, "Bullish engulfing", "bullish", "Current body engulfs the prior body. Conditional bullish pattern.");
      }
      if (bull(p) && bear(b) && b.open >= p.close && b.close <= p.open && body(b) > body(p)) {
        push(i, "Bearish engulfing", "bearish", "Current body engulfs the prior body. Conditional bearish pattern.");
      }
      if (body(b) < body(p) && b.high <= p.high && b.low >= p.low) {
        const inside = b.high < p.high && b.low > p.low;
        if (inside) push(i, "Inside bar", "neutral", "Range is inside the prior bar. A pause, not a forecast.");
        else if (body(b) < body(p) * 0.6 && b.high <= p.high && b.low >= p.low) {
          push(
            i,
            bull(p) ? "Bearish harami" : "Bullish harami",
            bull(p) ? "bearish" : "bullish",
            "Small body inside the prior body. Confirmation is required.",
          );
        }
      }
    }
    if (i >= 2) {
      const a = bars[i - 2]!;
      const m = bars[i - 1]!;
      const c = b;
      if (bear(a) && body(m) / range(m) < 0.35 && bull(c) && c.close > (a.open + a.close) / 2) {
        push(i, "Morning star", "bullish", "Three-bar reversal shape. Historical follow-through is shown only when the sample is large enough.");
      }
      if (bull(a) && body(m) / range(m) < 0.35 && bear(c) && c.close < (a.open + a.close) / 2) {
        push(i, "Evening star", "bearish", "Three-bar reversal shape. Does not guarantee the next move.");
      }
      if (bull(a) && bull(m) && bull(c) && c.close > m.close && m.close > a.close && body(a) > range(a) * 0.5 && body(m) > range(m) * 0.5 && body(c) > range(c) * 0.5) {
        push(i, "Three white soldiers", "bullish", "Three strong rising closes. Context and volume still matter.");
      }
      if (bear(a) && bear(m) && bear(c) && c.close < m.close && m.close < a.close && body(a) > range(a) * 0.5 && body(m) > range(m) * 0.5 && body(c) > range(c) * 0.5) {
        push(i, "Three black crows", "bearish", "Three strong falling closes. Not a certainty of further decline.");
      }
    }
  }
  return hits;
}

export type PatternStat = {
  name: string;
  samples: number;
  avgForwardPct: number | null;
  followThroughRate: number | null;
  note: string;
};

/** Forward returns use only completed windows. The latest incomplete pattern is excluded. */
export function patternStats(bars: Bar[], hits: PatternHit[], horizon = 5): PatternStat[] {
  const by = new Map<string, { rets: number[]; bias: PatternHit["bias"] }>();
  for (const h of hits) {
    const j = h.index + horizon;
    if (j >= bars.length) continue;
    const base = bars[h.index]!.close;
    if (!base) continue;
    const ret = ((bars[j]!.close - base) / base) * 100;
    const row = by.get(h.name) ?? { rets: [], bias: h.bias };
    row.rets.push(ret);
    by.set(h.name, row);
  }
  const out: PatternStat[] = [];
  for (const [name, row] of by) {
    if (row.rets.length < 8) {
      out.push({
        name,
        samples: row.rets.length,
        avgForwardPct: null,
        followThroughRate: null,
        note: "Insufficient sample on the loaded history (need at least 8 completed windows).",
      });
      continue;
    }
    const avg = row.rets.reduce((a, b) => a + b, 0) / row.rets.length;
    const wins = row.rets.filter((r) => (row.bias === "bearish" ? r < 0 : row.bias === "bullish" ? r > 0 : Math.abs(r) < 1)).length;
    out.push({
      name,
      samples: row.rets.length,
      avgForwardPct: avg,
      followThroughRate: (wins / row.rets.length) * 100,
      note: `Average ${horizon}-bar forward return on this symbol only. Not a probability of profit.`,
    });
  }
  return out.sort((a, b) => b.samples - a.samples);
}
