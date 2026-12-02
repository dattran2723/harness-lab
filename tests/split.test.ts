import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

const post = (body: unknown) => request(createApp()).post('/split').send(body as object)

const expectError = async (body: unknown, code: string) => {
  const res = await post(body)
  expect(res.status).toBe(400)
  expect(res.body).toEqual({ error: code })
}

const ABC = ['An', 'Binh', 'Chi']

describe('POST /split', () => {
  it('R8, R9: ví dụ trong đề', async () => {
    const res = await post({
      members: ABC,
      expenses: [
        { payer: 'An', amount: 90000, split: 'equal', participants: ABC },
        { payer: 'Binh', amount: 60000, split: 'shares', shares: { An: 1, Binh: 2 } },
        { payer: 'Chi', amount: 50000, split: 'exact', exact: { An: 20000, Chi: 30000 } },
      ],
    })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      balances: { An: 20000, Binh: -10000, Chi: -10000 },
      transfers: [
        { from: 'Binh', to: 'An', amount: 10000 },
        { from: 'Chi', to: 'An', amount: 10000 },
      ],
    })
  })

  it('R1: amount thiếu/0/âm/thập phân/không phải số → INVALID_AMOUNT', async () => {
    const mk = (e: object) => ({ members: ABC, expenses: [{ payer: 'An', split: 'equal', ...e }] })
    await expectError(mk({}), 'INVALID_AMOUNT')
    await expectError(mk({ amount: 0 }), 'INVALID_AMOUNT')
    await expectError(mk({ amount: -1000 }), 'INVALID_AMOUNT')
    await expectError(mk({ amount: 1000.5 }), 'INVALID_AMOUNT')
    await expectError(mk({ amount: '1000' }), 'INVALID_AMOUNT')
  })

  it('R2: members rỗng/trùng/sai kiểu, expenses không phải mảng → INVALID_REQUEST', async () => {
    await expectError({ members: [], expenses: [] }, 'INVALID_REQUEST')
    await expectError({ members: ['An', 'An'], expenses: [] }, 'INVALID_REQUEST')
    await expectError({ members: ['An', 1], expenses: [] }, 'INVALID_REQUEST')
    await expectError({ members: ABC }, 'INVALID_REQUEST')
    await expectError({ members: ABC, expenses: {} }, 'INVALID_REQUEST')
  })

  it('R2: expenses rỗng được phép, balances đủ thành viên → R9 transfers rỗng', async () => {
    const res = await post({ members: ABC, expenses: [] })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ balances: { An: 0, Binh: 0, Chi: 0 }, transfers: [] })
  })

  it('R2: payer hoặc người tham gia ngoài members → UNKNOWN_MEMBER', async () => {
    const e = { amount: 1000, split: 'equal' }
    await expectError({ members: ABC, expenses: [{ ...e, payer: 'Dung' }] }, 'UNKNOWN_MEMBER')
    await expectError(
      { members: ABC, expenses: [{ ...e, payer: 'An', participants: ['Dung'] }] },
      'UNKNOWN_MEMBER',
    )
    await expectError(
      { members: ABC, expenses: [{ payer: 'An', amount: 1000, split: 'shares', shares: { Dung: 1 } }] },
      'UNKNOWN_MEMBER',
    )
    await expectError(
      { members: ABC, expenses: [{ payer: 'An', amount: 1000, split: 'exact', exact: { Dung: 1000 } }] },
      'UNKNOWN_MEMBER',
    )
  })

  it('R2: người trả tiền không bắt buộc có trong danh sách tham gia', async () => {
    const res = await post({
      members: ABC,
      expenses: [{ payer: 'An', amount: 10000, split: 'equal', participants: ['Binh'] }],
    })
    expect(res.status).toBe(200)
    expect(res.body.balances).toEqual({ An: 10000, Binh: -10000, Chi: 0 })
  })

  it('R3: 100.000đ chia đều 3 người → mỗi phần 33.000đ (phần dư về người trả)', async () => {
    const res = await post({
      members: ABC,
      expenses: [{ payer: 'An', amount: 100000, split: 'equal', participants: ABC }],
    })
    // An trả 100000, chịu 34000; Binh, Chi chịu 33000
    expect(res.body.balances).toEqual({ An: 66000, Binh: -33000, Chi: -33000 })
  })

  it('R4: Binh trả 100.000đ chia đều An, Binh, Chi → An 33.000, Binh 34.000, Chi 33.000', async () => {
    const res = await post({
      members: ABC,
      expenses: [{ payer: 'Binh', amount: 100000, split: 'equal', participants: ABC }],
    })
    expect(res.body.balances).toEqual({ An: -33000, Binh: 66000, Chi: -33000 })
  })

  it('R4: người trả không tham gia → phần dư về tên đứng đầu A→Z, không theo mảng', async () => {
    const res = await post({
      members: ['An', 'Binh', 'Chi', 'Dung'],
      expenses: [{ payer: 'Dung', amount: 100000, split: 'equal', participants: ['Chi', 'Binh', 'An'] }],
    })
    // An chịu 34000, Binh 33000, Chi 33000
    expect(res.body.balances).toEqual({ An: -34000, Binh: -33000, Chi: -33000, Dung: 100000 })
  })

  it('R4: chữ hoa đứng trước chữ thường khi xếp A→Z', async () => {
    const res = await post({
      members: ['an', 'Zed', 'Dung'],
      expenses: [{ payer: 'Dung', amount: 100000, split: 'equal', participants: ['an', 'Zed'] }],
    })
    // 50000 mỗi người, không dư; kiểm tra với 3 người để có dư
    expect(res.status).toBe(200)
    const res2 = await post({
      members: ['an', 'Zed', 'Dung', 'Mai'],
      expenses: [{ payer: 'Mai', amount: 100000, split: 'equal', participants: ['an', 'Zed', 'Dung'] }],
    })
    // 'Dung' < 'Zed' < 'an' → Dung nhận phần dư
    expect(res2.body.balances).toEqual({ an: -33000, Zed: -33000, Dung: -34000, Mai: 100000 })
  })

  it('R5: bỏ participants hoặc [] → tất cả members tham gia', async () => {
    const a = await post({ members: ABC, expenses: [{ payer: 'An', amount: 90000, split: 'equal' }] })
    const b = await post({
      members: ABC,
      expenses: [{ payer: 'An', amount: 90000, split: 'equal', participants: [] }],
    })
    const expected = { An: 60000, Binh: -30000, Chi: -30000 }
    expect(a.body.balances).toEqual(expected)
    expect(b.body.balances).toEqual(expected)
  })

  it('R5: participants trùng tên → INVALID_REQUEST', async () => {
    await expectError(
      { members: ABC, expenses: [{ payer: 'An', amount: 1000, split: 'equal', participants: ['An', 'An'] }] },
      'INVALID_REQUEST',
    )
  })

  it('R6: chia tỷ lệ làm tròn xuống 1.000đ, dư về người tỷ lệ lớn nhất (không phải người trả)', async () => {
    const res = await post({
      members: ABC,
      expenses: [{ payer: 'An', amount: 100000, split: 'shares', shares: { An: 1, Binh: 1, Chi: 1 } }],
    })
    // mỗi phần 33000, dư 1000 → ngang nhau → An (A→Z)
    expect(res.body.balances).toEqual({ An: 66000, Binh: -33000, Chi: -33000 })

    const res2 = await post({
      members: ABC,
      expenses: [{ payer: 'An', amount: 100000, split: 'shares', shares: { An: 1, Binh: 2 } }],
    })
    // An 33000, Binh 66000 + dư 1000 = 67000
    expect(res2.body.balances).toEqual({ An: 67000, Binh: -67000, Chi: 0 })
  })

  it('R6: tỷ lệ lớn nhất ngang nhau → tên đứng đầu A→Z', async () => {
    const res = await post({
      members: ABC,
      expenses: [{ payer: 'Chi', amount: 100000, split: 'shares', shares: { Chi: 1, Binh: 1, An: 1 } }],
    })
    expect(res.body.balances).toEqual({ An: -34000, Binh: -33000, Chi: 67000 })
  })

  it('R6: shares sai dạng → INVALID_REQUEST', async () => {
    const mk = (shares: unknown) => ({
      members: ABC,
      expenses: [{ payer: 'An', amount: 1000, split: 'shares', shares }],
    })
    await expectError(mk({}), 'INVALID_REQUEST')
    await expectError(mk(undefined), 'INVALID_REQUEST')
    await expectError(mk({ An: 0 }), 'INVALID_REQUEST')
    await expectError(mk({ An: 1.5 }), 'INVALID_REQUEST')
    await expectError(mk({ An: -1 }), 'INVALID_REQUEST')
    await expectError(mk({ An: '1' }), 'INVALID_REQUEST')
  })

  it('R7: chia chính xác giữ nguyên số tiền', async () => {
    const res = await post({
      members: ABC,
      expenses: [{ payer: 'An', amount: 12345, split: 'exact', exact: { Binh: 12345, Chi: 0 } }],
    })
    expect(res.body.balances).toEqual({ An: 12345, Binh: -12345, Chi: 0 })
  })

  it('R7: tổng exact khác amount → EXACT_MISMATCH', async () => {
    await expectError(
      { members: ABC, expenses: [{ payer: 'An', amount: 50000, split: 'exact', exact: { An: 20000, Chi: 20000 } }] },
      'EXACT_MISMATCH',
    )
  })

  it('R7: exact sai dạng → INVALID_REQUEST', async () => {
    const mk = (exact: unknown) => ({
      members: ABC,
      expenses: [{ payer: 'An', amount: 1000, split: 'exact', exact }],
    })
    await expectError(mk({}), 'INVALID_REQUEST')
    await expectError(mk({ An: -1 }), 'INVALID_REQUEST')
    await expectError(mk({ An: 1000.5 }), 'INVALID_REQUEST')
    await expectError(mk(undefined), 'INVALID_REQUEST')
  })

  it('R9: thuật toán tham lam xác định, giữ thứ tự sinh ra', async () => {
    const res = await post({
      members: ['An', 'Binh', 'Chi', 'Dung'],
      expenses: [
        { payer: 'An', amount: 70000, split: 'exact', exact: { Binh: 10000, Chi: 20000, Dung: 40000 } },
        { payer: 'Binh', amount: 10000, split: 'exact', exact: { Chi: 10000 } },
      ],
    })
    // An +70000, Binh 0 - 10000 + 10000 = 0... Binh trả 10000 nhận lại: -10000+10000=0
    expect(res.body.balances).toEqual({ An: 70000, Binh: 0, Chi: -30000, Dung: -40000 })
    expect(res.body.transfers).toEqual([
      { from: 'Dung', to: 'An', amount: 40000 },
      { from: 'Chi', to: 'An', amount: 30000 },
    ])
  })

  it('R10: trả lỗi đầu tiên theo thứ tự — hình dạng trước số tiền trước thành viên', async () => {
    await expectError(
      { members: ABC, expenses: [{ payer: 'Dung', amount: 0, split: 'bad' }] },
      'INVALID_REQUEST',
    )
    await expectError(
      { members: ABC, expenses: [{ payer: 'Dung', amount: 0, split: 'equal' }] },
      'INVALID_AMOUNT',
    )
    await expectError(
      { members: ABC, expenses: [{ payer: 'Dung', amount: 1000, split: 'equal' }] },
      'UNKNOWN_MEMBER',
    )
    // khoản chi đầu có lỗi UNKNOWN_MEMBER, khoản sau INVALID_REQUEST → trả lỗi của khoản đầu
    await expectError(
      {
        members: ABC,
        expenses: [
          { payer: 'Dung', amount: 1000, split: 'equal' },
          { payer: 'An', amount: 1000, split: 'bad' },
        ],
      },
      'UNKNOWN_MEMBER',
    )
  })

  it('R10: UNKNOWN_MEMBER trước EXACT_MISMATCH', async () => {
    await expectError(
      { members: ABC, expenses: [{ payer: 'An', amount: 1000, split: 'exact', exact: { Dung: 5 } }] },
      'UNKNOWN_MEMBER',
    )
  })
})
