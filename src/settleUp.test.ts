import { describe, expect, it } from 'vitest'
import { computeBalances, settleMinimum } from './settleUp'
import type { Expense, Traveller } from './types'

const people: Traveller[] = [
  { id: 'a', tripId: 't1', updatedAt: 1, name: 'Alice' },
  { id: 'b', tripId: 't1', updatedAt: 1, name: 'Bob' },
  { id: 'c', tripId: 't1', updatedAt: 1, name: 'Cara' },
  { id: 'd', tripId: 't1', updatedAt: 1, name: 'Dan' },
]

describe('computeBalances', () => {
  it('computes paid, owed, and net balances in home currency', () => {
    const expenses: Expense[] = [
      { id: 'e1', tripId: 't1', updatedAt: 1, title: 'Dinner', date: '2027-01-01', amount: 300, currency: 'MYR', homeAmount: 300, paidBy: 'a', shares: { a: 100, b: 100, c: 100 } },
      { id: 'e2', tripId: 't1', updatedAt: 1, title: 'Taxi', date: '2027-01-01', amount: 60, currency: 'MYR', homeAmount: 60, paidBy: 'b', shares: { a: 30, b: 30 } },
    ]
    const b = computeBalances(expenses, people.slice(0, 3))
    expect(b.find((x) => x.id === 'a')).toMatchObject({ paid: 300, owed: 130, net: 170 })
    expect(b.find((x) => x.id === 'b')).toMatchObject({ paid: 60, owed: 130, net: -70 })
    expect(b.find((x) => x.id === 'c')).toMatchObject({ paid: 0, owed: 100, net: -100 })
  })
})

describe('settleMinimum', () => {
  it('returns empty list when already settled', () => {
    expect(settleMinimum({ a: 0, b: 0 })).toEqual([])
  })

  it('finds minimum transfers when disjoint zero-sum subgroups exist', () => {
    // Greedy largest-with-largest would match -10 with +7 (3 transfers); optimal is 2 transfers (-10->+10? Wait: -7/+7 and -10/+10 is 2 transfers, and even -10/+6/+4 and -7/+7 is 3 vs greedy 4).
    const transfers = settleMinimum({ a: -10, b: 6, c: 4, d: -7, e: 7 })
    expect(transfers).toHaveLength(3)
    const net: Record<string, number> = { a: -10, b: 6, c: 4, d: -7, e: 7 }
    for (const t of transfers) {
      net[t.from] += t.amount
      net[t.to] -= t.amount
    }
    for (const v of Object.values(net)) expect(Math.abs(v)).toBeLessThan(0.01)
  })

  it('handles 3-person split with 2 transfers', () => {
    const transfers = settleMinimum({ a: 170, b: -70, c: -100 })
    expect(transfers).toHaveLength(2)
    expect(transfers.reduce((s, t) => s + t.amount, 0)).toBe(170)
  })
})
