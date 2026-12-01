/** User-configured Indian equity charge assumptions. Not a live statutory feed. */

export type ChargeAssumptions = {
  brokerageFlat: number;
  sttSellPct: number;
  exchangePct: number;
  sebiPerCrore: number;
  stampBuyPct: number;
  gstPct: number;
  slippageBps: number;
};

export const DEFAULT_CHARGES: ChargeAssumptions = {
  brokerageFlat: 20,
  sttSellPct: 0.1,
  exchangePct: 0.00307,
  sebiPerCrore: 10,
  stampBuyPct: 0.015,
  gstPct: 18,
  slippageBps: 5,
};

export function applySlippage(price: number, side: "buy" | "sell", bps: number) {
  const m = bps / 10000;
  return side === "buy" ? price * (1 + m) : price * (1 - m);
}

export function estimateCharges(
  qty: number,
  entry: number,
  exit: number,
  assumptions: ChargeAssumptions,
): { total: number; breakdown: { name: string; amount: number }[] } {
  const buyValue = qty * entry;
  const sellValue = qty * exit;
  const brokerage = Math.min(assumptions.brokerageFlat, buyValue) + Math.min(assumptions.brokerageFlat, sellValue);
  const stt = sellValue * (assumptions.sttSellPct / 100);
  const exch = (buyValue + sellValue) * (assumptions.exchangePct / 100);
  const sebi = ((buyValue + sellValue) / 10000000) * assumptions.sebiPerCrore;
  const stamp = buyValue * (assumptions.stampBuyPct / 100);
  const gst = (brokerage + exch + sebi) * (assumptions.gstPct / 100);
  const breakdown = [
    { name: "Brokerage (capped flat, assumption)", amount: brokerage },
    { name: "STT on sell (assumption)", amount: stt },
    { name: "Exchange txn (assumption)", amount: exch },
    { name: "SEBI (assumption)", amount: sebi },
    { name: "Stamp on buy (assumption)", amount: stamp },
    { name: "GST on brokerage + exchange + SEBI", amount: gst },
  ];
  return { total: breakdown.reduce((s, r) => s + r.amount, 0), breakdown };
}

export function positionSize(capital: number, riskPct: number, entry: number, stop: number) {
  const riskAmount = capital * (riskPct / 100);
  const perShare = Math.abs(entry - stop);
  if (perShare <= 0 || !Number.isFinite(entry) || entry <= 0) {
    return { riskAmount, perShare, qty: 0, note: "Stop distance is zero — size cannot be computed." };
  }
  let qty = Math.floor(riskAmount / perShare);
  const maxQty = Math.floor(capital / entry);
  if (qty > maxQty) qty = maxQty;
  if (qty < 0) qty = 0;
  return {
    riskAmount,
    perShare,
    qty,
    note:
      qty === maxQty && maxQty * perShare < riskAmount
        ? "Quantity capped by cash. No leverage is applied."
        : "Cash account. Quantity is the lesser of risk budget and available cash.",
  };
}
