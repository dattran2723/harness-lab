// Bộ test chấm M1 – đề "Chia tiền nhóm".
// Chép file này vào repo của nhóm tại: tests/cham/m1.test.ts
// Chạy: npx vitest run tests/cham
// Không sửa file này. Test fail nghĩa là code chưa đúng quy tắc trong tên test.
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'

type Transfer = { from: string; to: string; amount: number }

function chia(body: unknown) {
  return request(createApp()).post('/split').send(body as object)
}

async function kyVongKetQua(
  body: unknown,
  balances: Record<string, number>,
  transfers: Transfer[],
) {
  const res = await chia(body)
  expect(res.status).toBe(200)
  expect(res.body.balances).toEqual(balances)
  expect(res.body.transfers).toEqual(transfers)
}

async function kyVongLoi(body: unknown, maLoi: string) {
  const res = await chia(body)
  expect(res.status).toBe(400)
  expect(res.body).toEqual({ error: maLoi })
}

describe('Chấm M1 – POST /split', () => {
  it('R3: chia đều số tiền chia hết → mỗi người một phần bằng nhau', async () => {
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi'],
        expenses: [
          { payer: 'An', amount: 90000, split: 'equal', participants: ['An', 'Binh', 'Chi'] },
        ],
      },
      { An: 60000, Binh: -30000, Chi: -30000 },
      [
        { from: 'Binh', to: 'An', amount: 30000 },
        { from: 'Chi', to: 'An', amount: 30000 },
      ],
    )
  })

  it('R3+R4: 100.000đ chia 3 → mỗi phần 33.000đ, dư 1.000đ dồn cho người trả tiền', async () => {
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi'],
        expenses: [
          { payer: 'Binh', amount: 100000, split: 'equal', participants: ['An', 'Binh', 'Chi'] },
        ],
      },
      { An: -33000, Binh: 66000, Chi: -33000 },
      [
        { from: 'An', to: 'Binh', amount: 33000 },
        { from: 'Chi', to: 'Binh', amount: 33000 },
      ],
    )
  })

  it('R3: mỗi phần làm tròn XUỐNG tới bội số 1.000đ (45.500đ chia 4 → 11.000đ, dư 1.500đ cho người trả)', async () => {
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi', 'Dung'],
        expenses: [
          {
            payer: 'Chi',
            amount: 45500,
            split: 'equal',
            participants: ['An', 'Binh', 'Chi', 'Dung'],
          },
        ],
      },
      { An: -11000, Binh: -11000, Chi: 33000, Dung: -11000 },
      [
        { from: 'An', to: 'Chi', amount: 11000 },
        { from: 'Binh', to: 'Chi', amount: 11000 },
        { from: 'Dung', to: 'Chi', amount: 11000 },
      ],
    )
  })

  it('R4: người trả không tham gia → phần dư cho người tham gia có tên đứng đầu A→Z (không phải đầu mảng)', async () => {
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi', 'Dung'],
        expenses: [
          { payer: 'Dung', amount: 100000, split: 'equal', participants: ['Chi', 'An', 'Binh'] },
        ],
      },
      { An: -34000, Binh: -33000, Chi: -33000, Dung: 100000 },
      [
        { from: 'An', to: 'Dung', amount: 34000 },
        { from: 'Binh', to: 'Dung', amount: 33000 },
        { from: 'Chi', to: 'Dung', amount: 33000 },
      ],
    )
  })

  it('R5: không gửi participants hoặc gửi [] → chia đều cho tất cả members', async () => {
    const balances = { An: -20000, Binh: -20000, Chi: 40000 }
    const transfers = [
      { from: 'An', to: 'Chi', amount: 20000 },
      { from: 'Binh', to: 'Chi', amount: 20000 },
    ]
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi'],
        expenses: [{ payer: 'Chi', amount: 60000, split: 'equal' }],
      },
      balances,
      transfers,
    )
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi'],
        expenses: [{ payer: 'Chi', amount: 60000, split: 'equal', participants: [] }],
      },
      balances,
      transfers,
    )
  })

  it('R6: chia tỷ lệ làm tròn xuống 1.000đ, phần dư cho người có tỷ lệ lớn nhất (không phải người trả)', async () => {
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi'],
        expenses: [
          { payer: 'Chi', amount: 100000, split: 'shares', shares: { An: 2, Binh: 3, Chi: 2 } },
        ],
      },
      { An: -28000, Binh: -44000, Chi: 72000 },
      [
        { from: 'Binh', to: 'Chi', amount: 44000 },
        { from: 'An', to: 'Chi', amount: 28000 },
      ],
    )
  })

  it('R6: nhiều người cùng tỷ lệ lớn nhất → phần dư cho người có tên đứng đầu A→Z', async () => {
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi'],
        expenses: [
          { payer: 'Binh', amount: 71000, split: 'shares', shares: { Chi: 2, Binh: 1, An: 2 } },
        ],
      },
      { An: -29000, Binh: 57000, Chi: -28000 },
      [
        { from: 'An', to: 'Binh', amount: 29000 },
        { from: 'Chi', to: 'Binh', amount: 28000 },
      ],
    )
  })

  it('R7: chia chính xác giữ nguyên số tiền từng người, không làm tròn', async () => {
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi'],
        expenses: [
          {
            payer: 'An',
            amount: 120000,
            split: 'exact',
            exact: { An: 20000, Binh: 55500, Chi: 44500 },
          },
        ],
      },
      { An: 100000, Binh: -55500, Chi: -44500 },
      [
        { from: 'Binh', to: 'An', amount: 55500 },
        { from: 'Chi', to: 'An', amount: 44500 },
      ],
    )
  })

  it('R7: tổng chia chính xác khác amount → 400 EXACT_MISMATCH', async () => {
    await kyVongLoi(
      {
        members: ['An', 'Binh'],
        expenses: [
          { payer: 'An', amount: 100000, split: 'exact', exact: { An: 50000, Binh: 49000 } },
        ],
      },
      'EXACT_MISMATCH',
    )
  })

  it('R2: người trả tiền không có trong members → 400 UNKNOWN_MEMBER', async () => {
    await kyVongLoi(
      {
        members: ['An', 'Binh'],
        expenses: [
          { payer: 'Chi', amount: 50000, split: 'equal', participants: ['An', 'Binh'] },
        ],
      },
      'UNKNOWN_MEMBER',
    )
  })

  it('R2: người trong shares không có trong members → 400 UNKNOWN_MEMBER', async () => {
    await kyVongLoi(
      {
        members: ['An', 'Binh'],
        expenses: [{ payer: 'An', amount: 50000, split: 'shares', shares: { An: 1, Zoe: 1 } }],
      },
      'UNKNOWN_MEMBER',
    )
  })

  it('R1: amount bằng 0, âm hoặc có phần thập phân → 400 INVALID_AMOUNT', async () => {
    for (const amount of [0, -5000, 10000.5]) {
      await kyVongLoi(
        {
          members: ['An', 'Binh'],
          expenses: [{ payer: 'An', amount, split: 'equal', participants: ['An', 'Binh'] }],
        },
        'INVALID_AMOUNT',
      )
    }
  })

  it('R9: gom nợ tham lam – người nợ nhiều nhất trả người được nhận nhiều nhất, bằng nhau xét tên A→Z', async () => {
    await kyVongKetQua(
      {
        members: ['Em', 'Dung', 'Chi', 'Binh', 'An'],
        expenses: [
          { payer: 'An', amount: 50000, split: 'exact', exact: { Chi: 30000, Em: 20000 } },
          { payer: 'Binh', amount: 50000, split: 'exact', exact: { Dung: 30000, Em: 20000 } },
        ],
      },
      { An: 50000, Binh: 50000, Chi: -30000, Dung: -30000, Em: -40000 },
      [
        { from: 'Em', to: 'An', amount: 40000 },
        { from: 'Chi', to: 'Binh', amount: 30000 },
        { from: 'Dung', to: 'Binh', amount: 20000 },
        { from: 'Dung', to: 'An', amount: 10000 },
      ],
    )
  })

  it('R8: nhiều khoản chi cộng dồn; balances có đủ mọi thành viên, kể cả số dư 0', async () => {
    await kyVongKetQua(
      {
        members: ['An', 'Binh', 'Chi', 'Dung'],
        expenses: [
          { payer: 'An', amount: 90000, split: 'equal', participants: ['An', 'Binh', 'Chi'] },
          { payer: 'Binh', amount: 60000, split: 'equal', participants: ['An', 'Binh'] },
        ],
      },
      { An: 30000, Binh: 0, Chi: -30000, Dung: 0 },
      [{ from: 'Chi', to: 'An', amount: 30000 }],
    )
  })
})
