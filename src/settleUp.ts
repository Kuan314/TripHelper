// Expense balances and minimum-transfer settle-up calculation.
import type { Expense, Traveller } from './types'

export interface Transfer {
  from: string
  to: string
  amount: number
}

export interface PersonBalance {
  id: string
  name: string
  paid: number
  owed: number
  /** Net balance in home currency: positive = is owed money, negative = owes money. */
  net: number
}

/** Per-traveller totals in home currency. */
export function computeBalances(expenses: Expense[], people: Traveller[]): PersonBalance[] {
  const map = new Map<string, PersonBalance>()
  for (const p of people) map.set(p.id, { id: p.id, name: p.name, paid: 0, owed: 0, net: 0 })
  const ensure = (id: string) => {
    let b = map.get(id)
    if (!b) {
      b = { id, name: '(removed)', paid: 0, owed: 0, net: 0 }
      map.set(id, b)
    }
    return b
  }
  for (const e of expenses) {
    if (e.paidBy) {
      const p = ensure(e.paidBy)
      p.paid += e.homeAmount
      p.net += e.homeAmount
    }
    for (const [id, share] of Object.entries(e.shares)) {
      const p = ensure(id)
      p.owed += share
      p.net -= share
    }
  }
  return [...map.values()].map((b) => ({
    ...b,
    paid: Math.round(b.paid * 100) / 100,
    owed: Math.round(b.owed * 100) / 100,
    net: Math.round(b.net * 100) / 100,
  }))
}

/**
 * Compute transfers that settle all balances using the minimum number of transfers.
 * Uses exact zero-sum subset partitioning for up to 14 active participants, falling back
 * to greedy largest-debtor / largest-creditor matching for larger groups.
 */
export function settleMinimum(balances: Record<string, number>): Transfer[] {
  const active = Object.entries(balances)
    .map(([id, v]) => ({ id, v: Math.round(v * 100) }))
    .filter((x) => x.v !== 0)

  if (active.length <= 1) return []

  // Small groups: find maximum number of disjoint zero-sum subsets so transfers = N - k is minimal.
  if (active.length <= 14) {
    const groups = partitionZeroSum(active)
    const out: Transfer[] = []
    for (const g of groups) out.push(...greedySettle(g))
    return out
  }
  return greedySettle(active)
}

function greedySettle(entries: { id: string; v: number }[]): Transfer[] {
  const list = entries.map((x) => ({ ...x }))
  const out: Transfer[] = []
  for (;;) {
    list.sort((a, b) => a.v - b.v)
    const low = list[0]
    const high = list[list.length - 1]
    if (!low || low.v >= 0 || high.v <= 0) return out
    const amt = Math.min(-low.v, high.v)
    out.push({ from: low.id, to: high.id, amount: amt / 100 })
    low.v += amt
    high.v -= amt
  }
}

function partitionZeroSum(items: { id: string; v: number }[]): { id: string; v: number }[][] {
  const n = items.length
  const totalMask = (1 << n) - 1
  const sum = new Int32Array(1 << n)
  for (let m = 1; m <= totalMask; m++) {
    const lsb = m & -m
    const idx = Math.clz32(lsb) ^ 31
    sum[m] = sum[m ^ lsb] + items[idx].v
  }
  // If rounding leaves a 1-cent residual, fall back to greedy on the whole set.
  if (sum[totalMask] !== 0) return [items]

  const dp = new Int8Array(1 << n) // max zero-sum groups in subset m
  const pick = new Int32Array(1 << n)
  for (let m = 1; m <= totalMask; m++) {
    if (sum[m] !== 0) continue
    dp[m] = 1
    pick[m] = m
    for (let sub = (m - 1) & m; sub > 0; sub = (sub - 1) & m) {
      if (sum[sub] === 0 && dp[sub] > 0 && dp[m ^ sub] > 0) {
        const cand = dp[sub] + dp[m ^ sub]
        if (cand > dp[m]) {
          dp[m] = cand
          pick[m] = sub
        }
      }
    }
  }

  const groups: { id: string; v: number }[][] = []
  const extract = (m: number) => {
    const p = pick[m]
    if (p === m || p === 0) {
      const g: { id: string; v: number }[] = []
      for (let i = 0; i < n; i++) if (m & (1 << i)) g.push(items[i])
      if (g.length) groups.push(g)
    } else {
      extract(p)
      extract(m ^ p)
    }
  }
  extract(totalMask)
  return groups
}
