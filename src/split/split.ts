export type SplitErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_AMOUNT'
  | 'UNKNOWN_MEMBER'
  | 'EXACT_MISMATCH'
  | 'UNSUPPORTED_CURRENCY'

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

type Currency = 'VND' | 'USD' | 'THB'

/** R16: tỷ giá cố định (đồng cho 1 đơn vị ngoại tệ). */
const RATES = { USD: 25450, THB: 715 } as const

const isForeign = (c: Currency): c is keyof typeof RATES => c !== 'VND'

const fail = (code: SplitErrorCode): never => {
  throw new SplitError(code)
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** R17: tối đa 2 chữ số thập phân (kiểm theo cent, chịu sai số dấu phẩy động). */
const hasMax2Decimals = (v: number): boolean => {
  const c = Math.round(v * 100)
  return Number.isSafeInteger(c) && Math.abs(v * 100 - c) < 1e-6
}

/** R18: số tiền ngoại tệ → cent nguyên. */
const toCents = (v: number): number => Math.round(v * 100)

/** R18: cent × tỷ giá ÷ 100, làm tròn 1đ gần nhất, ,5 làm tròn lên (BigInt, không sai số). */
const centsToVnd = (cents: number, rate: number): number => Number((BigInt(cents) * BigInt(rate) + 50n) / 100n)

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

/** R20: chia chính xác bằng ngoại tệ; phần chênh lệch sau quy đổi cộng vào người có phần ngoại tệ lớn nhất. */
function computeExactForeign(
  exact: Record<string, number>,
  currency: keyof typeof RATES,
  amountVnd: number,
): Map<string, number> {
  const rate = RATES[currency]
  const entries = Object.entries(exact).map(([n, v]) => [n, toCents(v)] as const)
  const parts = new Map<string, number>()
  let sum = 0
  for (const [n, c] of entries) {
    const vnd = centsToVnd(c, rate)
    parts.set(n, vnd)
    sum += vnd
  }
  let best = entries[0]
  for (const en of entries) {
    if (en[1] > best[1] || (en[1] === best[1] && byName(en[0], best[0]) < 0)) best = en
  }
  parts.set(best[0], (parts.get(best[0]) ?? 0) + (amountVnd - sum))
  return parts
}

interface ValidExpense {
  e: Record<string, unknown>
  currency: Currency
}

function validateExpense(e: unknown, memberSet: Set<string>): ValidExpense {
  // R10.2.1 hình dạng
  if (!isRecord(e)) return fail('INVALID_REQUEST')
  if (typeof e.payer !== 'string') fail('INVALID_REQUEST')
  if (e.split !== 'equal' && e.split !== 'shares' && e.split !== 'exact') fail('INVALID_REQUEST')

  // Giá trị exact kiểm theo loại tiền (R17); loại tiền lạ để R15 báo lỗi sau bước hình dạng
  const cur = e.currency === undefined ? 'VND' : e.currency
  const okExactValue = (v: unknown): boolean => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return false
    if (cur === 'VND') return Number.isInteger(v)
    if (cur === 'USD' || cur === 'THB') return hasMax2Decimals(v)
    return true
  }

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
    if (vals.length === 0 || vals.some((v) => !okExactValue(v))) fail('INVALID_REQUEST')
    names = Object.keys(e.exact)
  }

  // R15: loại tiền, ngay sau bước hình dạng và trước số tiền
  if (cur !== 'VND' && cur !== 'USD' && cur !== 'THB') fail('UNSUPPORTED_CURRENCY')
  const currency = cur as Currency

  // R10.2.2 số tiền (R1, R17)
  if (typeof e.amount !== 'number' || e.amount <= 0) fail('INVALID_AMOUNT')
  if (isForeign(currency) ? !hasMax2Decimals(e.amount as number) : !isInt(e.amount)) fail('INVALID_AMOUNT')

  // R10.2.3 thành viên (R2)
  if (!memberSet.has(e.payer as string) || names.some((n) => !memberSet.has(n))) fail('UNKNOWN_MEMBER')

  // R10.2.4 tổng chia chính xác (R7); ngoại tệ so theo cent (R20)
  if (e.split === 'exact') {
    const values = Object.values(e.exact as Record<string, number>)
    if (isForeign(currency)) {
      const sum = values.reduce((s, v) => s + toCents(v), 0)
      if (sum !== toCents(e.amount as number)) fail('EXACT_MISMATCH')
    } else if (values.reduce((s, v) => s + v, 0) !== e.amount) {
      fail('EXACT_MISMATCH')
    }
  }
  return { e, currency }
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
    const { e, currency } = validateExpense(raw, memberSet)
    const payer = e.payer as string
    // R18, R19: quy đổi sang VND trước khi chia
    const amount = isForeign(currency) ? centsToVnd(toCents(e.amount as number), RATES[currency]) : (e.amount as number)
    balances[payer] += amount
    const parts =
      e.split === 'exact' && isForeign(currency)
        ? computeExactForeign(e.exact as Record<string, number>, currency, amount)
        : computeParts(e, amount, payer, memberList)
    for (const [n, p] of parts) balances[n] -= p
  }

  return { balances, transfers: settle(balances, memberList) }
}
