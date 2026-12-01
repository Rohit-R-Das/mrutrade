import type { CorporateAction, Quote } from "./types";

/**
 * Market-data boundary. Callers depend on this shape, not on a vendor.
 * Production should plug a licensed NSE / BSE implementation in front of
 * the delayed prototype provider. Missing values stay missing.
 */
export interface MarketDataProvider {
  id: string;
  label: string;
  latency: "realtime" | "delayed" | "unavailable";
  getQuotes(yahooSymbols: string[]): Promise<Map<string, Quote>>;
  getHistory(
    yahooSymbol: string,
    interval: string,
    range: string,
  ): Promise<{
    bars: { time: number; open: number; high: number; low: number; close: number; volume: number }[];
    actions: CorporateAction[];
  } | null>;
}

export class ProviderUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderUnavailable";
  }
}

/** Placeholder for a licensed exchange feed. It never invents prices. */
export class LicensedExchangeProvider implements MarketDataProvider {
  id = "licensed-exchange";
  label = "NSE Data & Analytics / BSE market data";
  latency = "unavailable" as const;
  async getQuotes(): Promise<Map<string, Quote>> {
    throw new ProviderUnavailable(
      "Licensed NSE/BSE market-data credentials are not configured.",
    );
  }
  async getHistory(): Promise<null> {
    throw new ProviderUnavailable(
      "Licensed NSE/BSE historical feed is not configured.",
    );
  }
}
