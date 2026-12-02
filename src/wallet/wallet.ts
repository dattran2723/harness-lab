import { createHmac, timingSafeEqual } from 'node:crypto'

export type WalletErrorCode = 'INVALID_REQUEST' | 'INVALID_AMOUNT'

export class WalletError extends Error {
  constructor(public readonly code: WalletErrorCode) {
    super(code)
  }
}

/** Khớp WalletWebhookRequest trong docs (R11). */
export interface WalletWebhookRequest {
  eventId: string
  from: string
  to: string
  amount: number
}

const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0

/** R12: HMAC-SHA256(raw body) hex thường, so sánh bằng timingSafeEqual. */
export function verifySignature(rawBody: Buffer, header: string | undefined, secret: string): boolean {
  if (typeof header !== 'string') return false
  const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'))
  const given = Buffer.from(header)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/** R13 (+R1 cho amount). Ném WalletError nếu sai. */
export function parseWebhook(body: unknown): WalletWebhookRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new WalletError('INVALID_REQUEST')
  const b = body as Record<string, unknown>
  if (!isNonEmptyString(b.eventId) || !isNonEmptyString(b.from) || !isNonEmptyString(b.to) || b.from === b.to) {
    throw new WalletError('INVALID_REQUEST')
  }
  if (typeof b.amount !== 'number' || !Number.isInteger(b.amount) || b.amount <= 0) {
    throw new WalletError('INVALID_AMOUNT')
  }
  return { eventId: b.eventId, from: b.from, to: b.to, amount: b.amount }
}
