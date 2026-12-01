import type { Bar } from "./types";

export function last<T>(arr: T[]): T | undefined {
  return arr.length ? arr[arr.length - 1] : undefined;
}

export function lastNum(arr: (number | null)[]): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    const v = arr[i];
    if (v != null && Number.isFinite(v)) return v;
  }
  return null;
}

export function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (values.length < period || period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i]!;
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rsi(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgG = gain / period;
  let avgL = loss / period;
  const pack = (g: number, l: number) => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
  out[period] = pack(avgG, avgL);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgG = (avgG * (period - 1) + g) / period;
    avgL = (avgL * (period - 1) + l) / period;
    out[i] = pack(avgG, avgL);
  }
  return out;
}

export function stdev(values: number[]): number {
  if (values.length === 0) return 0;
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  const v = values.reduce((a, b) => a + (b - m) ** 2, 0) / values.length;
  return Math.sqrt(v);
}

export function bollinger(closes: number[], period = 20, mult = 2) {
  const mid = sma(closes, period);
  const upper: (number | null)[] = Array(closes.length).fill(null);
  const lower: (number | null)[] = Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    const sd = stdev(slice);
    const m = mid[i];
    if (m == null) continue;
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { mid, upper, lower };
}

export function tr(bars: Bar[], i: number): number {
  const b = bars[i]!;
  if (i === 0) return b.high - b.low;
  const prev = bars[i - 1]!.close;
  return Math.max(b.high - b.low, Math.abs(b.high - prev), Math.abs(b.low - prev));
}

export function atr(bars: Bar[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(bars.length).fill(null);
  if (bars.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr(bars, i);
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < bars.length; i++) {
    prev = (prev * (period - 1) + tr(bars, i)) / period;
    out[i] = prev;
  }
  return out;
}

export function wilder(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i]!;
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = (prev * (period - 1) + values[i]!) / period;
    out[i] = prev;
  }
  return out;
}

export function adx(bars: Bar[], period = 14): {
  adx: (number | null)[];
  plus: (number | null)[];
  minus: (number | null)[];
} {
  const n = bars.length;
  const plusDM: number[] = Array(n).fill(0);
  const minusDM: number[] = Array(n).fill(0);
  const trs: number[] = Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const up = bars[i]!.high - bars[i - 1]!.high;
    const down = bars[i - 1]!.low - bars[i]!.low;
    plusDM[i] = up > down && up > 0 ? up : 0;
    minusDM[i] = down > up && down > 0 ? down : 0;
    trs[i] = tr(bars, i);
  }
  const smTR = wilder(trs, period);
  const smP = wilder(plusDM, period);
  const smM = wilder(minusDM, period);
  const plus: (number | null)[] = Array(n).fill(null);
  const minus: (number | null)[] = Array(n).fill(null);
  const dx: number[] = Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const t = smTR[i];
    const p = smP[i];
    const m = smM[i];
    if (t == null || p == null || m == null || t === 0) continue;
    plus[i] = (100 * p) / t;
    minus[i] = (100 * m) / t;
    const d = plus[i]! + minus[i]!;
    dx[i] = d === 0 ? 0 : (100 * Math.abs(plus[i]! - minus[i]!)) / d;
  }
  return { adx: wilder(dx, period), plus, minus };
}

export function stochastic(bars: Bar[], period = 14, smooth = 3) {
  const k: (number | null)[] = Array(bars.length).fill(null);
  for (let i = period - 1; i < bars.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      hh = Math.max(hh, bars[j]!.high);
      ll = Math.min(ll, bars[j]!.low);
    }
    const den = hh - ll;
    k[i] = den === 0 ? 50 : (100 * (bars[i]!.close - ll)) / den;
  }
  const filled = k.map((v) => v ?? 0);
  const dRaw = sma(filled, smooth);
  const d = dRaw.map((v, i) => (k[i] == null ? null : v));
  return { k, d };
}

export function obv(bars: Bar[]): number[] {
  const out: number[] = Array(bars.length).fill(0);
  for (let i = 1; i < bars.length; i++) {
    const dir =
      bars[i]!.close > bars[i - 1]!.close ? 1 : bars[i]!.close < bars[i - 1]!.close ? -1 : 0;
    out[i] = out[i - 1]! + dir * bars[i]!.volume;
  }
  return out;
}

