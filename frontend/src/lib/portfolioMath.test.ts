import { describe, expect, it } from 'vitest'

import { calculateHolding, compareCells, profitPerShare, type CostTrade } from './portfolioMath'

const trade = (
  id: number,
  side: CostTrade['side'],
  quantity: number,
  entry_cost: number,
  trade_date: string | null
): CostTrade => ({ id, side, quantity, entry_cost, trade_date })

describe('calculateHolding', () => {
  it('keeps the average price after a sell, with trades given newest first', () => {
    const trades = [
      trade(2, 'sell', 5, 120, '2026-02-01'),
      trade(1, 'buy', 10, 100, '2026-01-01'),
    ]
    expect(calculateHolding(trades)).toEqual({ quantity: 5, averagePrice: 100 })
  })

  it('averages several buys by their quantity', () => {
    const trades = [
      trade(1, 'buy', 10, 100, '2026-01-01'),
      trade(2, 'buy', 30, 200, '2026-01-02'),
    ]
    expect(calculateHolding(trades)).toEqual({ quantity: 40, averagePrice: 175 })
  })

  it('starts again after everything is sold', () => {
    const trades = [
      trade(3, 'buy', 10, 200, '2026-03-01'),
      trade(2, 'sell', 10, 150, '2026-02-01'),
      trade(1, 'buy', 10, 100, '2026-01-01'),
    ]
    expect(calculateHolding(trades)).toEqual({ quantity: 10, averagePrice: 200 })
  })

  it('uses the order of entry for trades on the same day', () => {
    const trades = [
      trade(3, 'buy', 5, 200, '2026-01-01'),
      trade(2, 'sell', 5, 150, '2026-01-01'),
      trade(1, 'buy', 10, 100, '2026-01-01'),
    ]
    expect(calculateHolding(trades)).toEqual({ quantity: 10, averagePrice: 150 })
  })

  it('goes by trade date, not order of entry, when an old trade is added later', () => {
    const trades = [
      trade(1, 'sell', 5, 150, '2026-02-01'),
      trade(2, 'buy', 10, 100, '2026-01-01'),
    ]
    expect(calculateHolding(trades)).toEqual({ quantity: 5, averagePrice: 100 })
  })

  it('reads trades without a date last', () => {
    const trades = [trade(1, 'sell', 5, 150, null), trade(2, 'buy', 10, 100, '2026-01-01')]
    expect(calculateHolding(trades)).toEqual({ quantity: 5, averagePrice: 100 })
  })

  it('leaves nothing behind when fractional shares are all sold', () => {
    const trades = [
      trade(1, 'buy', 0.1, 100, '2026-01-01'),
      trade(2, 'buy', 0.2, 100, '2026-01-02'),
      trade(3, 'sell', 0.3, 100, '2026-01-03'),
    ]
    expect(calculateHolding(trades)).toEqual({ quantity: 0, averagePrice: 0 })
  })

  it('does not reorder the list it was given', () => {
    const trades = [trade(2, 'sell', 5, 120, '2026-02-01'), trade(1, 'buy', 10, 100, '2026-01-01')]
    calculateHolding(trades)
    expect(trades.map((t) => t.id)).toEqual([2, 1])
  })
})

describe('profitPerShare', () => {
  it('is the current price minus the average price', () => {
    expect(profitPerShare(120, 100)).toBe(20)
    expect(profitPerShare(80, 100)).toBe(-20)
  })

  it('is unknown, not a loss, while the price is missing', () => {
    expect(profitPerShare(null, 100)).toBeNull()
    expect(profitPerShare(undefined, 100)).toBeNull()
  })
})

describe('compareCells', () => {
  const sorted = (cells: (string | number | null)[], direction: 'asc' | 'desc') =>
    [...cells].sort((a, b) => compareCells(a, b, direction))

  it('sorts numbers by value and text alphabetically', () => {
    expect(sorted([10, -5, 9], 'asc')).toEqual([-5, 9, 10])
    expect(sorted(['Apple', 'Tesla', 'Nvidia'], 'desc')).toEqual(['Tesla', 'Nvidia', 'Apple'])
  })

  it('keeps empty cells at the bottom in both directions', () => {
    expect(sorted([null, 2, -1], 'asc')).toEqual([-1, 2, null])
    expect(sorted([null, 2, -1], 'desc')).toEqual([2, -1, null])
  })
})
