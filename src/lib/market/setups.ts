import type { Bar, Style } from "./types";
import {
  atr,
  ema,
  lastNum,
  macd,
  rsi,
  sma,
  vwap,
  closesOf,
} from "./indicators";
import { supportResistance, type Zone } from "./levels";
import { readTrend, type TrendRead } from "./trend";

export type Condition = {
  name: string;
  pass: boolean;
  detail: string;
  weight: number;
};

export type Setup = {
  id: string;
  name: string;
  style: Style | "any";
  side: "long" | "short" | "watch";
  headline: string;
  entryLow: number | null;
  entryHigh: number | null;
  invalidation: number | null;
  targets: number[];
  rr: number | null;
  conditions: Condition[];
  score: number;
  scoreMax: number;
  active: boolean;
};

export type Snapshot = {
  price: number;
  trend: TrendRead;
  rsi: number | null;
  macdHist: number | null;
  macdLine: number | null;
  vwap: number | null;
  atr: number | null;
  vol: number | null;
  volAvg: number | null;
  relVol: number | null;
  ema9: number | null;
  ema20: number | null;
  ema50: number | null;
  ema100: number | null;
  ema200: number | null;
  supports: Zone[];
  resistances: Zone[];
  priorHigh: number | null;
  priorLow: number | null;
};

export function snapshot(bars: Bar[], weekHigh?: number | null, weekLow?: number | null): Snapshot | null {
  if (bars.length < 5) return null;
  const closes = closesOf(bars);
  const price = closes[closes.length - 1]!;
  const vols = bars.map((b) => b.volume);
  const vol = vols[vols.length - 1] ?? null;
  const volAvg = lastNum(sma(vols, 20));
  const mac = macd(closes);
  const trend = readTrend(bars);
  const zones = supportResistance(bars, price, weekHigh, weekLow);
  const prior = bars.length > 1 ? bars[bars.length - 2]! : null;
  return {
    price,
    trend,
    rsi: lastNum(rsi(closes, 14)),
    macdHist: lastNum(mac.hist),
    macdLine: lastNum(mac.line),
    vwap: lastNum(vwap(bars)),
    atr: lastNum(atr(bars, 14)),
    vol,
    volAvg,
    relVol: vol != null && volAvg ? vol / volAvg : null,
    ema9: lastNum(ema(closes, 9)),
    ema20: trend.ema20,
    ema50: trend.ema50,
    ema100: lastNum(ema(closes, 100)),
    ema200: trend.ema200,
    supports: zones.supports,
    resistances: zones.resistances,
    priorHigh: prior?.high ?? null,
    priorLow: prior?.low ?? null,
  };
}

function scoreOf(conditions: Condition[]) {
  const score = conditions.reduce((a, c) => a + (c.pass ? c.weight : 0), 0);
  const scoreMax = conditions.reduce((a, c) => a + c.weight, 0);
  return { score, scoreMax };
}

function rr(entry: number, stop: number, target: number, side: "long" | "short") {
  const risk = side === "long" ? entry - stop : stop - entry;
  const reward = side === "long" ? target - entry : entry - target;
  if (risk <= 0 || reward <= 0) return null;
  return reward / risk;
}

function zoneMid(z: Zone) {
  return (z.low + z.high) / 2;
}