export function macd(closes: number[], fast = 12, slow = 26, signal = 9) {
  const emaF = ema(closes, fast);
  const emaS = ema(closes, slow);
  const line: (number | null)[] = closes.map((_, i) => {
    const a = emaF[i];
    const b = emaS[i];
    if (a == null || b == null) return null;
    return a - b;
  });
  const compact: number[] = [];
  const index: number[] = [];
  line.forEach((v, i) => {
    if (v != null) {
      compact.push(v);
      index.push(i);
    }
  });
  const sigCompact = ema(compact, signal);
  const sig: (number | null)[] = Array(closes.length).fill(null);
  const hist: (number | null)[] = Array(closes.length).fill(null);
  sigCompact.forEach((v, j) => {
    const i = index[j]!;
    sig[i] = v;
    if (v != null && line[i] != null) hist[i] = line[i]! - v;
  });
  return { line, signal: sig, hist };
}

/** Session VWAP reset each IST day. Not a weekly anchored VWAP. */
export function vwap(bars: Bar[]): (number | null)[] {
  const out: (number | null)[] = Array(bars.length).fill(null);
  let cumPV = 0;
  let cumV = 0;
  let day = "";
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]!;
    const ist = new Date(b.time * 1000 + 5.5 * 3600 * 1000);
    const key = `${ist.getUTCFullYear()}-${ist.getUTCMonth()}-${ist.getUTCDate()}`;
    if (key !== day) {
      day = key;
      cumPV = 0;
      cumV = 0;
    }
    const typical = (b.high + b.low + b.close) / 3;
    cumPV += typical * b.volume;
    cumV += b.volume;
    out[i] = cumV > 0 ? cumPV / cumV : i > 0 ? out[i - 1] : typical;
  }
  return out;
}

export function supertrend(bars: Bar[], period = 10, mult = 3) {
  const a = atr(bars, period);
  const line: (number | null)[] = Array(bars.length).fill(null);
  const dir: (1 | -1 | null)[] = Array(bars.length).fill(null);
  let prevUb = 0;
  let prevLb = 0;
  let prevDir: 1 | -1 = 1;
  for (let i = 0; i < bars.length; i++) {
    const atrV = a[i];
    if (atrV == null) continue;
    const hl2 = (bars[i]!.high + bars[i]!.low) / 2;
    const basicUb = hl2 + mult * atrV;
    const basicLb = hl2 - mult * atrV;
    const finalUb = i === 0 || basicUb < prevUb || bars[i - 1]!.close > prevUb ? basicUb : prevUb;
    const finalLb = i === 0 || basicLb > prevLb || bars[i - 1]!.close < prevLb ? basicLb : prevLb;
    let d: 1 | -1 = prevDir;
    if (prevDir === 1 && bars[i]!.close < finalLb) d = -1;
    else if (prevDir === -1 && bars[i]!.close > finalUb) d = 1;
    dir[i] = d;
    line[i] = d === 1 ? finalLb : finalUb;
    prevUb = finalUb;
    prevLb = finalLb;
    prevDir = d;
  }
  return { line, dir };
}

export type Pivots = {
  p: number;
  r1: number;
  r2: number;
  r3: number;
  s1: number;
  s2: number;
  s3: number;
};

export function floorPivots(bar: Bar): Pivots {
  const p = (bar.high + bar.low + bar.close) / 3;
  return {
    p,
    r1: 2 * p - bar.low,
    s1: 2 * p - bar.high,
    r2: p + (bar.high - bar.low),
    s2: p - (bar.high - bar.low),
    r3: bar.high + 2 * (p - bar.low),
    s3: bar.low - 2 * (bar.high - p),
  };
}

export function closesOf(bars: Bar[]): number[] {
  return bars.map((b) => b.close);
}

export function aggregateBars(bars: Bar[], n: number): Bar[] {
  if (n <= 1) return bars;
  const out: Bar[] = [];
  for (let i = 0; i < bars.length; i += n) {
    const slice = bars.slice(i, i + n);
    if (!slice.length) continue;
    const lastBar = slice[slice.length - 1]!;
    out.push({
      time: slice[0]!.time,
      open: slice[0]!.open,
      high: Math.max(...slice.map((b) => b.high)),
      low: Math.min(...slice.map((b) => b.low)),
      close: lastBar.close,
      volume: slice.reduce((a, b) => a + b.volume, 0),
    });
  }
  return out;
}
