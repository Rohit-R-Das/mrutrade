import type { Bar } from "./types";
import { adx, ema, lastNum, closesOf } from "./indicators";
import { swingStructure } from "./levels";

export type TrendLabel =
  | "Strong uptrend"
  | "Uptrend"
  | "Sideways"
  | "Downtrend"
  | "Strong downtrend"
  | "Unclear";

export type TrendRead = {
  label: TrendLabel;
  reasons: string[];
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  adx: number | null;
};

export function readTrend(bars: Bar[]): TrendRead {
  const closes = closesOf(bars);
  const e20 = lastNum(ema(closes, 20));
  const e50 = lastNum(ema(closes, 50));
  const e200 = lastNum(ema(closes, 200));
  const adxV = lastNum(adx(bars, 14).adx);
  const price = closes[closes.length - 1] ?? null;
  const structure = swingStructure(bars);
  const reasons: string[] = [];
  if (price == null) {
    return { label: "Unclear", reasons: ["Not enough closes to classify a trend."], ema20: e20, ema50: e50, ema200: e200, adx: adxV };
  }
  if (e20 != null && e50 != null && e200 != null) {
    if (e20 > e50 && e50 > e200) reasons.push("EMA stack is 20 > 50 > 200.");
    else if (e20 < e50 && e50 < e200) reasons.push("EMA stack is 20 < 50 < 200.");
    else reasons.push("EMAs are mixed — no clean 20/50/200 stack.");
  } else reasons.push("One or more EMAs are not available yet on this history.");
  if (e20 != null) reasons.push(price >= e20 ? "Last close is at or above EMA 20." : "Last close is below EMA 20.");
  if (structure.higherHighs && structure.higherLows) reasons.push("Recent swings print higher highs and higher lows.");
  if (structure.lowerHighs && structure.lowerLows) reasons.push("Recent swings print lower highs and lower lows.");
  if (adxV != null) reasons.push(`ADX(14) is ${adxV.toFixed(1)} — ${adxV >= 25 ? "trend strength is elevated" : "trend strength is muted"}.`);
  else reasons.push("ADX is not available on this sample.");

  let label: TrendLabel = "Unclear";
  const stackedUp = e20 != null && e50 != null && e200 != null && price > e20 && e20 > e50 && e50 > e200;
  const stackedDown = e20 != null && e50 != null && e200 != null && price < e20 && e20 < e50 && e50 < e200;
  const upBias = (e50 != null && price > e50 && e20 != null && e20 >= e50) || (structure.higherHighs && structure.higherLows);
  const downBias = (e50 != null && price < e50 && e20 != null && e20 <= e50) || (structure.lowerHighs && structure.lowerLows);

  if (stackedUp && (adxV == null || adxV >= 22) && (structure.higherHighs || structure.higherLows)) label = "Strong uptrend";
  else if (stackedDown && (adxV == null || adxV >= 22) && (structure.lowerHighs || structure.lowerLows)) label = "Strong downtrend";
  else if (upBias && !downBias) label = "Uptrend";
  else if (downBias && !upBias) label = "Downtrend";
  else if (adxV != null && adxV < 20) label = "Sideways";
  else if (!upBias && !downBias) label = "Sideways";
  else label = "Unclear";

  reasons.unshift(`Classification: ${label}. Rules use EMA structure, swing structure and ADX — not a forecast.`);
  return { label, reasons, ema20: e20, ema50: e50, ema200: e200, adx: adxV };
}
