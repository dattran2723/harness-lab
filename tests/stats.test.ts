import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

const get = (query: string) => request(createApp()).get(`/stats/preview-equal${query}`)

describe('GET /stats/preview-equal', () => {
  it('R3, R4: 100.000đ chia 3 người → mỗi người 33.000đ, dư 1.000đ', async () => {
    const res = await get('?amount=100000&people=3')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ amount: 100000, people: 3, perPerson: 33000, remainder: 1000 })
  })

  it('R3: chia hết thì không dư', async () => {
    const res = await get('?amount=90000&people=3')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ amount: 90000, people: 3, perPerson: 30000, remainder: 0 })
  })

  it('R3: mỗi phần làm tròn xuống bội số 1.000đ, 500đ chia 2 người → 0đ, dư 500đ', async () => {
    const res = await get('?amount=500&people=2')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ amount: 500, people: 2, perPerson: 0, remainder: 500 })
  })

  it.each([
    ['thiếu amount', '?people=3'],
    ['thiếu people', '?amount=100000'],
    ['amount rỗng', '?amount=&people=3'],
    ['amount bằng 0', '?amount=0&people=3'],
    ['amount âm', '?amount=-1000&people=3'],
    ['amount thập phân', '?amount=1000.5&people=3'],
    ['amount không phải số', '?amount=abc&people=3'],
    ['people bằng 0', '?amount=100000&people=0'],
    ['people thập phân', '?amount=100000&people=2.5'],
    ['amount lặp (mảng)', '?amount=1&amount=2&people=3'],
  ])('R1: %s → 400 INVALID_REQUEST', async (_name, query) => {
    const res = await get(query)
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'INVALID_REQUEST' })
  })
})
