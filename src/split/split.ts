export type SplitErrorCode = 'INVALID_REQUEST' | 'INVALID_AMOUNT' | 'UNKNOWN_MEMBER' | 'EXACT_MISMATCH'

export class SplitError extends Error {
  constructor(public readonly code: SplitErrorCode) {
    super(code)
  }
}

export interface Transfer {
  from: string
  to: string
  amount: number
}

export interface SplitResult {
  balances: Record<string, number>
  transfers: Transfer[]
}

const ROUND = 1000

const fail = (code: SplitErrorCode): never => {
  throw new SplitError(code)
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** floor(amount * num / den) tới bội số 1.000đ, tính bằng BigInt để tránh sai số. */
function floorShare(amount: number, num: number, den: number): number {
  const q = (BigInt(amount) * BigInt(num)) / (BigInt(den) * BigInt(ROUND))
  return Number(q) * ROUND
}

/** Trả về phần phải chịu của từng người (đã kiểm hợp lệ khoản chi). */
function computeParts(
  expense: Record<string, unknown>,
  amount: number,
  payer: string,
  members: string[],
): Map<string, number> {
  const parts = new Map<string, number>()
  const split = expense.split

  if (split === 'equal') {
    const names = (expense.participants as string[] | undefined) ?? []
    const list = names.length === 0 ? members : names
    const each = floorShare(amount, 1, list.length)
    for (const n of list) parts.set(n, each)
    const rest = amount - each * list.length
    const receiver = list.includes(payer) ? payer : [...list].sort(byName)[0]
    parts.set(receiver, (parts.get(receiver) ?? 0) + rest)
  } else if (split === 'shares') {
    const shares = Object.entries(expense.shares as Record<string, number>)
    const total = shares.reduce((s, [, r]) => s + r, 0)
    let used = 0
    for (const [n, r] of shares) {
      const p = floorShare(amount, r, total)
      parts.set(n, p)
      used += p
    }
    let best = shares[0]
    for (const s of shares) {
      if (s[1] > best[1] || (s[1] === best[1] && byName(s[0], best[0]) < 0)) best = s
    }
    parts.set(best[0], (parts.get(best[0]) ?? 0) + (amount - used))
  } else {
    for (const [n, v] of Object.entries(expense.exact as Record<string, number>)) parts.set(n, v)
  }
  return parts
}

function validateExpense(e: unknown, memberSet: Set<string>): Record<string, unknown> {
  // R10.2.1 hình dạng
  if (!isRecord(e)) return fail('INVALID_REQUEST')
  if (typeof e.payer !== 'string') fail('INVALID_REQUEST')
  if (e.split !== 'equal' && e.split !== 'shares' && e.split !== 'exact') fail('INVALID_REQUEST')

  let names: string[]
  if (e.split === 'equal') {
    const p = e.participants
    if (p !== undefined) {
      if (!Array.isArray(p) || p.some((n) => typeof n !== 'string')) fail('INVALID_REQUEST')
      if (new Set(p as string[]).size !== (p as string[]).length) fail('INVALID_REQUEST')
    }
    names = (p as string[] | undefined) ?? []
  } else if (e.split === 'shares') {
    if (!isRecord(e.shares)) return fail('INVALID_REQUEST')
    const vals = Object.values(e.shares)
    if (vals.length === 0 || vals.some((v) => !isInt(v) || v <= 0)) fail('INVALID_REQUEST')
    names = Object.keys(e.shares)
  } else {
    if (!isRecord(e.exact)) return fail('INVALID_REQUEST')
    const vals = Object.values(e.exact)
    if (vals.length === 0 || vals.some((v) => !isInt(v) || v < 0)) fail('INVALID_REQUEST')
    names = Object.keys(e.exact)
  }

  // R10.2.2 số tiền (R1)
  if (!isInt(e.amount) || e.amount <= 0) fail('INVALID_AMOUNT')

  // R10.2.3 thành viên (R2)
  if (!memberSet.has(e.payer as string) || names.some((n) => !memberSet.has(n))) fail('UNKNOWN_MEMBER')

  // R10.2.4 tổng chia chính xác (R7)
  if (e.split === 'exact') {
    const sum = Object.values(e.exact as Record<string, number>).reduce((s, v) => s + v, 0)
    if (sum !== e.amount) fail('EXACT_MISMATCH')
  }
  return e
}

/** R9: thuật toán tham lam xác định. */
function settle(balances: Record<string, number>, members: string[]): Transfer[] {
  const sorted = [...members].sort(byName)
  const bal = { ...balances }
  const transfers: Transfer[] = []
  for (;;) {
    let debtor: string | undefined
    let creditor: string | undefined
    for (const n of sorted) {
      if (bal[n] < 0 && (debtor === undefined || bal[n] < bal[debtor])) debtor = n
      if (bal[n] > 0 && (creditor === undefined || bal[n] > bal[creditor])) creditor = n
    }
    if (debtor === undefined || creditor === undefined) break
    const amount = Math.min(-bal[debtor], bal[creditor])
    transfers.push({ from: debtor, to: creditor, amount })
    bal[debtor] += amount
    bal[creditor] -= amount
  }
  return transfers
}

export function computeSplit(body: unknown): SplitResult {
  // R10.1
  if (!isRecord(body)) return fail('INVALID_REQUEST')
  const { members, expenses } = body
  if (!Array.isArray(members) || members.length === 0 || members.some((m) => typeof m !== 'string')) {
    fail('INVALID_REQUEST')
  }
  const memberList = members as string[]
  const memberSet = new Set(memberList)
  if (memberSet.size !== memberList.length) fail('INVALID_REQUEST')
  if (!Array.isArray(expenses)) fail('INVALID_REQUEST')

  const balances: Record<string, number> = {}
  for (const m of memberList) balances[m] = 0

  for (const raw of expenses as unknown[]) {
    const e = validateExpense(raw, memberSet)
    const amount = e.amount as number
    const payer = e.payer as string
    balances[payer] += amount
    for (const [n, p] of computeParts(e, amount, payer, memberList)) balances[n] -= p
  }

  return { balances, transfers: settle(balances, memberList) }
}
