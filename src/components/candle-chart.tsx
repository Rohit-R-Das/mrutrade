import { useEffect, useMemo, useRef, useState } from "react";
import type { AutoscaleInfo, CreatePriceLineOptions, IChartApi, IPriceLine, ISeriesApi, SeriesMarker, UTCTimestamp } from "lightweight-charts";
import type { Bar } from "@/lib/market/types";
import { bollinger, ema, supertrend, vwap } from "@/lib/market/indicators";
import { buildSetups, snapshot, type Setup } from "@/lib/market/setups";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";

type Tool = "cross" | "hline" | "measure" | "alert";

export type ChartPlan = {
  id: string;
  name: string;
  side: "long" | "short" | "watch";
  active: boolean;
  entryLow: number | null;
  entryHigh: number | null;
  invalidation: number | null;
  targets: number[];
};

export type ChartZone = {
  low: number;
  high: number;
  kind: "support" | "resistance";
  label: string;
};

type Plot = {
  createPriceLine: (opts: CreatePriceLineOptions) => IPriceLine;
  removePriceLine: (line: IPriceLine) => void;
  setMarkers: (markers: SeriesMarker<UTCTimestamp>[]) => void;
  priceToCoordinate: (price: number) => number | null;
  coordinateToPrice: (coordinate: number) => number | null;
  applyOptions: (options: {
    autoscaleInfoProvider?: ((base: () => AutoscaleInfo | null) => AutoscaleInfo | null) | undefined;
  }) => void;
};

type ChartApi = {
  chart: IChartApi;
  series: Plot;
  host: HTMLDivElement;
  lineStyle: { Solid: number; Dashed: number; Dotted: number };
};

type Marks = { entry: boolean; t1: boolean; t2: boolean; stop: boolean; zones: boolean };

type LevelDraft = {
  entryLow: string;
  entryHigh: string;
  stop: string;
  t1: string;
  t2: string;
};

type Props = {
  bars: Bar[];
  daily: boolean;
  onAlert?: (price: number) => void;
  /** Setups to mark. When omitted, the chart scores the loaded bars itself. */
  plans?: ChartPlan[];
  zones?: ChartZone[];
  planId?: string | null;
  onPlanId?: (id: string) => void;
};

export function toChartPlan(setup: Setup): ChartPlan {
  return {
    id: setup.id,
    name: setup.name,
    side: setup.side,
    active: setup.active,
    entryLow: setup.entryLow,
    entryHigh: setup.entryHigh,
    invalidation: setup.invalidation,
    targets: setup.targets.slice(0, 2),
  };
}

export function chartZonesFrom(
  snap: { supports: { low: number; high: number }[]; resistances: { low: number; high: number }[] } | null,
): ChartZone[] {
  if (!snap) return [];
  return [
    ...snap.supports.slice(0, 2).map((z, i) => ({
      low: z.low,
      high: z.high,
      kind: "support" as const,
      label: snap.supports.length > 1 ? `Support ${i + 1}` : "Support",
    })),
    ...snap.resistances.slice(0, 2).map((z, i) => ({
      low: z.low,
      high: z.high,
      kind: "resistance" as const,
      label: snap.resistances.length > 1 ? `Resistance ${i + 1}` : "Resistance",
    })),
  ];
}

function money(n: number | null | undefined) {
  return n != null && Number.isFinite(n) ? String(Math.round(n * 100) / 100) : "";
}

function parseLevel(raw: string): number | null {
  const n = Number(raw);
  return raw.trim() !== "" && Number.isFinite(n) ? n : null;
}

function draftFrom(plan: ChartPlan): LevelDraft {
  return {
    entryLow: money(plan.entryLow),
    entryHigh: money(plan.entryHigh),
    stop: money(plan.invalidation),
    t1: money(plan.targets[0] ?? null),
    t2: money(plan.targets[1] ?? null),
  };
}

function inkFor(color: string) {
  const c = color.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(c)) return "#1a1408";
  const r = parseInt(c.slice(1, 3), 16);
  const g = parseInt(c.slice(3, 5), 16);
  const b = parseInt(c.slice(5, 7), 16);
  const y = (r * 299 + g * 587 + b * 114) / 1000;
  return y > 150 ? "#1a1408" : "#f6f3ea";
}

