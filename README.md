# mRuTrade

Indian stock research desk for NSE and BSE. Search a listed equity, read the chart, test a rule, and paper-trade the result.

Tagline: **Analyze. Test. Trade smarter.**

I built mRuTrade as a place to study a name before any real order. The chart draws the setup. The strategy pages say which rules passed. The paper book records the plan. Nothing here is a broker, and nothing here is a promise that a level will be hit.

Quotes are **delayed** (Yahoo Finance chart and spark data for `.NS` / `.BO`). If a feed does not return a number, the screen says the data is unavailable. Prices are not invented.

## What you can do

| Screen | What it is |
| --- | --- |
| Home | Market strip, gainers, losers, most active, 52-week extremes |
| All stocks | The NSE and BSE equity master, not a short hard-coded list |
| Stock | Candles, indicators, patterns, support and resistance, fundamentals gaps called out honestly |
| Strategies | Scalping, intraday, swing, positional, delivery, and long-term modules |
| Chart marks | Entry zone, Target 1, Target 2, and invalidation drawn on the candles. The boxes are editable |
| Trade planner | Position size from capital and risk, with an illustrative charge estimate |
| Paper trading | Simulated book stored in this browser |
| Backtest | Daily signals filled on the next bar. No look-ahead |
| Screener, watchlist, alerts, news, compare | Research tools around the same universe |

Condition scores count rules that passed. They are **not** a probability of profit.

## Chart marks

On any stock chart, and after you run a strategy:

- **Entry zone** is a band, not a single tick.
- **Target 1** and **Target 2** are price lines from the selected setup.
- **Invalidation** is the level that breaks the idea.
- Support and resistance are clustered swing bands.
- An arrow sits on the latest bar (long or short).

Turn a mark off, type a new price, or pick another setup from the menu. **Reset levels** restores the setup. These marks are a conditional plan, not an order.

## Run it

```bash
npm install
npm run dev
```

The dev server listens on port 8080.

```bash
npm run typecheck
npm run build
```

## Stack

TanStack Start, React, Vite, Tailwind, Lightweight Charts, Zustand. The equity master is `src/data/instruments.json` (NSE and BSE listings: symbol, ISIN, series, sector). Paper trades, watchlists, and alerts stay in the browser.

## Not included

- No licensed exchange feed. Treat every quote as delayed.
- No live broker, no deposits, no real orders.
- Fundamentals that the delayed quote payload does not provide are left blank. They are not estimated.
- This is research software. It is not investment advice.
