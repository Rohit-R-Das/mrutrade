import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_CHARGES, type ChargeAssumptions } from "./market/charges";
import type { Style } from "./market/types";

export type PaperTrade = {
  id: string;
  portfolioId: string;
  listingId: string;
  symbol: string;
  exchange: string;
  side: "long" | "short";
  qty: number;
  entry: number;
  stop: number;
  target: number;
  status: "open" | "closed";
  openedAt: number;
  closedAt?: number;
  exit?: number;
  exitReason?: string;
  strategy: string;
  timeframe: string;
  reason: string;
  charges: number;
  mfe: number;
  mae: number;
};

export type Portfolio = {
  id: string;
  name: string;
  style: Style;
  cash: number;
  startingCash: number;
};

export type AlertRule = {
  id: string;
  listingId: string;
  symbol: string;
  exchange: string;
  kind: "price_above" | "price_below" | "rsi_cross_50" | "level";
  level?: number;
  note: string;
  createdAt: number;
  triggeredAt?: number;
  active: boolean;
};

export type SavedSignal = {
  id: string;
  listingId: string;
  symbol: string;
  exchange: string;
  strategy: string;
  style: string;
  timeframe: string;
  createdAt: number;
  priceAtSignal: number;
  entryLow: number;
  entryHigh: number;
  stop: number;
  targets: number[];
  score: number;
  scoreMax: number;
  side: "long" | "short" | "watch";
  status: "open" | "target" | "stop" | "expired";
  resolvedAt?: number;
  resolutionNote?: string;
};

export type Prefs = ChargeAssumptions & {
  capital: number;
  riskPct: number;
  theme: "dark" | "light";
  lowPriceCuts: number[];
  autoResolvePaper: boolean;
};

type Desk = {
  hydrated: boolean;
  setHydrated: (v: boolean) => void;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  watchlists: { id: string; name: string; items: string[] }[];
  addWatch: (listId: string, listingId: string) => void;
  removeWatch: (listId: string, listingId: string) => void;
  portfolios: Portfolio[];
  trades: PaperTrade[];
  openTrade: (t: Omit<PaperTrade, "id" | "status" | "openedAt" | "mfe" | "mae" | "charges"> & { charges: number }) => void;
  closeTrade: (id: string, exit: number, reason: string, chargesAdd: number) => void;
  alerts: AlertRule[];
  addAlert: (a: Omit<AlertRule, "id" | "createdAt" | "active">) => void;
  triggerAlert: (id: string) => void;
  signals: SavedSignal[];
  saveSignal: (s: Omit<SavedSignal, "id" | "createdAt" | "status">) => void;
  resolveSignal: (id: string, status: SavedSignal["status"], note: string) => void;
};

const uid = () => Math.random().toString(36).slice(2, 10);

const defaultPrefs: Prefs = {
  ...DEFAULT_CHARGES,
  capital: 100000,
  riskPct: 1,
  theme: "dark",
  lowPriceCuts: [50, 20, 10],
  autoResolvePaper: true,
};

export const useDesk = create<Desk>()(
  persist(
    (set) => ({
      hydrated: false,
      setHydrated: (v) => set({ hydrated: v }),
      prefs: defaultPrefs,
      setPrefs: (p) => set((s) => ({ prefs: { ...s.prefs, ...p } })),
      watchlists: [{ id: "main", name: "Main", items: [] }],
      addWatch: (listId, listingId) =>
        set((s) => ({
          watchlists: s.watchlists.map((w) =>
            w.id === listId && !w.items.includes(listingId) ? { ...w, items: [listingId, ...w.items] } : w,
          ),
        })),
      removeWatch: (listId, listingId) =>
        set((s) => ({
          watchlists: s.watchlists.map((w) =>
            w.id === listId ? { ...w, items: w.items.filter((id) => id !== listingId) } : w,
          ),
        })),
      portfolios: [
        { id: "scalp", name: "Scalping book", style: "scalping", cash: 100000, startingCash: 100000 },
        { id: "intra", name: "Intraday book", style: "intraday", cash: 100000, startingCash: 100000 },
        { id: "swing", name: "Swing book", style: "swing", cash: 200000, startingCash: 200000 },
        { id: "pos", name: "Positional book", style: "positional", cash: 300000, startingCash: 300000 },
        { id: "del", name: "Delivery book", style: "delivery", cash: 500000, startingCash: 500000 },
        { id: "lt", name: "Long-term book", style: "longterm", cash: 500000, startingCash: 500000 },
      ],
      trades: [],
      openTrade: (t) =>
        set((s) => {
          const trade: PaperTrade = {
            ...t,
            id: uid(),
            status: "open",
            openedAt: Date.now(),
            mfe: 0,
            mae: 0,
          };
          const notion = trade.entry * trade.qty;
          return {
            trades: [trade, ...s.trades],
            portfolios: s.portfolios.map((p) =>
              p.id === trade.portfolioId ? { ...p, cash: p.cash - notion - trade.charges } : p,
            ),
          };
        }),
      closeTrade: (id, exit, reason, chargesAdd) =>
        set((s) => {
          const cur = s.trades.find((t) => t.id === id);
          if (!cur || cur.status === "closed") return s;
          const gross = cur.side === "long" ? (exit - cur.entry) * cur.qty : (cur.entry - exit) * cur.qty;
          const closed: PaperTrade = {
            ...cur,
            status: "closed",
            exit,
            exitReason: reason,
            closedAt: Date.now(),
            charges: cur.charges + chargesAdd,
          };
          const proceeds = cur.side === "long" ? exit * cur.qty : cur.entry * cur.qty + gross;
          return {
            trades: s.trades.map((t) => (t.id === id ? closed : t)),
            portfolios: s.portfolios.map((p) =>
              p.id === cur.portfolioId ? { ...p, cash: p.cash + proceeds - chargesAdd } : p,
            ),
          };
        }),
      alerts: [],
      addAlert: (a) =>
        set((s) => ({
          alerts: [{ ...a, id: uid(), createdAt: Date.now(), active: true }, ...s.alerts],
        })),
      triggerAlert: (id) =>
        set((s) => ({
          alerts: s.alerts.map((a) =>
            a.id === id ? { ...a, active: false, triggeredAt: Date.now() } : a,
          ),
        })),
      signals: [],
      saveSignal: (sig) =>
        set((s) => ({
          signals: [{ ...sig, id: uid(), createdAt: Date.now(), status: "open" }, ...s.signals],
        })),
      resolveSignal: (id, status, note) =>
        set((s) => ({
          signals: s.signals.map((sig) =>
            sig.id === id ? { ...sig, status, resolvedAt: Date.now(), resolutionNote: note } : sig,
          ),
        })),
    }),
    { name: "mrutrade-desk", skipHydration: true },
  ),
);
