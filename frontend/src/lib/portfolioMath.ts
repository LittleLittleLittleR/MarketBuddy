/** The trade details needed to work out a holding. Trades from the database fit this shape. */
export type CostTrade = {
  id: number
  side: 'buy' | 'sell'
  quantity: number
  entry_cost: number
  trade_date: string | null
}

/** Below this, a leftover quantity is only decimal rounding (0.1 + 0.2 - 0.3 is not exactly 0). */
const ROUNDING_LIMIT = 1e-9

/**
 * Oldest first. Trades on the same day keep the order they were entered in,
 * and trades without a date go last.
 */
function byOldestFirst(a: CostTrade, b: CostTrade) {
  if (a.trade_date !== b.trade_date) {
    if (a.trade_date === null) return 1
    if (b.trade_date === null) return -1
    return a.trade_date < b.trade_date ? -1 : 1
  }
  return a.id - b.id
}

/**
 * Works out how many shares of one stock are held and their average price.
 *
 * A buy adds to the total cost. A sell removes shares at the average price so far,
 * so it never changes the average of the shares that are left. This only works when
 * trades are read oldest first, so they are sorted here, whatever order they arrive in.
 */
export function calculateHolding(trades: CostTrade[]) {
  let quantity = 0
  let totalCost = 0

  for (const trade of [...trades].sort(byOldestFirst)) {
    if (trade.side === 'buy') {
      totalCost += trade.quantity * trade.entry_cost
      quantity += trade.quantity
    } else {
      const averageBeforeSell = quantity > 0 ? totalCost / quantity : 0
      quantity -= trade.quantity
      if (Math.abs(quantity) < ROUNDING_LIMIT) quantity = 0
      totalCost = averageBeforeSell * quantity
    }
  }

  return { quantity, averagePrice: quantity > 0 ? totalCost / quantity : 0 }
}

/** Profit or loss per share, or null while the current price is unknown. */
export function profitPerShare(currentPrice: number | null | undefined, averagePrice: number) {
  return currentPrice == null ? null : currentPrice - averagePrice
}

/** Compares two table cells for sorting. Empty cells stay at the bottom in both directions. */
export function compareCells(
  a: string | number | null,
  b: string | number | null,
  direction: 'asc' | 'desc'
) {
  if (a == null || b == null) {
    if (a == null && b == null) return 0
    return a == null ? 1 : -1
  }

  const order =
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))
  return direction === 'asc' ? order : -order
}
