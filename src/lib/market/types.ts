export type Exchange = "NSE" | "BSE";

export type Listing = {
  id: string;
  exchange: Exchange;
  symbol: string;
  tradingSymbol: string;
  companyName: string;
  isin: string;
  securityCode: string;
  series: string;
  segment: "EQ";
  instrumentType: "EQ";
  sector: string;
  industry: string;
  faceValue: string;
  tickSize: number;
  lotSize: number;
  /** Present in the current broker EQ dump. Not a live listing-status feed. */
  active: boolean;
  listingStatus: "listed";
  officialNse: boolean;
  yahooSymbol: string;
};

export type Quote = {
  id: string;
  yahooSymbol: string;
  price: number;
  previousClose: number | null;
  change: number | null;
  changePct: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  volume: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  currency: "INR";
  asOf: number | null;
  source: "yahoo-delayed";
  delayed: true;
};

export type Bar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type CorporateAction = {
  type: "dividend" | "split";
  date: number;
  amount?: number;
  ratio?: string;
  numerator?: number;
  denominator?: number;
  source: string;
};

export type NewsItem = {
  title: string;
  source: string;
  publishedAt: string;
  url: string;
};

export type HistoryPayload = {
  bars: Bar[];
  actions: CorporateAction[];
  adjustedForSplits: boolean;
  interval: string;
  range: string;
  source: "yahoo-delayed";
  warning: string | null;
};

export type ProviderStatus = {
  active: string;
  latency: "delayed";
  note: string;
  licensedNse: false;
  licensedBse: false;
};

export type Style =
  | "scalping"
  | "intraday"
  | "swing"
  | "positional"
  | "delivery"
  | "longterm";

export const STYLE_LABEL: Record<Style, string> = {
  scalping: "Scalping",
  intraday: "Intraday",
  swing: "Swing",
  positional: "Positional",
  delivery: "Delivery",
  longterm: "Long-term",
};