function withAlpha(color: string, alpha: number) {
  const c = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) {
    const r = parseInt(c.slice(1, 3), 16);
    const g = parseInt(c.slice(3, 5), 16);
    const b = parseInt(c.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return c;
}

function liveRr(side: ChartPlan["side"], entryLow: number | null, entryHigh: number | null, stop: number | null, target: number | null) {
  if (entryLow == null || entryHigh == null || stop == null || target == null) return null;
  const entry = (entryLow + entryHigh) / 2;
  const short = side === "short";
  const risk = short ? stop - entry : entry - stop;
  const reward = short ? entry - target : target - entry;
  if (risk <= 0 || reward <= 0) return null;
  return reward / risk;
}

export function CandleChart({ bars, daily, onAlert, plans: plansProp, zones: zonesProp, planId, onPlanId }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const apiRef = useRef<ChartApi | null>(null);
  const [ready, setReady] = useState(0);
  const [type, setType] = useState<"candle" | "line" | "area" | "ohlc">("candle");
  const [tool, setTool] = useState<Tool>("cross");
  const [flags, setFlags] = useState({ ema20: true, ema50: true, ema200: false, bb: false, vwap: false, super: false, volume: true });
  const [marks, setMarks] = useState<Marks>({ entry: true, t1: true, t2: true, stop: true, zones: true });
  const [measure, setMeasure] = useState<string | null>(null);
  const [lines, setLines] = useState<number[]>([]);
  const [localId, setLocalId] = useState<string | null>(null);
  const toolRef = useRef(tool);
  const measureRef = useRef<number | null>(null);
  const alertRef = useRef(onAlert);
  toolRef.current = tool;
  alertRef.current = onAlert;

  const plansKey = plansProp
    ? plansProp.map((p) => [p.id, p.name, p.side, Number(p.active), p.entryLow, p.entryHigh, p.invalidation, p.targets.join(",")].join(":")).join("|")
    : "";
  const zonesKey = zonesProp ? zonesProp.map((z) => [z.kind, z.label, z.low, z.high].join(":")).join("|") : "";
  const plansRef = useRef(plansProp);
  const zonesRef = useRef(zonesProp);
  plansRef.current = plansProp;
  zonesRef.current = zonesProp;
  const derived = useMemo(() => {
    const givenPlans = plansRef.current;
    const givenZones = zonesRef.current;
    if (givenPlans && givenZones) return { plans: givenPlans, zones: givenZones };
    const snap = bars.length ? snapshot(bars) : null;
    return {
      plans: givenPlans ?? (snap ? buildSetups(bars, snap).map(toChartPlan) : []),
      zones: givenZones ?? chartZonesFrom(snap),
    };
  }, [bars, plansKey, zonesKey]);
  const plans = derived.plans;
  const zones = derived.zones;
  const activeId =
    (planId && plans.some((p) => p.id === planId) ? planId : null) ??
    (localId && plans.some((p) => p.id === localId) ? localId : null) ??
    plans.find((p) => p.active)?.id ??
    plans[0]?.id ??
    null;
  const plan = plans.find((p) => p.id === activeId) ?? null;
  const planKey = plan
    ? `${plan.id}:${plan.side}:${plan.entryLow}:${plan.entryHigh}:${plan.invalidation}:${plan.targets.join(",")}`
    : "";
  const [draft, setDraft] = useState<LevelDraft | null>(null);
  const [synced, setSynced] = useState("");
  if (planKey !== synced) {
    setSynced(planKey);
    setDraft(plan ? draftFrom(plan) : null);
  }

  const entryLow = marks.entry ? parseLevel(draft?.entryLow ?? "") : null;
  const entryHigh = marks.entry ? parseLevel(draft?.entryHigh ?? "") : null;
  const stop = marks.stop ? parseLevel(draft?.stop ?? "") : null;
  const t1 = marks.t1 ? parseLevel(draft?.t1 ?? "") : null;
  const t2 = marks.t2 ? parseLevel(draft?.t2 ?? "") : null;
  const rr1 = liveRr(plan?.side ?? "long", parseLevel(draft?.entryLow ?? ""), parseLevel(draft?.entryHigh ?? ""), parseLevel(draft?.stop ?? ""), parseLevel(draft?.t1 ?? ""));
  const rr2 = liveRr(plan?.side ?? "long", parseLevel(draft?.entryLow ?? ""), parseLevel(draft?.entryHigh ?? ""), parseLevel(draft?.stop ?? ""), parseLevel(draft?.t2 ?? ""));

  useEffect(() => {
    const el = host.current;
    if (!el || bars.length < 2) return;
    let dead = false;
    let chart: { remove: () => void } | null = null;
    void (async () => {
      const lc = await import("lightweight-charts");
      if (dead || !host.current) return;
      const css = getComputedStyle(document.documentElement);
      const pick = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
      const bg = pick("--mr-surface", "#151c19");
      const fg = pick("--mr-muted", "#8ea097");
      const grid = pick("--mr-border", "#2a3832");
      const up = pick("--mr-up", "#3dbe86");
      const down = pick("--mr-down", "#e26962");
      const brass = pick("--mr-brass", "#c6a15b");
      const c = lc.createChart(host.current, {
        autoSize: true,
        layout: { background: { type: lc.ColorType.Solid, color: bg }, textColor: fg, fontFamily: "IBM Plex Sans, sans-serif" },
        grid: { vertLines: { color: grid }, horzLines: { color: grid } },
        crosshair: { mode: lc.CrosshairMode.Normal },
        rightPriceScale: { borderColor: grid },
        timeScale: { borderColor: grid, timeVisible: !daily, secondsVisible: false },
        localization: {
          timeFormatter: (time: number) =>
            new Intl.DateTimeFormat("en-IN", {
              timeZone: "Asia/Kolkata",
              day: "2-digit",
              month: "short",
              ...(daily ? { year: "2-digit" } : { hour: "2-digit", minute: "2-digit" }),
            }).format(new Date(time * 1000)),
        },
      });
      chart = c;
      const data = bars.map((b) => ({
        time: b.time as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }));
      let series: ISeriesApi<"Candlestick" | "Line" | "Area" | "Bar">;
      if (type === "line") series = c.addLineSeries({ color: brass, lineWidth: 2 });
      else if (type === "area") series = c.addAreaSeries({ lineColor: brass, topColor: "rgba(198,161,91,0.35)", bottomColor: "rgba(198,161,91,0.02)" });
      else if (type === "ohlc") series = c.addBarSeries({ upColor: up, downColor: down });
      else series = c.addCandlestickSeries({ upColor: up, downColor: down, borderVisible: false, wickUpColor: up, wickDownColor: down });
      if (type === "line" || type === "area") series.setData(data.map((d) => ({ time: d.time, value: d.close })));
      else series.setData(data);
      series.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: flags.volume ? 0.22 : 0.08 } });

      const closes = bars.map((b) => b.close);
      const addLine = (values: (number | null)[], color: string, width = 1) => {
        const s = c.addLineSeries({ color, lineWidth: width as 1 | 2, priceLineVisible: false, lastValueVisible: false });
        s.setData(
          bars
            .map((b, i) => (values[i] == null ? null : { time: b.time as UTCTimestamp, value: values[i]! }))
            .filter((x): x is { time: UTCTimestamp; value: number } => !!x),
        );
      };
      if (flags.ema20) addLine(ema(closes, 20), brass, 1);
      if (flags.ema50) addLine(ema(closes, 50), "#7eb6ff", 1);
      if (flags.ema200) addLine(ema(closes, 200), "#d7e0da", 2);
      if (flags.bb) {
        const bb = bollinger(closes);
        addLine(bb.upper, down);
        addLine(bb.lower, up);
      }
      if (flags.vwap) addLine(vwap(bars), "#e7c98a");
      if (flags.super) addLine(supertrend(bars).line, "#c084fc");
      if (flags.volume) {
        const vol = c.addHistogramSeries({ priceScaleId: "vol", priceFormat: { type: "volume" }, color: up });
        vol.setData(bars.map((b) => ({ time: b.time as UTCTimestamp, value: b.volume, color: b.close >= b.open ? up : down })));
        c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      }
      for (const price of lines) {
        series.createPriceLine({ price, color: brass, lineWidth: 1, lineStyle: lc.LineStyle.Dashed, title: "Level" });
      }
      c.timeScale().fitContent();
      c.subscribeClick((param) => {
        if (!param.point) return;
        const price = series.coordinateToPrice(param.point.y);
        if (price == null) return;
        const mode = toolRef.current;
        if (mode === "hline") setLines((prev) => [...prev, price]);
        if (mode === "alert") alertRef.current?.(price);
        if (mode === "measure") {
          if (measureRef.current == null) {
            measureRef.current = price;
            setMeasure(`First price ${price.toFixed(2)}. Click a second price.`);
          } else {
            const a = measureRef.current;
            const diff = price - a;
            const pct = a ? (diff / a) * 100 : 0;
            setMeasure(`${a.toFixed(2)} → ${price.toFixed(2)} · ${diff >= 0 ? "+" : ""}${diff.toFixed(2)} · ${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`);
            measureRef.current = null;
          }
        }
      });
      if (dead || !host.current) {
        c.remove();
        return;
      }
      apiRef.current = {
        chart: c,
        series,
        host: host.current,
        lineStyle: { Solid: lc.LineStyle.Solid, Dashed: lc.LineStyle.Dashed, Dotted: lc.LineStyle.Dotted },
      };
      setReady((n) => n + 1);
    })();
    return () => {
      dead = true;
      apiRef.current = null;
      chart?.remove();
    };
  }, [bars, type, flags, lines, daily]);

  useEffect(() => {
    const api = apiRef.current;
    const svg = svgRef.current;
    if (!api || !svg || !ready) {
      svg?.replaceChildren();
      return;
    }
    let cancelled = false;
    const { chart, series, host: plotHost, lineStyle } = api;
    const priceLines: IPriceLine[] = [];
    const css = getComputedStyle(document.documentElement);
    const pick = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    const up = pick("--mr-up", "#3dbe86");
    const down = pick("--mr-down", "#e26962");
    const brass = pick("--mr-brass", "#c6a15b");
    const extras: number[] = [];

    const addPrice = (price: number | null, color: string, title: string, style: number, width: 1 | 2 | 3 | 4) => {
      if (price == null || !Number.isFinite(price)) return;
      extras.push(price);
      try {
        priceLines.push(series.createPriceLine({ price, color, lineWidth: width, lineStyle: style, axisLabelVisible: true, title }));
      } catch {
        /* chart already disposed */
      }
    };

    const low = entryLow;
    const high = entryHigh;
    if (marks.entry && low != null && high != null && Math.abs(high - low) <= Math.abs(low) * 0.0004) {
      addPrice(low, brass, "Entry", lineStyle.Solid, 2);
    } else if (marks.entry) {
      addPrice(low, brass, "Entry low", lineStyle.Solid, 2);
      addPrice(high, brass, "Entry high", lineStyle.Solid, 2);
    }
    addPrice(stop, down, "Invalidation", lineStyle.Dashed, 2);
    addPrice(t1, up, "Target 1", lineStyle.Solid, 2);
    addPrice(t2, up, "Target 2", lineStyle.Dashed, 2);
    if (marks.zones) {
      for (const zone of zones) {
        const mid = (zone.low + zone.high) / 2;
        addPrice(mid, zone.kind === "support" ? up : down, zone.label, lineStyle.Dotted, 1);
        extras.push(zone.low, zone.high);
      }
    }

    try {
      series.applyOptions({
        autoscaleInfoProvider: (original) => {
          const res = original();
          if (!res || !extras.length) return res;
          for (const price of extras) {
            if (price < res.priceRange.minValue) res.priceRange.minValue = price;
            if (price > res.priceRange.maxValue) res.priceRange.maxValue = price;
          }
          const pad = (res.priceRange.maxValue - res.priceRange.minValue) * 0.06 || Math.abs(res.priceRange.maxValue) * 0.01;
          res.priceRange.minValue -= pad;
          res.priceRange.maxValue += pad;
          return res;
        },
      });
    } catch {
      /* ignore */
    }

    const last = bars[bars.length - 1];
    if (marks.entry && last && plan) {
      const short = plan.side === "short";
      const watch = plan.side === "watch";
      try {
        series.setMarkers([
          {
            time: last.time as UTCTimestamp,
            position: short ? "aboveBar" : "belowBar",
            shape: short ? "arrowDown" : watch ? "circle" : "arrowUp",
            color: short ? down : watch ? brass : up,
            text: short ? "Short" : watch ? "Watch" : "Long",
            size: 1,
          },
        ]);
      } catch {
        /* ignore */
      }
    } else {
      try {
        series.setMarkers([]);
      } catch {
        /* ignore */
      }
    }

    const paint = () => {
      if (cancelled) return;
      svg.replaceChildren();
      const canvas = plotHost.querySelector("canvas");
      const hostBox = plotHost.getBoundingClientRect();
      const paneTop = canvas ? canvas.getBoundingClientRect().top - hostBox.top : 0;
      const plotW = chart.timeScale().width();
      const yOf = (price: number) => {
        const y = series.priceToCoordinate(price);
        return y == null ? null : y + paneTop;
      };
      const ns = "http://www.w3.org/2000/svg";
      const band = (a: number | null, b: number | null, fill: string) => {
        if (a == null || b == null) return null;
        const y1 = yOf(a);
        const y2 = yOf(b);
        if (y1 == null || y2 == null) return null;
        const rect = document.createElementNS(ns, "rect");
        rect.setAttribute("x", "0");
        rect.setAttribute("y", String(Math.min(y1, y2)));
        rect.setAttribute("width", String(Math.max(plotW, 0)));
        rect.setAttribute("height", String(Math.max(Math.abs(y2 - y1), 2)));
        rect.setAttribute("fill", fill);
        svg.appendChild(rect);
        return (y1 + y2) / 2;
      };
      const pending: { y: number; text: string; fill: string }[] = [];
      if (marks.entry) {
        const mid = band(low, high ?? low, withAlpha(brass, 0.18));
        if (mid != null && low != null) {
          const label = high != null && Math.abs(high - low) > Math.abs(low) * 0.0004
            ? `Entry ${inr(Math.min(low, high))}–${inr(Math.max(low, high))}`
            : `Entry ${inr(low)}`;
          pending.push({ y: mid, text: label, fill: brass });
        }
      }
      if (marks.zones) {
        for (const zone of zones) band(zone.low, zone.high, withAlpha(zone.kind === "support" ? up : down, 0.12));
      }
      const pin = (price: number | null, text: string, fill: string) => {
        if (price == null) return;
        const y = yOf(price);
        if (y == null) return;
        pending.push({ y, text, fill });
      };
      pin(stop, stop != null ? `Invalidation ${inr(stop)}` : "", down);
      pin(t1, t1 != null ? `Target 1 ${inr(t1)}` : "", up);
      pin(t2, t2 != null ? `Target 2 ${inr(t2)}` : "", up);

      const sorted = pending.filter((p) => p.text).sort((a, b) => a.y - b.y);
      let lastY = -999;
      for (const item of sorted) {
        let y = item.y;
        if (y - lastY < 18) y = lastY + 18;
        lastY = y;
        const width = Math.min(plotW - 12, Math.max(72, item.text.length * 6.4 + 14));
        const g = document.createElementNS(ns, "g");
        const rect = document.createElementNS(ns, "rect");
        rect.setAttribute("x", "8");
        rect.setAttribute("y", String(y - 9));
        rect.setAttribute("width", String(width));
        rect.setAttribute("height", "18");
        rect.setAttribute("rx", "2");
        rect.setAttribute("fill", item.fill);
        const text = document.createElementNS(ns, "text");
        text.setAttribute("x", "14");
        text.setAttribute("y", String(y + 4));
        text.setAttribute("fill", inkFor(item.fill));
        text.setAttribute("font-size", "11");
        text.setAttribute("font-family", "IBM Plex Sans, sans-serif");
        text.textContent = item.text;
        g.append(rect, text);
        svg.appendChild(g);
      }
    };

    chart.timeScale().subscribeVisibleLogicalRangeChange(paint);
    const ro = new ResizeObserver(() => paint());
    ro.observe(plotHost);
    plotHost.addEventListener("wheel", paint, { passive: true });
    plotHost.addEventListener("pointermove", paint);
    plotHost.addEventListener("pointerup", paint);
    const raf = requestAnimationFrame(() => requestAnimationFrame(paint));
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(paint);
      ro.disconnect();
      plotHost.removeEventListener("wheel", paint);
      plotHost.removeEventListener("pointermove", paint);
      plotHost.removeEventListener("pointerup", paint);
      for (const line of priceLines) {
        try {
          series.removePriceLine(line);
        } catch {
          /* chart disposed */
        }
      }
      try {
        series.setMarkers([]);
        series.applyOptions({ autoscaleInfoProvider: undefined });
      } catch {
        /* chart disposed */
      }
      svg.replaceChildren();
    };
  }, [ready, marks, entryLow, entryHigh, stop, t1, t2, zones, plan, bars]);

  const btn = "min-h-9 rounded-sm border border-border px-2 text-[11px]";
  const choose = (id: string) => {
    setLocalId(id);
    onPlanId?.(id);
  };
  const setLevel = (key: keyof LevelDraft, value: string) => {
    setDraft((prev) => ({ ...(prev ?? { entryLow: "", entryHigh: "", stop: "", t1: "", t2: "" }), [key]: value }));
  };

  return (
    <div className="overflow-hidden rounded-md border border-border bg-surface">
      <div className="flex flex-wrap gap-1 border-b border-border p-2">
        {(["candle", "line", "area", "ohlc"] as const).map((t) => (
          <button key={t} className={cn(btn, type === t && "border-brass text-brass")} onClick={() => setType(t)}>
            {t === "ohlc" ? "OHLC" : t[0]!.toUpperCase() + t.slice(1)}
          </button>
        ))}
        <span className="mx-1 w-px bg-border" />
        {(
          [
            ["ema20", "EMA 20"],
            ["ema50", "EMA 50"],
            ["ema200", "EMA 200"],
            ["bb", "Bollinger"],
            ["vwap", "VWAP"],
            ["super", "Supertrend"],
            ["volume", "Volume"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={cn(btn, flags[k] && "border-brass text-brass")} onClick={() => setFlags((f) => ({ ...f, [k]: !f[k] }))}>
            {label}
          </button>
        ))}
        <span className="mx-1 w-px bg-border" />
        {(
          [
            ["cross", "Crosshair"],
            ["hline", "H-line"],
            ["measure", "Measure"],
            ["alert", "Alert"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={cn(btn, tool === k && "border-brass text-brass")} onClick={() => setTool(k)}>
            {label}
          </button>
        ))}
        {lines.length > 0 && (
          <button className={btn} onClick={() => setLines([])}>
            Clear lines
          </button>
        )}
      </div>
      <div className="space-y-2 border-b border-border p-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ["entry", "Entry zone"],
              ["t1", "Target 1"],
              ["t2", "Target 2"],
              ["stop", "Invalidation"],
              ["zones", "S/R zones"],
            ] as const
          ).map(([key, label]) => (
            <button key={key} type="button" className={cn(btn, marks[key] && "border-brass text-brass")} onClick={() => setMarks((m) => ({ ...m, [key]: !m[key] }))}>
              {label}
            </button>
          ))}
          {plans.length > 0 && (
            <select
              className="h-9 min-w-0 flex-1 rounded-sm border border-border bg-bg px-2 text-xs sm:max-w-xs"
              value={activeId ?? ""}
              onChange={(e) => choose(e.target.value)}
              aria-label="Setup drawn on the chart"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.side}{p.active ? " · active" : ""}
                </option>
              ))}
            </select>
          )}
          {plan && (
            <button type="button" className={btn} onClick={() => setDraft(draftFrom(plan))}>
              Reset levels
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <LevelField label="Entry low" value={draft?.entryLow ?? ""} onChange={(v) => setLevel("entryLow", v)} />
          <LevelField label="Entry high" value={draft?.entryHigh ?? ""} onChange={(v) => setLevel("entryHigh", v)} />
          <LevelField label="Target 1" value={draft?.t1 ?? ""} onChange={(v) => setLevel("t1", v)} tone="text-up" />
          <LevelField label="Target 2" value={draft?.t2 ?? ""} onChange={(v) => setLevel("t2", v)} tone="text-up" />
          <LevelField label="Invalidation" value={draft?.stop ?? ""} onChange={(v) => setLevel("stop", v)} tone="text-down" />
        </div>
        <p className="text-[11px] text-muted">
          {plan ? `${plan.name} · ${plan.side}${plan.active ? " · active" : " · inactive"}` : "No setup scored on these bars yet."}
          {rr1 != null ? ` · Target 1 is ${rr1.toFixed(2)}R` : ""}
          {rr2 != null ? ` · Target 2 is ${rr2.toFixed(2)}R` : ""}
          {" · "}Marks are conditional levels, not an order.
        </p>
      </div>
      <div className="relative h-[420px]">
        <div ref={host} className="absolute inset-0" />
        <svg ref={svgRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
      </div>
      {measure && <p className="border-t border-border px-3 py-2 text-xs text-muted">{measure}</p>}
      <p className="border-t border-border px-3 py-2 text-[11px] text-muted">
        Entry zone, Target 1 and Target 2 are drawn on the candles for the setup in the menu. Edit the boxes to move the marks. The arrow sits on the latest bar. Support and resistance are bands, not a single price. Fibonacci stays on the Levels tab. Clicks still place a horizontal line, a measure, or an alert.
      </p>
    </div>
  );
}

function LevelField({ label, value, onChange, tone }: { label: string; value: string; onChange: (value: string) => void; tone?: string }) {
  return (
    <label className="text-[11px] text-muted">
      <span className={tone}>{label}</span>
      <input
        inputMode="decimal"
        className="tabular mt-1 block h-10 w-full rounded-sm border border-border bg-bg px-2 text-sm text-fg"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