export function buildSetups(bars: Bar[], snap: Snapshot): Setup[] {
  const price = snap.price;
  const atrV = snap.atr ?? price * 0.01;
  const last = bars[bars.length - 1]!;
  const prev = bars.length > 1 ? bars[bars.length - 2]! : last;
  const bullCandle = last.close > last.open && last.close >= prev.close;
  const bearCandle = last.close < last.open && last.close <= prev.close;
  const near = (level: number | null, pct = 0.006) =>
    level != null && Math.abs(price - level) / price <= pct;
  const support = snap.supports[0] ?? null;
  const resistance = snap.resistances[0] ?? null;
  const volOk = snap.relVol != null && snap.relVol >= 1;
  const volStrong = snap.relVol != null && snap.relVol >= 1.5;

  const setups: Setup[] = [];

  const pullConds: Condition[] = [
    {
      name: "Trend",
      pass: snap.trend.label === "Uptrend" || snap.trend.label === "Strong uptrend",
      detail: snap.trend.label,
      weight: 2,
    },
    {
      name: "EMA 20 proximity",
      pass: near(snap.ema20, 0.008) || (snap.ema20 != null && last.low <= snap.ema20 && last.close >= snap.ema20),
      detail: snap.ema20 != null ? `EMA 20 at ${snap.ema20.toFixed(2)}` : "EMA 20 unavailable",
      weight: 2,
    },
    {
      name: "Reversal candle",
      pass: bullCandle,
      detail: bullCandle ? "Last bar closed up" : "Last bar is not a bullish close",
      weight: 1,
    },
    {
      name: "Volume",
      pass: volOk,
      detail: snap.relVol != null ? `${snap.relVol.toFixed(2)}× 20-bar average` : "Average volume unavailable",
      weight: 2,
    },
    {
      name: "RSI",
      pass: snap.rsi != null && snap.rsi >= 40 && snap.rsi <= 65,
      detail: snap.rsi != null ? `RSI ${snap.rsi.toFixed(1)}` : "RSI unavailable",
      weight: 1,
    },
    {
      name: "Support nearby",
      pass: support != null && price - zoneMid(support) < atrV * 2.2,
      detail: support ? `${support.low.toFixed(2)}–${support.high.toFixed(2)}` : "No support zone",
      weight: 1,
    },
  ];
  const stopPull = snap.ema20 != null ? Math.min(snap.ema20, last.low) - atrV * 0.35 : last.low - atrV;
  const entryLow = snap.ema20 != null ? Math.min(price, snap.ema20) : price;
  const entryHigh = Math.max(price, entryLow * 1.003);
  const t1 = entryHigh + (entryHigh - stopPull);
  const t2 = entryHigh + 2 * (entryHigh - stopPull);
  const t3 = resistance ? zoneMid(resistance) : entryHigh + 3 * (entryHigh - stopPull);
  const pullScore = scoreOf(pullConds);
  const pullActive = pullConds.filter((c) => c.name === "Trend" || c.name === "EMA 20 proximity").every((c) => c.pass) && pullScore.score >= 5;
  setups.push({
    id: "ema20-pullback",
    name: "EMA 20 pullback",
    style: "any",
    side: "long",
    headline: pullActive
      ? "Potential long setup if confirmation conditions hold on the next bar. Not an instruction to buy."
      : "EMA 20 pullback is not active. Failing conditions are listed.",
    entryLow,
    entryHigh,
    invalidation: stopPull,
    targets: [t1, t2, t3].filter((n) => Number.isFinite(n) && n > entryHigh),
    rr: rr((entryLow + entryHigh) / 2, stopPull, t2, "long"),
    conditions: pullConds,
    ...pullScore,
    active: pullActive,
  });

  const crossUp =
    snap.ema20 != null && snap.ema50 != null && prev.close <= (snap.ema50 ?? 0) && last.close > snap.ema20 && snap.ema20 > snap.ema50 * 0.998;
  const emaCrossConds: Condition[] = [
    { name: "EMA 20 vs 50", pass: snap.ema20 != null && snap.ema50 != null && snap.ema20 > snap.ema50, detail: "EMA 20 above EMA 50", weight: 2 },
    { name: "Recent cross or hold", pass: crossUp || (snap.ema20 != null && price > snap.ema20 && snap.ema50 != null && price > snap.ema50), detail: crossUp ? "Close reclaimed the faster average" : "Price is above both averages", weight: 2 },
    { name: "MACD", pass: snap.macdHist != null && snap.macdHist > 0, detail: snap.macdHist != null ? `Histogram ${snap.macdHist.toFixed(2)}` : "MACD unavailable", weight: 1 },
    { name: "Volume", pass: volOk, detail: snap.relVol != null ? `${snap.relVol.toFixed(2)}× average` : "n/a", weight: 1 },
  ];
  const crossStop = (snap.ema50 ?? last.low) - atrV * 0.25;
  const crossScore = scoreOf(emaCrossConds);
  setups.push({
    id: "ema-cross",
    name: "EMA 20/50 structure",
    style: "any",
    side: "long",
    headline: crossScore.score >= 4
      ? "Potential long continuation if price holds above the EMA 20/50 area."
      : "EMA structure does not currently qualify as an active long setup.",
    entryLow: price * 0.998,
    entryHigh: price * 1.004,
    invalidation: crossStop,
    targets: [price + (price - crossStop), price + 2 * (price - crossStop)],
    rr: rr(price, crossStop, price + 2 * (price - crossStop), "long"),
    conditions: emaCrossConds,
    ...crossScore,
    active: crossScore.score >= 4 && emaCrossConds[0]!.pass,
  });

  const res = resistance;
  const broke = res != null && last.close > res.high;
  const nearRes = res != null && !broke && res.low - price < atrV * 1.5 && res.low > price;
  const boConds: Condition[] = [
    { name: "Resistance defined", pass: res != null, detail: res ? `${res.low.toFixed(2)}–${res.high.toFixed(2)}` : "No zone", weight: 1 },
    { name: "Close through zone", pass: broke, detail: broke ? "Last close is above the zone" : "Still below — breakout watch, not a filled breakout", weight: 2 },
    { name: "Volume expansion", pass: volStrong, detail: snap.relVol != null ? `${snap.relVol.toFixed(2)}× average (threshold 1.5×)` : "Volume average unavailable", weight: 2 },
    { name: "No immediate rejection", pass: broke && last.close >= last.high - (last.high - last.low) * 0.35, detail: "Close in the upper part of the bar", weight: 1 },
  ];
  const boScore = scoreOf(boConds);
  const boStop = res ? res.low - atrV * 0.2 : price - atrV;
  const boEntry = res ? res.high : price;
  setups.push({
    id: "breakout",
    name: broke ? "Resistance breakout" : "Breakout watch",
    style: "any",
    side: broke ? "long" : "watch",
    headline: broke
      ? "Potential long setup only if the close holds above the zone and volume stays firm. Not a guarantee."
      : nearRes
        ? "Breakout watch. A conditional trigger is a close above the zone with volume above the defined threshold, without an immediate rejection."
        : "No nearby resistance breakout is being watched.",
    entryLow: broke ? boEntry : res ? res.high : null,
    entryHigh: broke ? boEntry + atrV * 0.35 : res ? res.high + atrV * 0.4 : null,
    invalidation: res ? boStop : null,
    targets: res ? [boEntry + (boEntry - boStop), boEntry + 2 * (boEntry - boStop)] : [],
    rr: res ? rr(boEntry, boStop, boEntry + 2 * (boEntry - boStop), "long") : null,
    conditions: boConds,
    ...boScore,
    active: broke && volStrong,
  });

  const sup = support;
  const bounceConds: Condition[] = [
    { name: "Support zone", pass: sup != null && price - sup.high < atrV * 1.2 && price >= sup.low, detail: sup ? `${sup.low.toFixed(2)}–${sup.high.toFixed(2)}` : "None", weight: 2 },
    { name: "Response candle", pass: bullCandle, detail: bullCandle ? "Bullish close" : "No bullish response yet", weight: 2 },
    { name: "RSI not washed only", pass: snap.rsi != null && snap.rsi < 55, detail: snap.rsi != null ? `RSI ${snap.rsi.toFixed(1)}` : "n/a", weight: 1 },
  ];
  const bScore = scoreOf(bounceConds);
  const bStop = sup ? sup.low - atrV * 0.3 : price - atrV;
  setups.push({
    id: "support-bounce",
    name: "Support bounce",
    style: "any",
    side: "long",
    headline: bScore.score >= 4
      ? "Potential long setup if price keeps responding from the support zone. Invalid if the zone breaks."
      : "Support bounce conditions are not met.",
    entryLow: sup ? sup.low : null,
    entryHigh: sup ? Math.min(price, sup.high * 1.004) : null,
    invalidation: sup ? bStop : null,
    targets: sup ? [price + (price - bStop), resistance ? zoneMid(resistance) : price + 2 * (price - bStop)] : [],
    rr: sup ? rr(price, bStop, price + 2 * (price - bStop), "long") : null,
    conditions: bounceConds,
    ...bScore,
    active: bScore.score >= 4,
  });

  const vwapConds: Condition[] = [
    { name: "VWAP available", pass: snap.vwap != null, detail: snap.vwap != null ? snap.vwap.toFixed(2) : "Need intraday bars for a session VWAP", weight: 1 },
    { name: "Reclaim", pass: snap.vwap != null && prev.close < snap.vwap && last.close > snap.vwap, detail: "Prior close below VWAP and last close above", weight: 2 },
    { name: "Hold above", pass: snap.vwap != null && price > snap.vwap && ! (prev.close < snap.vwap && last.close > snap.vwap), detail: "Price is above session VWAP", weight: 1 },
    { name: "Volume", pass: volOk, detail: snap.relVol != null ? `${snap.relVol.toFixed(2)}×` : "n/a", weight: 1 },
  ];
  const vwScore = scoreOf(vwapConds);
  const reclaimed = vwapConds[1]!.pass;
  setups.push({
    id: "vwap-reclaim",
    name: reclaimed ? "VWAP reclaim" : price > (snap.vwap ?? Infinity) ? "Above VWAP" : "VWAP rejection watch",
    style: "intraday",
    side: reclaimed || (snap.vwap != null && price > snap.vwap) ? "long" : "watch",
    headline: reclaimed
      ? "Potential long if price holds above VWAP. A loss of VWAP invalidates the reclaim."
      : snap.vwap != null && price < snap.vwap
        ? "Price is below VWAP. A rejection setup would need a failed reclaim — not active as a long."
        : "VWAP state is informational until a reclaim prints.",
    entryLow: snap.vwap,
    entryHigh: snap.vwap != null ? snap.vwap + atrV * 0.25 : null,
    invalidation: snap.vwap != null ? snap.vwap - atrV * 0.35 : null,
    targets: snap.vwap != null ? [price + atrV, price + 2 * atrV] : [],
    rr: snap.vwap != null ? rr(Math.max(price, snap.vwap), snap.vwap - atrV * 0.35, price + 2 * atrV, "long") : null,
    conditions: vwapConds,
    ...vwScore,
    active: reclaimed && volOk,
  });

  const rsiConds: Condition[] = [
    { name: "RSI below 30", pass: snap.rsi != null && snap.rsi < 30, detail: snap.rsi != null ? snap.rsi.toFixed(1) : "n/a", weight: 2 },
    { name: "Response", pass: bullCandle, detail: bullCandle ? "Up close" : "No up close", weight: 2 },
    { name: "Not a freefall stack", pass: snap.trend.label !== "Strong downtrend", detail: snap.trend.label, weight: 1 },
  ];
  const rsiScore = scoreOf(rsiConds);
  setups.push({
    id: "rsi-mean-revert",
    name: "RSI mean reversion",
    style: "any",
    side: "long",
    headline: rsiScore.score >= 4
      ? "Potential mean-reversion long if the response candle holds. Oversold is not a buy command."
      : "RSI mean-reversion conditions are not met.",
    entryLow: price * 0.997,
    entryHigh: price * 1.003,
    invalidation: last.low - atrV * 0.25,
    targets: [price + atrV, price + 2 * atrV],
    rr: rr(price, last.low - atrV * 0.25, price + 2 * atrV, "long"),
    conditions: rsiConds,
    ...rsiScore,
    active: rsiScore.score >= 4,
  });

  const shortTrend = snap.trend.label === "Downtrend" || snap.trend.label === "Strong downtrend";
  const lostVwap = snap.vwap != null && prev.close > snap.vwap && last.close < snap.vwap;
  const breakDown = sup != null && last.close < sup.low && volStrong;
  const shortConds: Condition[] = [
    { name: "Downtrend", pass: shortTrend, detail: snap.trend.label, weight: 2 },
    { name: "Support lost or VWAP lost", pass: breakDown || lostVwap, detail: breakDown ? "Close below support with volume" : lostVwap ? "VWAP lost" : "Neither trigger", weight: 2 },
    { name: "MACD below zero", pass: snap.macdHist != null && snap.macdHist < 0, detail: snap.macdHist != null ? snap.macdHist.toFixed(2) : "n/a", weight: 1 },
    { name: "Bearish candle", pass: bearCandle, detail: bearCandle ? "Down close" : "Not a down close", weight: 1 },
  ];
  const sScore = scoreOf(shortConds);
  const sStop = (resistance ? zoneMid(resistance) : price + atrV);
  setups.push({
    id: "breakdown",
    name: breakDown ? "Breakdown" : "Bearish watch",
    style: "any",
    side: "short",
    headline: sScore.score >= 4
      ? "Potential short setup if confirmation holds. Simulated only — this is not a borrow or sell instruction."
      : "Bearish breakdown conditions are not active.",
    entryLow: price * 0.997,
    entryHigh: price * 1.002,
    invalidation: sStop,
    targets: [price - (sStop - price), price - 2 * (sStop - price)].filter((t) => t > 0),
    rr: rr(price, sStop, price - 2 * (sStop - price), "short"),
    conditions: shortConds,
    ...sScore,
    active: sScore.score >= 4,
  });

  return setups;
}

