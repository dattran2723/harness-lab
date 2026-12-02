import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

const post = (body: unknown) => request(createApp()).post('/split').send(body as object)

const expectOk = async (body: unknown, balances: Record<string, number>, transfers: unknown[]) => {
  const res = await post(body)
  expect(res.status).toBe(200)
  expect(res.body.balances).toEqual(balances)
  expect(res.body.transfers).toEqual(transfers)
}

const expectError = async (body: unknown, code: string) => {
  const res = await post(body)
  expect(res.status).toBe(400)
  expect(res.body).toEqual({ error: code })
}

const ABC = ['An', 'Binh', 'Chi']
const AB = ['An', 'Binh']

describe('M3 – khoản chi bằng ngoại tệ', () => {
  it('R3, R4, R16: #1 10 USD chia đều 3 người, dư 2.500đ cho người trả', async () => {
    await expectOk(
      {
        members: ABC,
        expenses: [{ payer: 'An', amount: 10, currency: 'USD', split: 'equal', participants: ABC }],
      },
      { An: 168000, Binh: -84000, Chi: -84000 },
      [
        { from: 'Binh', to: 'An', amount: 84000 },
        { from: 'Chi', to: 'An', amount: 84000 },
      ],
    )
  })

  it('R18: #2 19,99 USD = 508.746đ (quy đổi qua cent, không nhân thẳng)', async () => {
    await expectOk(
      {
        members: ABC,
        expenses: [{ payer: 'Chi', amount: 19.99, currency: 'USD', split: 'equal', participants: ['Binh', 'An'] }],
      },
      { An: -254746, Binh: -254000, Chi: 508746 },
      [
        { from: 'An', to: 'Chi', amount: 254746 },
        { from: 'Binh', to: 'Chi', amount: 254000 },
      ],
    )
  })

  it('R6, R19: #3 1000 THB chia tỷ lệ, quy đổi trước rồi chia, dư 1.000đ cho tỷ lệ lớn nhất', async () => {
    await expectOk(
      {
        members: AB,
        expenses: [{ payer: 'An', amount: 1000, currency: 'THB', split: 'shares', shares: { An: 1, Binh: 2 } }],
      },
      { An: 477000, Binh: -477000 },
      [{ from: 'Binh', to: 'An', amount: 477000 }],
    )
  })

  it('R15: #4 loại tiền không hỗ trợ (EUR) → UNSUPPORTED_CURRENCY', async () => {
    await expectError(
      { members: AB, expenses: [{ payer: 'An', amount: 100, currency: 'EUR', split: 'equal' }] },
      'UNSUPPORTED_CURRENCY',
    )
  })

  it('R15: #5 "usd" viết thường → UNSUPPORTED_CURRENCY (phân biệt hoa thường)', async () => {
    await expectError(
      { members: AB, expenses: [{ payer: 'An', amount: 100, currency: 'usd', split: 'equal' }] },
      'UNSUPPORTED_CURRENCY',
    )
  })

  it('R15: #6 EUR với số tiền 0 → UNSUPPORTED_CURRENCY (kiểm loại tiền trước số tiền)', async () => {
    await expectError(
      { members: AB, expenses: [{ payer: 'An', amount: 0, currency: 'EUR', split: 'equal' }] },
      'UNSUPPORTED_CURRENCY',
    )
  })

  it('R17: #7 12,345 USD quá 2 chữ số thập phân → INVALID_AMOUNT', async () => {
    await expectError(
      { members: AB, expenses: [{ payer: 'An', amount: 12.345, currency: 'USD', split: 'equal' }] },
      'INVALID_AMOUNT',
    )
  })

  it('R1, R15: #8 không gửi currency là VND, 1000.5 không nguyên → INVALID_AMOUNT', async () => {
    await expectError({ members: AB, expenses: [{ payer: 'An', amount: 1000.5, split: 'equal' }] }, 'INVALID_AMOUNT')
  })

  it('R20: #9 0,3 USD chia chính xác {0.1, 0.2} khớp dù 0.1 + 0.2 !== 0.3', async () => {
    await expectOk(
      {
        members: AB,
        expenses: [{ payer: 'An', amount: 0.3, currency: 'USD', split: 'exact', exact: { An: 0.1, Binh: 0.2 } }],
      },
      { An: 5090, Binh: -5090 },
      [{ from: 'Binh', to: 'An', amount: 5090 }],
    )
  })

  it('R20: #10 10,03 USD chia chính xác, lệch −1đ trừ vào An (bằng nhau → A→Z)', async () => {
    await expectOk(
      {
        members: ABC,
        expenses: [
          {
            payer: 'Chi',
            amount: 10.03,
            currency: 'USD',
            split: 'exact',
            exact: { An: 5.01, Binh: 5.01, Chi: 0.01 },
          },
        ],
      },
      { An: -127504, Binh: -127505, Chi: 255009 },
      [
        { from: 'Binh', to: 'Chi', amount: 127505 },
        { from: 'An', to: 'Chi', amount: 127504 },
      ],
    )
  })

  it('R20: #11 tổng exact lệch amount 0,01 THB (so theo cent) → EXACT_MISMATCH', async () => {
    await expectError(
      {
        members: AB,
        expenses: [{ payer: 'An', amount: 100, currency: 'THB', split: 'exact', exact: { An: 50, Binh: 49.99 } }],
      },
      'EXACT_MISMATCH',
    )
  })

  it('R19: #12 trộn VND và USD, 2 USD = 50.900đ, dư 900đ cho Binh', async () => {
    await expectOk(
      {
        members: AB,
        expenses: [
          { payer: 'An', amount: 100000, split: 'equal' },
          { payer: 'Binh', amount: 2, currency: 'USD', split: 'equal' },
        ],
      },
      { An: 25000, Binh: -25000 },
      [{ from: 'Binh', to: 'An', amount: 25000 }],
    )
  })
})
