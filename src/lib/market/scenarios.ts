import type { Bar } from "./types";

export type WindowStats = {
  years: number;
  label: string;
  start: number | null;
  end: number | null;
  absolutePct: number | null;
  cagr: number | null;
  maxDrawdownPct: number | null;
  volPct: number | null;
  bars: number;
  note: string;
};

function sliceYears(bars: Bar[], years: number): Bar[] {
  if (!bars.length) return [];
  const end = bars[bars.length - 1]!.time;
  const start = end - years * 365.25 * 24 * 3600;
  return bars.filter((b) => b.time >= start);
}

export function windowStats(bars: Bar[], years: number, label: string): WindowStats {
  const slice = sliceYears(bars, years);
  if (slice.length < 20) {
    return {
      years,
      label,
      start: slice[0]?.close ?? null,
      end: slice.length ? slice[slice.length - 1]!.close : null,
      absolutePct: null,
      cagr: null,
      maxDrawdownPct: null,
      volPct: null,
      bars: slice.length,
      note: "Insufficient history in the loaded series for this window.",
    };
  }
  const start = slice[0]!.close;
  const end = slice[slice.length - 1]!.close;
  const spanYears = (slice[slice.length - 1]!.time - slice[0]!.time) / (365.25 * 24 * 3600);
  const absolutePct = ((end - start) / start) * 100;
  const cagr = spanYears > 0.2 ? (Math.pow(end / start, 1 / spanYears) - 1) * 100 : null;
  let peak = slice[0]!.close;
  let maxDd = 0;
  const rets: number[] = [];
  for (let i = 0; i < slice.length; i++) {
    peak = Math.max(peak, slice[i]!.close);
    maxDd = Math.min(maxDd, ((slice[i]!.close - peak) / peak) * 100);
    if (i > 0 && slice[i - 1]!.close > 0) rets.push(slice[i]!.close / slice[i - 1]!.close - 1);
  }
  const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / rets.length);
  return {
    years,
    label,
    start,
    end,
    absolutePct,
    cagr,
    maxDrawdownPct: maxDd,
    volPct: sd * Math.sqrt(252) * 100,
    bars: slice.length,
    note: "Price statistics from split-adjusted closes. Not total return (dividends are not reinvested).",
  };
}

export function historicalScenarios(bars: Bar[], horizonDays: number) {
  if (bars.length < horizonDays + 30) {
    return { error: "Not enough history to build rolling scenarios for this horizon." as const };
  }
  const rets: number[] = [];
  for (let i = 0; i + horizonDays < bars.length; i += Math.max(5, Math.floor(horizonDays / 4))) {
    const a = bars[i]!.close;
    const b = bars[i + horizonDays]!.close;
    if (a > 0) rets.push(b / a - 1);
  }
  if (rets.length < 12) return { error: "Fewer than 12 independent windows — scenario withheld." as const };
  rets.sort((a, b) => a - b);
  const q = (p: number) => rets[Math.min(rets.length - 1, Math.max(0, Math.floor(p * (rets.length - 1))))]!;
  const price = bars[bars.length - 1]!.close;
  const bear = q(0.2);
  const base = q(0.5);
  const bull = q(0.8);
  return {
    samples: rets.length,
    horizonDays,
    price,
    bear: [price * (1 + bear * 0.9), price * (1 + bear)] as [number, number],
    base: [price * (1 + base * 0.95), price * (1 + Math.max(base, base * 1.05))] as [number, number],
    bull: [price * (1 + bull), price * (1 + bull * 1.08)] as [number, number],
    note: "Ranges come from the 20th, 50th and 80th percentile of overlapping historical windows on this symbol. They are not forecasts and not a single target price.",
  };
}

export type ValuationInput = {
  price: number;
  eps: number | null;
  book: number | null;
  ebitdaCr: number | null;
  netDebtCr: number | null;
  sharesCr: number | null;
  years: number;
  growthBear: number;
  growthBase: number;
  growthBull: number;
  peBear: number;
  peBase: number;
  peBull: number;
  pbBear: number | null;
  pbBase: number | null;
  pbBull: number | null;
  evEbitda: number | null;
  pegGrowth: number | null;
};