const STYLE_IDS: Record<Style, string[]> = {
  scalping: ["vwap-reclaim", "ema20-pullback", "breakout", "breakdown"],
  intraday: ["vwap-reclaim", "ema20-pullback", "breakout", "support-bounce", "breakdown", "ema-cross"],
  swing: ["ema20-pullback", "ema-cross", "breakout", "support-bounce", "rsi-mean-revert", "breakdown"],
  positional: ["ema-cross", "support-bounce", "breakout", "ema20-pullback"],
  delivery: ["ema-cross", "support-bounce", "breakout"],
  longterm: ["ema-cross", "support-bounce"],
};

export function setupsForStyle(all: Setup[], style: Style): Setup[] {
  const ids = new Set(STYLE_IDS[style]);
  return all.filter((s) => ids.has(s.id));
}

/** Causal signal for backtests. Uses only `bars` (already a prefix). Long or short. */
export function causalSignal(
  bars: Bar[],
  strategy: string,
): { side: "long" | "short"; stop: number; target: number } | null {
  if (bars.length < 60) return null;
  const closes = closesOf(bars);
  const price = closes[closes.length - 1]!;
  const e20 = ema(closes, 20);
  const e50 = ema(closes, 50);
  const e200 = ema(closes, 200);
  const a = lastNum(atr(bars, 14));
  const r = lastNum(rsi(closes, 14));
  const i = bars.length - 1;
  const ema20 = e20[i];
  const ema50 = e50[i];
  const ema200 = e200[i];
  const prev20 = e20[i - 1];
  const prev50 = e50[i - 1];
  if (ema20 == null || ema50 == null || a == null || a <= 0) return null;
  const bar = bars[i]!;

  if (strategy === "ema20-pullback") {
    const up = price > ema50 && ema20 > ema50;
    const touched = bar.low <= ema20 * 1.005 && bar.close > ema20 && bar.close > bar.open;
    if (up && touched) {
      const stop = Math.min(bar.low, ema20) - a * 0.3;
      return { side: "long", stop, target: price + 2 * (price - stop) };
    }
    return null;
  }
  if (strategy === "ema-cross") {
    if (prev20 != null && prev50 != null && prev20 <= prev50 && ema20 > ema50 && price > ema20) {
      const stop = ema50 - a * 0.25;
      return { side: "long", stop, target: price + 2 * (price - stop) };
    }
    return null;
  }
  if (strategy === "breakout-20") {
    let hh = -Infinity;
    for (let k = i - 20; k < i; k++) hh = Math.max(hh, bars[k]!.high);
    const vols = bars.slice(i - 20, i).map((b) => b.volume);
    const avg = vols.reduce((s, v) => s + v, 0) / vols.length;
    if (bar.close > hh && bar.volume > avg * 1.5) {
      const stop = hh - a * 0.2;
      return { side: "long", stop, target: price + 2 * (price - stop) };
    }
    return null;
  }
  if (strategy === "rsi-mean-revert") {
    if (r != null && r < 30 && bar.close > bar.open && ema200 != null && price > ema200 * 0.85) {
      const stop = bar.low - a * 0.25;
      return { side: "long", stop, target: price + 1.5 * (price - stop) };
    }
    return null;
  }
  if (strategy === "ema50-pullback") {
    const up = ema200 != null && price > ema200 && ema50 > ema200;
    const touched = bar.low <= ema50 * 1.006 && bar.close > ema50 && bar.close > bar.open;
    if (up && touched) {
      const stop = Math.min(bar.low, ema50) - a * 0.35;
      return { side: "long", stop, target: price + 2 * (price - stop) };
    }
    return null;
  }
  return null;
}

export const BACKTEST_STRATEGIES = [
  { id: "ema20-pullback", label: "EMA 20 pullback" },
  { id: "ema50-pullback", label: "EMA 50 pullback (above EMA 200)" },
  { id: "ema-cross", label: "EMA 20 crossing above EMA 50" },
  { id: "breakout-20", label: "20-bar high breakout with volume" },
  { id: "rsi-mean-revert", label: "RSI below 30 response" },
] as const;