export type MethodRow = {
  method: string;
  bear: string;
  base: string;
  bull: string;
  usable: boolean;
  assumption: string;
};

function band(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const lo = n * 0.97;
  const hi = n * 1.03;
  return `${lo.toFixed(1)}–${hi.toFixed(1)}`;
}

export function valuationMethods(input: ValuationInput): MethodRow[] {
  const g = (rate: number) => Math.pow(1 + rate / 100, input.years);
  const pe = (eps: number, multiple: number, growth: number) => eps * g(growth) * multiple;
  const rows: MethodRow[] = [];
  if (input.eps != null && input.eps > 0 && input.peBear > 0) {
    rows.push({
      method: "P/E",
      bear: band(pe(input.eps, input.peBear, input.growthBear)),
      base: band(pe(input.eps, input.peBase, input.growthBase)),
      bull: band(pe(input.eps, input.peBull, input.growthBull)),
      usable: true,
      assumption: `Your EPS ${input.eps} grown for ${input.years}y at ${input.growthBear}/${input.growthBase}/${input.growthBull}% and multiplied by P/E ${input.peBear}/${input.peBase}/${input.peBull}. Not averaged with other methods.`,
    });
  } else {
    rows.push({
      method: "P/E",
      bear: "—",
      base: "—",
      bull: "—",
      usable: false,
      assumption: "Enter a current EPS from filings. mRuTrade does not invent earnings.",
    });
  }
  if (input.eps != null && input.pegGrowth && input.pegGrowth > 0 && input.peBase > 0) {
    const peg = input.peBase / input.pegGrowth;
    rows.push({
      method: "PEG (diagnostic)",
      bear: "—",
      base: peg.toFixed(2),
      bull: "—",
      usable: true,
      assumption: `PEG = your base P/E (${input.peBase}) / growth (${input.pegGrowth}). This is a ratio, not a price target.`,
    });
  } else {
    rows.push({
      method: "PEG (diagnostic)",
      bear: "—",
      base: "—",
      bull: "—",
      usable: false,
      assumption: "Needs your EPS-linked P/E and a growth rate you supply.",
    });
  }
  if (input.book != null && input.book > 0 && input.pbBase) {
    rows.push({
      method: "Price / book",
      bear: input.pbBear ? band(input.book * input.pbBear) : "—",
      base: band(input.book * input.pbBase),
      bull: input.pbBull ? band(input.book * input.pbBull) : "—",
      usable: true,
      assumption: "Book value per share is your input, times the P/B multiples you set. No growth is applied.",
    });
  } else {
    rows.push({
      method: "Price / book",
      bear: "—",
      base: "—",
      bull: "—",
      usable: false,
      assumption: "Enter book value per share and P/B multiples. They are not estimated.",
    });
  }
  if (
    input.ebitdaCr != null &&
    input.sharesCr != null &&
    input.sharesCr > 0 &&
    input.evEbitda != null &&
    input.netDebtCr != null
  ) {
    const equity = input.ebitdaCr * input.evEbitda - input.netDebtCr;
    const px = equity / input.sharesCr;
    rows.push({
      method: "EV / EBITDA",
      bear: "—",
      base: band(px),
      bull: "—",
      usable: true,
      assumption: `Equity value = EBITDA × ${input.evEbitda} − net debt, divided by share count. Single multiple you entered. Figures must be in ₹ crore and crore shares.`,
    });
  } else {
    rows.push({
      method: "EV / EBITDA",
      bear: "—",
      base: "—",
      bull: "—",
      usable: false,
      assumption: "Needs EBITDA (₹ cr), net debt (₹ cr), shares (crore) and an EV/EBITDA multiple you choose. No DCF is implied.",
    });
  }
  rows.push({
    method: "DCF",
    bear: "—",
    base: "—",
    bull: "—",
    usable: false,
    assumption: "A DCF is withheld unless a full cash-flow series is supplied by a fundamentals provider. None is connected, so no discounted value is shown.",
  });
  return rows;
}
